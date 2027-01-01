import { execFile } from 'node:child_process'
import { readdir, rm } from 'node:fs/promises'
import path from 'node:path'

import { revalidatePath } from 'next/cache.js'
import type { Payload } from 'payload'
import { afterAll, beforeAll, beforeEach, describe, expect, test, vi } from 'vitest'

import { asegurarCuentasFijas, resolverEntrada } from '@/acceso/entrar'
import { crearCookieSesion } from '@/acceso/sesion'
import { asegurarPaginas } from '@/colecciones/Paginas'
import { crearCopia } from '@/copias/copiar'
import type { Foto } from '@/payload-types'
import { caminosAntiguos, direccionesAntiguas, leerCopia } from '@/traspaso/copia'
import { aBloques } from '@/traspaso/texto'
import { planear, traspasar } from '@/traspaso/traspasar'
import { destinoAntiguo } from '@/web/redirigir'

import { ANCHOS, copiaInventada } from '../fixtures/copiaInventada'
import { pedirApi, prepararPayload } from './preparar'

vi.mock('next/cache.js', () => ({ revalidatePath: vi.fn() }))

let payload: Payload
let carpeta: string

const lanzar = async (mas: Partial<Parameters<typeof traspasar>[2]> = {}) =>
  traspasar(payload, await planear(await leerCopia(carpeta)), { contar: () => {}, ...mas })

async function baseNueva() {
  payload = await prepararPayload()
  payload.logger.level = 'silent'
  await asegurarCuentasFijas(payload)
  await asegurarPaginas(payload)
}

const noticia = async (slug: string) =>
  (await payload.find({ collection: 'noticias', where: { slug: { equals: slug } }, trash: true }))
    .docs[0]

const pagina = async (slug: string) =>
  (await payload.find({ collection: 'paginas', where: { slug: { equals: slug } }, draft: true }))
    .docs[0]

const actividad = async (nombre: string) =>
  (
    await payload.find({
      collection: 'actividades',
      where: { nombre: { equals: nombre } },
      draft: true,
    })
  ).docs[0]

const anchos = (fotos: unknown) => (fotos as Foto[]).map(({ width }) => width)

type Nodo = {
  type: string
  text?: string
  format?: number
  children?: Nodo[]
  fields?: { url: string }
}

// «h3: Lo mejor», «p: El **sábado **fuimos⏎al monte»…
function resumir(texto: unknown): string[] {
  const dentro = (nodo: Nodo): string => {
    if (nodo.type === 'linebreak') return '⏎'
    if (nodo.type === 'text') return nodo.format ? `**${nodo.text}**` : nodo.text!
    const hijos = nodo.children!.map(dentro).join(nodo.type === 'list' ? ' | ' : '')
    return nodo.type === 'link' ? `[${hijos}](${nodo.fields!.url})` : hijos
  }
  const { children } = (texto as { root: { children: Nodo[] } }).root
  return children.map((nodo) => `${nodo.type}: ${dentro(nodo)}`)
}

const volcar = async () =>
  JSON.stringify(JSON.parse(await crearCopia(payload)).tablas) +
  (await readdir(path.join(process.env.CARPETA_ARCHIVOS!, 'media'))).sort()

const ficheros = () =>
  readdir(path.join(process.env.CARPETA_ARCHIVOS!, 'media')).catch(() => [] as string[])

beforeAll(async () => {
  carpeta = await copiaInventada()
})
afterAll(() => rm(carpeta, { recursive: true }))
beforeEach(() => vi.mocked(revalidatePath).mockClear())

