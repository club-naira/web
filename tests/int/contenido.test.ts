import config from '@payload-config'
import { handleEndpoints, type Payload } from 'payload'
import { afterAll, beforeAll, describe, expect, test, vi } from 'vitest'

import { asegurarCuentasFijas, resolverEntrada } from '@/acceso/entrar'
import { crearCookieSesion } from '@/acceso/sesion'
import { asegurarPaginas, PAGINAS } from '@/colecciones/Paginas'
import { revalidarWeb } from '@/web/revalidar'

import { pdf } from '../fixtures/imagenes'
import { pedirApi, prepararPayload } from './preparar'

let payload: Payload
let ana: string
let naira: string
let foto: number
let documento: { id: number; filename?: string | null }

const texto = (frase: string) => ({
  root: {
    type: 'root',
    format: '',
    indent: 0,
    version: 1,
    direction: null,
    children: [
      {
        type: 'paragraph',
        format: '',
        indent: 0,
        version: 1,
        direction: null,
        children: [
          {
            type: 'text',
            text: frase,
            format: 0,
            detail: 0,
            mode: 'normal',
            style: '',
            version: 1,
          },
        ],
      },
    ],
  },
})

const sesion = async (correo: string) => {
  const persona = await resolverEntrada(payload, { correo, verificado: true })
  return crearCookieSesion(payload, persona!)
}

const noticia = (titulo: string, extra: Record<string, unknown> = {}) => ({
  titulo,
  texto: texto('Cuerpo'),
  _status: 'published',
  ...extra,
})

async function crear(coleccion: string, datos: unknown, consulta = '') {
  const r = await pedirApi('POST', `/${coleccion}${consulta}`, { cookie: ana, datos })
  expect(r.estado, JSON.stringify(r.cuerpo)).toBe(201)
  return r.cuerpo.doc
}

async function cambiar(ruta: string, datos: unknown) {
  const r = await pedirApi('PATCH', ruta, { cookie: ana, datos })
  expect(r.estado, JSON.stringify(r.cuerpo)).toBe(200)
  return r.cuerpo.doc
}

const leer = async (ruta: string) => {
  const r = await pedirApi('GET', ruta)
  return { estado: r.estado, todo: JSON.stringify(r.cuerpo), cuerpo: r.cuerpo }
}

beforeAll(async () => {
  payload = await prepararPayload()
  payload.logger.level = 'fatal'
  await asegurarCuentasFijas(payload)
  await asegurarPaginas(payload)
  await payload.create({
    collection: 'personas',
    data: { nombre: 'Ana', email: 'ana@example.com' },
  })
  ana = await sesion('ana@example.com')
  naira = await sesion('naira@example.com')

  const png = Buffer.from(
    'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==',
    'base64',
  )
  foto = (
    await payload.create({
      collection: 'fotos',
      data: {},
      file: { data: png, mimetype: 'image/png', name: 'prueba.png', size: png.length },
    })
  ).id
  documento = await payload.create({
    collection: 'documentos',
    data: { titulo: 'Prueba' },
    file: { data: pdf(), mimetype: 'application/pdf', name: 'prueba.pdf', size: pdf().length },
  })
})

afterAll(async () => {
  await payload.delete({ collection: 'fotos', where: { id: { exists: true } } })
  await payload.delete({ collection: 'documentos', where: { id: { exists: true } } })
})

describe('la dirección', () => {
  test('dos noticias con el mismo título tienen direcciones distintas', async () => {
    const una = await crear('noticias', noticia('Excursión familiar'))
    const otra = await crear('noticias', noticia('Excursión familiar'))
    const tercera = await crear('noticias', noticia('Excursión familiar'))
    expect([una.slug, otra.slug, tercera.slug]).toEqual([
      'excursion-familiar',
      'excursion-familiar-2',
      'excursion-familiar-3',
    ])
  })

  test('quita acentos y eñes, y no acepta la que mande el cliente', async () => {
    const doc = await crear(
      'noticias',
      noticia('¡Niñas de 1.º: ¿Acampada?!', { slug: 'otra', publicada: false }),
    )
    expect(doc.slug).toBe('ninas-de-1-acampada')
  })

  test('sigue al título mientras no se publica; después no cambia, ni despublicada', async () => {
    const borrador = await crear('noticias', {}, '?draft=true&autosave=true')
    await crear('noticias', {}, '?draft=true&autosave=true')
    expect(borrador.slug ?? null).toBeNull()
    const ruta = `/noticias/${borrador.id}`
    expect((await cambiar(`${ruta}?draft=true&autosave=true`, { titulo: 'Torri' })).slug).toBe(
      'torri',
    )
    expect((await cambiar(`${ruta}?draft=true`, { titulo: 'Torrijas' })).slug).toBe('torrijas')
    expect((await cambiar(ruta, noticia('Torrijas en el Naira'))).slug).toBe('torrijas-en-el-naira')
    expect((await cambiar(ruta, { titulo: 'Otra cosa' })).slug).toBe('torrijas-en-el-naira')
    expect((await cambiar(ruta, { _status: 'draft' })).slug).toBe('torrijas-en-el-naira')
    expect((await cambiar(ruta, noticia('Más cosas'))).slug).toBe('torrijas-en-el-naira')

    const versiones = await pedirApi(
      'GET',
      `/noticias/versions?where[parent][equals]=${borrador.id}&sort=createdAt&limit=50`,
      { cookie: ana },
    )
    const antigua = versiones.cuerpo.docs.find(
      (v: { version: { titulo: string } }) => v.version.titulo === 'Torrijas',
    )
    const r = await pedirApi('POST', `/noticias/versions/${antigua.id}?draft=true`, { cookie: ana })
    expect(r.estado, JSON.stringify(r.cuerpo)).toBe(200)
    expect((await cambiar(ruta, noticia('Distinto'))).slug).toBe('torrijas-en-el-naira')
  })

  test('dos publicaciones a la vez con el mismo título no chocan', async () => {
    const borradores = []
    for (let i = 0; i < 4; i++) {
      borradores.push(await crear('noticias', {}, '?draft=true&autosave=true'))
    }
    const publicadas = await Promise.all(
      borradores.map((b) => cambiar(`/noticias/${b.id}`, noticia('A la vez'))),
    )
    const creadas = await Promise.all([1, 2].map(() => crear('noticias', noticia('A la vez'))))
    const slugs = [...publicadas, ...creadas].map((d) => d.slug)
    expect(new Set(slugs).size).toBe(6)
  })

  test('publicar varias a la vez desde la lista tampoco choca', async () => {
    const ids = []
    for (let i = 0; i < 3; i++) {
      const b = await crear('noticias', {}, '?draft=true&autosave=true')
      await cambiar(`/noticias/${b.id}?draft=true`, { titulo: 'En bloque', texto: texto('x') })
      ids.push(b.id)
    }
    const r = await pedirApi('PATCH', `/noticias?draft=true&where[id][in]=${ids.join(',')}`, {
      cookie: ana,
      datos: { _status: 'published' },
    })
    expect(r.cuerpo.errors, JSON.stringify(r.cuerpo)).toEqual([])
    expect(new Set(r.cuerpo.docs.map((d: { slug: string }) => d.slug)).size).toBe(3)
  })

  test('un borrador guardado mientras se publica por primera vez no descongela la dirección', async () => {
    const { id } = await crear('noticias', {}, '?draft=true&autosave=true')
    const ruta = `/noticias/${id}`
    await cambiar(`${ruta}?draft=true`, { titulo: 'Primera', texto: texto('x') })
    const esperando = (cuantas: number) =>
      vi.waitFor(async () => {
        const { rows } = await payload.db.pool.query(
          "select 1 from pg_locks where locktype = 'advisory' and not granted",
        )
        expect(rows).toHaveLength(cuantas)
      })
    const turno = await payload.db.pool.connect()
    let publicacion, guardado
    try {
      await turno.query("begin; select pg_advisory_xact_lock(hashtext('direccion:noticias'))")
      publicacion = cambiar(ruta, { _status: 'published' })
      await esperando(1)
      guardado = cambiar(`${ruta}?draft=true&autosave=true`, { titulo: 'Segunda' })
      await esperando(2)
    } finally {
      await turno.query('commit')
      turno.release()
    }
    expect((await publicacion).slug).toBe('primera')
    expect((await guardado).slug).toBe('primera')
    expect((await cambiar(ruta, noticia('Tercera'))).slug).toBe('primera')
  })

  test('un título o un nombre en blanco no se publica', async () => {
    const rechazadas = [
      ['/noticias', noticia('   '), 'Escribe un título'],
      [
        '/actividades',
        { nombre: ' ', grupos: ['primaria'], cuando: 'c', resumen: 'r', _status: 'published' },
        'Escribe un nombre',
      ],
    ] as const
    for (const [ruta, datos, mensaje] of rechazadas) {
      const r = await pedirApi('POST', ruta, { cookie: ana, datos })
      expect(r.estado, JSON.stringify(r.cuerpo)).toBe(400)
      expect(JSON.stringify(r.cuerpo)).toContain(mensaje)
    }
  })

  test('un título sin letras ni números también tiene dirección', async () => {
    const slugs = []
    for (const titulo of ['¡¡!!', '🎉🎉']) {
      slugs.push((await crear('noticias', noticia(titulo))).slug)
    }
    expect(slugs).toEqual(['noticias', 'noticias-2'])
  })

  test('las actividades usan el nombre', async () => {
    const doc = await crear('actividades', {
      nombre: 'Campamento de verano',
      grupos: ['primaria'],
      cuando: 'julio',
      resumen: 'r',
      _status: 'published',
    })
    expect(doc.slug).toBe('campamento-de-verano')
    expect(doc.seOfrece).toBe(true)
  })
})