describe('con una base nueva', () => {
  let resultado: Awaited<ReturnType<typeof traspasar>>

  beforeAll(async () => {
    await baseNueva()
    resultado = await lanzar()
  })

  test('entran las noticias desde el 01-01-2025 en Canarias, publicadas', async () => {
    const { docs } = await payload.find({ collection: 'noticias', sort: 'fecha' })
    expect(docs.map(({ slug, _status }) => [slug, _status])).toEqual([
      ['excursion-inventada-3', 'published'],
      ['sin-fotos', 'published'],
      ['taller-inventado', 'published'],
    ])
    expect(resultado.nuevas).toEqual({ noticias: 3, paginas: 3, actividades: 1, fotos: 6 })
  })

  test('se conservan fecha y dirección, y las fotos van en su orden', async () => {
    const ficha = await noticia('excursion-inventada-3')
    expect(ficha.titulo).toBe('Excursión – inventada')
    expect(ficha.fecha).toBe('2026-01-14T12:00:00.000Z')
    expect(anchos(ficha.fotos)).toEqual([ANCHOS.segunda, ANCHOS.primera, ANCHOS.tercera])
    expect((await noticia('taller-inventado')).fecha).toBe('2026-07-01T12:00:00.000Z')
  })

  test('el texto queda en el formato del editor, sin galerías, estilos ni códigos', async () => {
    const ficha = await noticia('excursion-inventada-3')
    expect(resumir(ficha.texto)).toEqual([
      'paragraph: El **sábado **fuimos⏎al monte & volvimos.',
      'heading: Lo mejor',
      'list: Cantar | La [otra noticia](/noticias/taller-inventado)',
      'paragraph: Texto suelto',
      'paragraph: [Fuera](https://www.example.com/a?b=1&c=2), las bases',
    ])
    expect(JSON.stringify(ficha.texto)).not.toMatch(
      /gallery|margin|color|alert|vc_row|"style":"[^"]/,
    )
  })

  test('un vídeo va a su campo; si hay varios, quedan enlazados en el texto', async () => {
    expect((await noticia('excursion-inventada-3')).video).toBe(
      'https://www.youtube.com/watch?v=abcDEF12345',
    )
    const taller = await noticia('taller-inventado')
    expect(taller.video).toBeFalsy()
    expect(resumir(taller.texto)).toEqual([
      'paragraph: Hicimos un taller.',
      'paragraph: [Ver el vídeo en YouTube](https://www.youtube.com/watch?v=abcDEF12345)',
      'paragraph: [Ver el vídeo en YouTube](https://www.youtube.com/watch?v=zyxWVU98765)',
    ])
  })

  test('una foto que falta o está rota no para nada, y se dice', async () => {
    const taller = await noticia('taller-inventado')
    expect(anchos(taller.fotos)).toEqual([ANCHOS.portada, ANCHOS.cuarta])
    const avisos = resultado.avisos.join('\n')
    expect(avisos).toMatch(/taller-inventado.*no-esta/)
    expect(avisos).toMatch(/taller-inventado.*rota\.jpg/)
  })

  test('dice lo que se ha quitado', () => {
    const avisos = resultado.avisos.join('\n')
    expect(avisos).toMatch(/excursion-inventada-3.*bases\.pdf/)
    expect(avisos).toMatch(/excursion-inventada-3.*\[vc_row\]/)
    expect(avisos).toMatch(/taller-inventado.*juegos\.example\.com/)
    expect(avisos).toMatch(/voluntariado.*listado/)
    expect(avisos).toMatch(/primaria.*Los lunes de 9\.15 a 9\.45/)
    expect(avisos).toMatch(/protocolo-inventado\.docx/)
  })

  test('las fotos salen en WebP, en dos tamaños y sin repetir', async () => {
    const { docs } = await payload.find({ collection: 'fotos', pagination: false })
    expect(docs).toHaveLength(6)
    for (const { mimeType, sizes } of docs) {
      expect([mimeType, sizes?.pequena?.mimeType]).toEqual(['image/webp', 'image/webp'])
      expect(sizes?.pequena?.width).toBe(800)
    }
    expect(await ficheros()).toHaveLength(12)
  })

  test('las páginas y actividades entran como borrador', async () => {
    const publicadas = { _status: { equals: 'published' } } as const
    for (const collection of ['paginas', 'actividades'] as const) {
      expect((await payload.count({ collection, where: publicadas })).totalDocs).toBe(0)
    }
    const quienes = await pagina('quienes-somos')
    expect(quienes._status).toBe('draft')
    expect(resumir(quienes.texto)).toEqual([
      'paragraph: Un club.',
      'heading: Organización',
      'paragraph: **1. El grupo.** Cuida las plantas.',
    ])
    expect(anchos(quienes.fotos)).toEqual([ANCHOS.quinta])
    expect(resumir((await pagina('hazte-socia')).texto)).toEqual(['list: La cuota es de 1€'])
    expect(resumir((await pagina('privacidad')).texto)).toEqual(['paragraph: Lo legal.'])
    const voluntariado = await actividad('Voluntariado')
    expect(resumir(voluntariado.texto)).toEqual(['paragraph: Ayudamos.', 'paragraph: Siempre.'])
    expect(voluntariado.fotos).toEqual([])
  })

  test('de «organizacion» no se copian nombres, ni en los avisos', async () => {
    expect(await crearCopia(payload)).not.toContain('Persona Inventada')
    expect(resultado.avisos.join()).not.toContain('Persona Inventada')
    expect(resultado.avisos.join('\n')).toMatch(/organizacion.*nombres/)
  })

  test('no renueva la web ficha a ficha', async () => {
    await baseNueva()
    vi.mocked(revalidatePath).mockClear()
    await lanzar()
    expect(revalidatePath).not.toHaveBeenCalled()
  })

  test('ejecutarlo dos veces no duplica ni cambia nada', async () => {
    const antes = await volcar()
    const { nuevas } = await lanzar()
    expect(nuevas).toEqual({ noticias: 0, paginas: 0, actividades: 0, fotos: 0 })
    expect(await volcar()).toBe(antes)
  })

  test('lo que el club borra o cambia no vuelve', async () => {
    const excursion = await noticia('excursion-inventada-3')
    const [foto] = excursion.fotos as Foto[]
    await payload.delete({ collection: 'fotos', id: foto.id })
    await payload.update({
      collection: 'noticias',
      id: excursion.id,
      data: { titulo: 'Cambiado', _status: 'published' },
    })
    const sinFotos = await noticia('sin-fotos')
    await payload.delete({ collection: 'noticias', id: sinFotos.id })
    const antes = await volcar()
    await lanzar()
    expect(await volcar()).toBe(antes)
  })
})

test('no pisa una página que alguien ha editado o publicado', async () => {
  await baseNueva()
  const privacidad = await pagina('privacidad')
  await payload.update({
    collection: 'paginas',
    id: privacidad.id,
    data: { titulo: 'Privacidad nueva' },
    draft: true,
  })
  const quienes = await pagina('quienes-somos')
  await payload.update({ collection: 'paginas', id: quienes.id, data: { _status: 'published' } })
  const { avisos, nuevas } = await lanzar()
  expect(nuevas.paginas).toBe(1)
  expect(await pagina('privacidad')).toMatchObject({ titulo: 'Privacidad nueva', texto: null })
  expect(await pagina('quienes-somos')).toMatchObject({ _status: 'published', texto: null })
  expect(avisos.join('\n')).toMatch(/privacidad.*ya/)
})

test('si una dirección ya está cogida, la noticia entra con otra y lo dice', async () => {
  await baseNueva()
  await payload.create({ collection: 'noticias', data: { titulo: 'Sin fotos' }, draft: true })
  const { avisos } = await lanzar()
  expect((await noticia('sin-fotos-2'))._status).toBe('published')
  expect(avisos.join('\n')).toMatch(/sin-fotos.*sin-fotos-2/)
})

describe('si se corta a la mitad', () => {
  // Falla al apuntar la enésima ficha: los ficheros ya están guardados.
  async function cortarAlApuntar(n: number) {
    const crear = payload.create.bind(payload)
    let apuntadas = 0
    const espia = vi.spyOn(payload, 'create').mockImplementation((async (
      opciones: Parameters<typeof crear>[0],
    ) => {
      if (opciones.collection === 'traspaso' && ++apuntadas === n) throw new Error('se ha cortado')
      return crear(opciones)
    }) as never)
    await expect(lanzar()).rejects.toThrow('se ha cortado')
    espia.mockRestore()
  }

  test.each([1, 3, 4, 7])('en el paso %i, no deja nada suelto y luego sigue', async (n) => {
    await baseNueva()
    const habia = (await ficheros()).length
    await cortarAlApuntar(n)
    const { totalDocs } = await payload.count({ collection: 'fotos' })
    expect((await ficheros()).length - habia).toBe(totalDocs * 2)
    expect((await payload.count({ collection: 'traspaso' })).totalDocs).toBe(n - 1)

    await lanzar()
    expect((await ficheros()).length - habia).toBe(12)
    expect((await payload.count({ collection: 'fotos' })).totalDocs).toBe(6)
    expect((await payload.count({ collection: 'noticias' })).totalDocs).toBe(3)
    expect((await payload.count({ collection: 'actividades' })).totalDocs).toBe(1)
    expect(anchos((await noticia('excursion-inventada-3')).fotos)).toEqual([
      ANCHOS.segunda,
      ANCHOS.primera,
      ANCHOS.tercera,
    ])
  })

  test('si entretanto el club borra una foto ya traída, no vuelve', async () => {
    await baseNueva()
    await cortarAlApuntar(3)
    const { docs } = await payload.find({ collection: 'fotos', limit: 1 })
    await payload.delete({ collection: 'fotos', id: docs[0].id })
    await lanzar()
    expect((await payload.count({ collection: 'fotos' })).totalDocs).toBe(5)
    expect((await payload.count({ collection: 'noticias' })).totalDocs).toBe(3)
  })
})