describe('sin sesión', () => {
  const nada = async (rutas: string[]) => {
    for (const ruta of rutas) {
      const { todo } = await leer(ruta)
      expect(todo, ruta).not.toContain('SECRETO')
    }
  }
  const rutas = (c: string, id: number, campo = 'titulo') => [
    `/${c}?limit=100`,
    `/${c}?draft=true&limit=100`,
    `/${c}?trash=true&limit=100`,
    `/${c}?draft=true&trash=true&limit=100`,
    `/${c}/${id}`,
    `/${c}/${id}?draft=true`,
    `/${c}/${id}?trash=true`,
    `/${c}/${id}?draft=true&trash=true`,
    `/${c}/versions?limit=100`,
    `/${c}/versions?where[parent][equals]=${id}&trash=true`,
    `/${c}?where[${campo}][like]=SECRETO`,
    `/${c}?draft=true&where[${campo}][like]=SECRETO`,
  ]
  const cuenta = async (ruta: string) => (await leer(ruta)).cuerpo.totalDocs

  test('un borrador no aparece', async () => {
    const doc = await crear('noticias', { titulo: 'SECRETO uno' }, '?draft=true')
    await nada(rutas('noticias', doc.id))
    expect((await leer(`/noticias/${doc.id}`)).estado).toBe(404)
    expect((await leer(`/noticias/${doc.id}?draft=true`)).estado).toBe(404)
    expect((await leer('/noticias/versions')).estado).toBe(403)
    const v = await pedirApi('GET', `/noticias/versions?where[parent][equals]=${doc.id}`, {
      cookie: ana,
    })
    expect((await leer(`/noticias/versions/${v.cuerpo.docs[0].id}`)).estado).toBe(403)
    expect(await cuenta('/noticias/count?where[titulo][like]=SECRETO')).toBe(0)
  })

  test('los cambios sin publicar de algo publicado no aparecen', async () => {
    const doc = await crear('noticias', noticia('Visible'))
    await cambiar(`/noticias/${doc.id}?draft=true&autosave=true`, { titulo: 'SECRETO cambio' })
    await nada(rutas('noticias', doc.id))
    expect((await leer(`/noticias/${doc.id}`)).todo).toContain('Visible')
  })

  test('una noticia en la papelera no aparece', async () => {
    const doc = await crear('noticias', noticia('SECRETO papelera'))
    expect((await leer(`/noticias/${doc.id}`)).estado).toBe(200)
    await cambiar(`/noticias/${doc.id}`, { deletedAt: new Date().toISOString() })
    await nada(rutas('noticias', doc.id))
    expect(await cuenta('/noticias/count?trash=true&where[titulo][like]=SECRETO')).toBe(0)
  })

  test('una actividad que no se ofrece no aparece', async () => {
    const doc = await crear('actividades', {
      nombre: 'SECRETO apagada',
      grupos: ['primaria'],
      cuando: 'julio',
      resumen: 'r',
      seOfrece: false,
      _status: 'published',
    })
    await nada(rutas('actividades', doc.id, 'nombre'))
  })

  test('las páginas sin publicar no aparecen', async () => {
    const { docs } = await payload.find({ collection: 'paginas', limit: 1, sort: 'id' })
    await cambiar(`/paginas/${docs[0].id}?draft=true`, { titulo: 'SECRETO página' })
    await nada(rutas('paginas', docs[0].id))
    expect((await leer('/paginas')).cuerpo.totalDocs).toBe(0)
  })

  test('la portada no descubre una actividad en borrador', async () => {
    const doc = await crear('actividades', { nombre: 'SECRETO portada' }, '?draft=true')
    const r = await pedirApi('POST', '/globals/portada', {
      cookie: ana,
      datos: { frase: 'Hola', actividadDestacada: doc.id },
    })
    expect(r.estado, JSON.stringify(r.cuerpo)).toBe(200)
    await nada(['/globals/portada?depth=3', '/globals/portada?depth=3&draft=true&trash=true'])
  })

  test('las fotos y documentos no se listan, pero se ven por su dirección', async () => {
    for (const ruta of ['/fotos', `/fotos/${foto}`, '/documentos', `/documentos/${documento.id}`]) {
      expect((await leer(ruta)).estado, ruta).toBe(403)
    }
    const fichero = await handleEndpoints({
      config,
      request: new Request(`${process.env.URL_WEB}/api/documentos/file/${documento.filename}`),
    })
    expect(fichero.status).toBe(200)
  })

  test('no se puede escribir ni reordenar', async () => {
    const datos = { titulo: 'x' }
    expect((await pedirApi('POST', '/noticias', { datos })).estado).toBe(403)
    expect((await pedirApi('POST', '/globals/portada', { datos: { frase: 'x' } })).estado).toBe(403)
    const { docs } = await payload.find({ collection: 'actividades', limit: 2, draft: true })
    const r = await pedirApi('POST', '/reorder', {
      datos: {
        collectionSlug: 'actividades',
        orderableFieldName: '_order',
        docsToMove: [docs[0].id],
        newKeyWillBe: 'greater',
        target: { id: docs[1].id, key: (docs[1] as { _order?: string })._order },
      },
    })
    expect(r.estado).toBe(403)
  })
})