test('cuenta las escrituras antes de empezar y no pasa del límite', async () => {
  await baseNueva()
  const dicho: string[] = []
  // Seis fotos buenas y la rota, a dos ficheros cada una.
  await expect(lanzar({ limite: 13, contar: (t) => dicho.push(t) })).rejects.toThrow(/14/)
  expect(dicho.join('\n')).toMatch(/14 escrituras/)
  expect((await payload.count({ collection: 'traspaso' })).totalDocs).toBe(0)
  await lanzar({ limite: 14 })
})

test('el registro del traspaso está cerrado, también para quien administra', async () => {
  const persona = await resolverEntrada(payload, { correo: 'naira@example.com', verificado: true })
  const cookie = await crearCookieSesion(payload, persona!)
  const { docs } = await payload.find({ collection: 'traspaso', limit: 1 })
  const datos = { clave: 'x', destino: 'y' }
  for (const quien of [cookie, undefined]) {
    for (const [metodo, ruta] of [
      ['GET', '/traspaso'],
      ['GET', `/traspaso/${docs[0].id}`],
      ['POST', '/traspaso'],
      ['PATCH', `/traspaso/${docs[0].id}`],
      ['DELETE', `/traspaso/${docs[0].id}`],
    ]) {
      const { estado } = await pedirApi(metodo, ruta, {
        cookie: quien,
        datos: metodo === 'GET' ? undefined : datos,
      })
      expect(estado, `${metodo} ${ruta}`).toBe(403)
    }
  }
  expect(payload.collections.traspaso.config.admin.hidden).toBe(true)
  expect(JSON.parse(await crearCopia(payload)).tablas.traspaso).not.toHaveLength(0)
})

test('las direcciones salen de la copia, y se guardan en orden y sin decir cuáles son', async () => {
  const copia = await leerCopia(carpeta)
  const caminos = caminosAntiguos(copia)
  expect(caminos).toEqual({
    '/': '/',
    '/?p=101': '/noticias/excursion-inventada-3',
    '/?p=102': '/noticias/taller-inventado',
    '/?p=104': '/noticias',
    '/?p=105': '/contacto',
    '/?p=201': '/',
    '/?p=202': '/quienes-somos',
    '/?p=203': '/quienes-somos',
    '/?p=204': '/actividades',
    '/?p=205': '/privacidad',
    '/?p=206': '/horarios',
    '/?p=207': '/hazte-socia?antigua',
    '/?p=208': '/contacto',
    '/?p=6186': '/noticias',
    '/contacto': '/contacto',
    '/contacto-donde-estamos': '/contacto',
    '/excursion-inventada-3': '/noticias/excursion-inventada-3',
    '/hazte-socia': '/hazte-socia?antigua',
    '/inicio': '/',
    '/noticia-vieja': '/noticias',
    '/noticias/portada': '/noticias',
    '/organizacion': '/quienes-somos',
    '/politica-de-privacidad': '/privacidad',
    '/primaria': '/horarios',
    '/quienes-somos': '/quienes-somos',
    '/sin-fotos': '/noticias/sin-fotos',
    '/taller-inventado': '/noticias/taller-inventado',
    '/tercera': '/',
    '/voluntariado': '/actividades',
  })
  const direcciones = direccionesAntiguas(copia)
  const claves = Object.keys(direcciones)
  expect(claves).toHaveLength(Object.keys(caminos).length)
  expect(claves).toEqual(claves.toSorted())
  expect(JSON.stringify(direcciones)).not.toMatch(/sin-fotos|noticia-vieja|tercera|portada/)
  for (const [camino, destino] of Object.entries(caminos)) {
    const visitada = camino.includes('?') ? camino : `${camino}/`
    expect(destinoAntiguo(visitada, direcciones) ?? '/', camino).toBe(destino)
  }
})