describe('las páginas', () => {
  test('son nueve borradores, aunque dos servidores arranquen a la vez', async () => {
    await payload.db.pool.query('delete from _paginas_v; delete from paginas')
    await Promise.all([asegurarPaginas(payload), asegurarPaginas(payload)])
    await asegurarPaginas(payload)
    const { docs } = await payload.find({ collection: 'paginas', limit: 100 })
    expect(docs.map((d) => d.slug).sort()).toEqual(PAGINAS.map((p) => p.slug).sort())
    expect(docs).toHaveLength(9)
    expect(docs.every((d) => d._status === 'draft')).toBe(true)
  })

  test('la lista va por título, también la del panel', async () => {
    const titulos = PAGINAS.map(({ titulo }) => titulo).sort((a, b) => a.localeCompare(b, 'es'))
    for (const consulta of ['', '&draft=true']) {
      const { cuerpo } = await pedirApi('GET', `/paginas?limit=50${consulta}`, { cookie: ana })
      expect(cuerpo.docs.map(({ titulo }: { titulo: string }) => titulo)).toEqual(titulos)
    }
  })

  test('nadie crea, duplica ni borra páginas, ni cambia su dirección', async () => {
    const { docs } = await payload.find({ collection: 'paginas', limit: 1, sort: 'id' })
    const { id, slug } = docs[0]
    for (const cookie of [naira, ana]) {
      const datos = { titulo: 'x', slug: 'x' }
      expect((await pedirApi('POST', '/paginas', { cookie, datos })).estado).toBe(403)
      expect((await pedirApi('POST', `/paginas/${id}/duplicate`, { cookie })).estado).toBe(403)
      expect((await pedirApi('DELETE', `/paginas/${id}`, { cookie })).estado).toBe(403)
    }
    const doc = await cambiar(`/paginas/${id}`, { titulo: 'Nuevo', slug: 'otra' })
    expect([doc.titulo, doc.slug]).toEqual(['Nuevo', slug])
  })
})

// El panel pide «la última versión» sin decir el orden, y de eso depende que se pueda publicar.
test.each([
  ['noticias', 'titulo'],
  ['actividades', 'nombre'],
  ['paginas', 'titulo'],
] as const)(
  'en %s, la primera versión que sale es la última guardada',
  async (coleccion, campo) => {
    const { id } =
      coleccion === 'paginas'
        ? (await payload.find({ collection: 'paginas', limit: 1 })).docs[0]
        : await crear(coleccion, {}, '?draft=true')
    for (const valor of ['Uno', 'Dos']) {
      await cambiar(`/${coleccion}/${id}?draft=true`, { [campo]: valor, _status: 'draft' })
    }
    const { docs } = await payload.findVersions({
      collection: coleccion,
      where: { parent: { equals: id } },
      limit: 1,
    })
    expect(docs[0].version).toMatchObject({ [campo]: 'Dos' })
  },
)

describe('las comprobaciones', () => {
  const rechaza = async (ruta: string, datos: unknown, mensaje?: string) => {
    const r = await pedirApi('POST', ruta, { cookie: ana, datos })
    expect(r.estado, JSON.stringify(datos)).toBe(400)
    if (mensaje) expect(JSON.stringify(r.cuerpo)).toContain(mensaje)
  }

  test('hora de fin anterior a la de inicio', async () => {
    const fila = { grupo: 'primaria', dias: 'lunes', inicio: '18:00', fin: '17:00' }
    await rechaza('/globals/horarios', { filas: [fila] }, 'La hora de fin tiene que ser posterior')
    await rechaza('/globals/horarios', { filas: [{ ...fila, fin: '18:00' }] })
    await rechaza('/globals/horarios', { filas: [{ ...fila, inicio: 'tarde' }] }, '17:30')
    const r = await pedirApi('POST', '/globals/horarios', {
      cookie: ana,
      datos: { filas: [{ ...fila, inicio: '9:00' }] },
    })
    expect(r.estado, JSON.stringify(r.cuerpo)).toBe(200)
  })

  test('41 fotos no, 40 sí', async () => {
    await rechaza('/noticias', noticia('Muchas', { fotos: Array(41).fill(foto) }))
    await crear('noticias', noticia('Justas', { fotos: Array(40).fill(foto) }))
  })

  test('solo vídeos de YouTube', async () => {
    for (const video of [
      'https://vimeo.com/1',
      'http://www.youtube.com/watch?v=abc',
      'https://youtube.com.example.com/watch?v=abc',
      'https://example.com/?u=https://youtu.be/abc',
      'https://www.youtube.com/watch',
      'no es un enlace',
    ]) {
      await rechaza('/noticias', noticia('Vídeo', { video }), 'YouTube')
    }
    for (const video of [
      'https://www.youtube.com/watch?v=abc&t=2',
      'https://youtu.be/abc',
      'https://youtube.com/shorts/abc',
    ]) {
      await crear('noticias', noticia('Vídeo', { video }))
    }
  })

  test('los enlaces del club empiezan por https', async () => {
    const datos = { telefono: '1', direccion: 'Calle', correo: 'club@example.com' }
    await rechaza('/globals/datos-club', { ...datos, instagram: 'javascript:alert(1)' }, 'https://')
  })

  test('la fecha de hoy es el día de Canarias a mediodía UTC', async () => {
    const hoy = new Intl.DateTimeFormat('en-CA', { timeZone: 'Atlantic/Canary' }).format()
    const doc = await crear('noticias', noticia('Hoy'))
    expect(doc.fecha).toBe(`${hoy}T12:00:00.000Z`)
  })

  test('las fichas vacías se pueden leer antes de rellenarlas', async () => {
    for (const ficha of ['horarios', 'datos-club']) {
      expect((await leer(`/globals/${ficha}`)).estado).toBe(200)
    }
  })

  test('revalidar fuera de Next no falla', () => {
    expect(() => revalidarWeb({ context: {} })).not.toThrow()
  })
})

test('una persona normal publica, edita y borra una noticia', async () => {
  const doc = await crear('noticias', noticia('De Ana'))
  await cambiar(`/noticias/${doc.id}`, { titulo: 'De Ana, editada' })
  expect((await leer(`/noticias/${doc.id}`)).todo).toContain('editada')
  const r = await pedirApi('DELETE', `/noticias/${doc.id}`, { cookie: ana })
  expect(r.estado).toBe(200)
  expect((await leer(`/noticias/${doc.id}`)).estado).toBe(404)
})