test.each<[string, string, string[]]>([
  ['negrita partida', '<p><b>Uno</b><strong> dos</strong></p>', ['paragraph: **Uno dos**']],
  ['saltos sueltos', '<p><br>Uno<br><br/></p><br>', ['paragraph: Uno']],
  ['un título dentro de otro bloque', '<p><h5><p>A</p></h5>B</p>', ['heading: A', 'paragraph: B']],
  ['listas dentro de listas', '<ol><li>A<ul><li>B</li></ul></li></ol>', ['list: A | B']],
  ['dos listas seguidas', '<ul><li>A</li></ul><ol><li>B</li></ol>', ['list: A', 'list: B']],
  [
    'un pie de foto',
    '<figure><img src="x"><figcaption>Pie</figcaption></figure>',
    ['paragraph: Pie'],
  ],
  ['un enlace peligroso', '<p><a href="javascript:x()">A</a></p>', ['paragraph: A']],
  [
    'un enlace sin texto',
    '<p>A<a href="https://x.example.com"><img src="x"></a></p>',
    ['paragraph: A'],
  ],
  ['puntos suspensivos entre corchetes', '<p>Sigue [...]</p>', ['paragraph: Sigue [...]']],
  ['un menor que suelto', '<p>1 < 2 &lt; 3</p>', ['paragraph: 1 < 2 < 3']],
  ['código sin cerrar', '<p>A</p><!-- x <p>B</p> --><p>C', ['paragraph: A', 'paragraph: C']],
])('texto: %s', (_, html, esperado) => {
  const { bloques } = aBloques(html, (url) => (url.startsWith('https:') ? url : null))
  expect(resumir({ root: { children: bloques } })).toEqual(esperado)
})

describe('scripts/traspaso.ts', () => {
  const ejecutar = (entorno: Record<string, string>, ...argumentos: string[]) =>
    new Promise<{ codigo: number; salida: string }>((listo) => {
      execFile(
        'pnpm',
        ['traspaso', '--copia', carpeta, ...argumentos],
        { env: { ...process.env, ...entorno }, timeout: 60_000 },
        (error, fuera, errores) =>
          listo({ codigo: error ? Number(error.code) : 0, salida: fuera + errores }),
      )
    })
  const FUERA = { DATABASE_URL: 'postgres://usuario:secreta@base.example.com/naira' }

  test('en una base de fuera pide confirmarla, sin enseñar la clave', async () => {
    for (const extra of [[], ['--confirmar', 'otra/base']]) {
      const { codigo, salida } = await ejecutar(
        { ...FUERA, BLOB_READ_WRITE_TOKEN: 'vercel_blob_rw_prueba_inventado' },
        ...extra,
      )
      expect(codigo).toBe(1)
      expect(salida).toContain('base.example.com/naira')
      expect(salida).toContain('3 noticias')
      expect(salida).toContain('--confirmar base.example.com/naira')
      expect(salida).not.toMatch(/secreta|usuario/)
    }
  }, 60_000)

  test('no mezcla una base de fuera con fotos en este ordenador, ni al revés', async () => {
    const sinAlmacen = await ejecutar(FUERA, '--confirmar', 'base.example.com/naira')
    expect([sinAlmacen.codigo, sinAlmacen.salida]).toEqual([1, expect.stringContaining('BLOB')])
    const conAlmacen = await ejecutar({ BLOB_READ_WRITE_TOKEN: 'vercel_blob_rw_prueba_inventado' })
    expect([conAlmacen.codigo, conAlmacen.salida]).toEqual([1, expect.stringContaining('BLOB')])
  }, 60_000)

  test('en la base local lo trae todo y termina bien', async () => {
    await baseNueva()
    const { codigo, salida } = await ejecutar({})
    expect(salida).toContain('127.0.0.1:54329/naira_test')
    expect(salida).toMatch(/3 noticias/)
    expect(codigo).toBe(0)
    expect((await payload.count({ collection: 'noticias' })).totalDocs).toBe(3)
  }, 60_000)
})
