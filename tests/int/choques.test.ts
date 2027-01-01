import { randomUUID } from 'node:crypto'

import type { Payload } from 'payload'
import { beforeAll, describe, expect, test, vi } from 'vitest'

import { crearCookieSesion } from '@/acceso/sesion'
import { asegurarPaginas } from '@/colecciones/Paginas'

import { pedirApi, prepararPayload } from './preparar'

let payload: Payload
let ana: string
let eva: string

const texto = (frase: string) => ({
  root: {
    type: 'root',
    format: '' as const,
    indent: 0,
    version: 1,
    direction: null,
    children: [
      { type: 'paragraph', version: 1, children: [{ type: 'text', text: frase, version: 1 }] },
    ],
  },
})

const consulta = async (sql: string, valores?: unknown[]) =>
  (await payload.db.pool.query(sql, valores)).rows

beforeAll(async () => {
  payload = await prepararPayload()
  payload.logger.level = 'fatal'
  await asegurarPaginas(payload)
  const sesion = async (nombre: string, email: string) =>
    crearCookieSesion(
      payload,
      await payload.create({ collection: 'personas', data: { nombre, email } }),
    )
  ana = await sesion('Ana', 'ana@example.com')
  eva = await sesion('Eva', 'eva@example.com')
})

type Ficha = { ruta: string; global?: boolean; campo: string; datos: Record<string, unknown> }

const AUTOGUARDAR = '?draft=true&autosave=true'

const nueva = async (coleccion: 'actividades' | 'noticias', datos: Record<string, unknown>) =>
  (
    await payload.create({
      collection: coleccion,
      data: { ...datos, _status: 'published' } as never,
    })
  ).id

const FICHAS: Record<string, () => Promise<Ficha>> = {
  Noticias: async () => {
    const datos = { titulo: 'Excursión', fecha: '2026-12-30T12:00:00.000Z', texto: texto('x') }
    return { ruta: `/noticias/${await nueva('noticias', datos)}`, campo: 'titulo', datos }
  },
  Actividades: async () => {
    const datos = { nombre: 'Taller', grupos: ['primaria'], cuando: 'sábados', resumen: 'Pintar' }
    return { ruta: `/actividades/${await nueva('actividades', datos)}`, campo: 'nombre', datos }
  },
  Páginas: async () => {
    const [{ id }] = await consulta(`select id from paginas where slug = 'familias'`)
    const datos = { titulo: 'Familias', texto: texto('x') }
    await payload.update({ collection: 'paginas', id, data: { ...datos, _status: 'published' } })
    return { ruta: `/paginas/${id}`, campo: 'titulo', datos }
  },
}

const GLOBALES: Record<string, () => Promise<Ficha>> = {
  Horarios: async () => ({ ruta: '/globals/horarios', global: true, campo: 'filas', datos: {} }),
  Portada: async () => ({ ruta: '/globals/portada', global: true, campo: 'frase', datos: {} }),
  'Datos del club': async () => ({
    ruta: '/globals/datos-club',
    global: true,
    campo: 'telefono',
    datos: { direccion: 'Calle Falsa, 1', correo: 'club@example.com' },
  }),
}

const fila = (dias: string) => [{ grupo: 'primaria', dias, inicio: '17:00', fin: '18:00' }]
const valorDe = ({ campo }: Ficha, valor: string) => (campo === 'filas' ? fila(valor) : valor)

async function leer({ ruta }: Ficha, consultaDe = '?draft=true&depth=0') {
  const { cuerpo } = await pedirApi('GET', ruta + consultaDe, { cookie: ana })
  return cuerpo
}

async function valorGuardado(ficha: Ficha) {
  const valor = (await leer(ficha))[ficha.campo]
  return ficha.campo === 'filas' ? valor[0]?.dias : valor
}

// Una pestaña abierta: manda lo que leyó al abrirse y quién es, como el campo «edicion» del panel.
async function abrir(ficha: Ficha, cookie: string) {
  const { edicion } = await leer(ficha)
  const propia = randomUUID()
  let aceptadas = [edicion ?? '']
  const guardar = async (valor: string, consultaDe = ficha.global ? '' : AUTOGUARDAR) => {
    const { estado, cuerpo } = await pedirApi(
      ficha.global ? 'POST' : 'PATCH',
      ficha.ruta + consultaDe,
      {
        cookie,
        datos: {
          ...ficha.datos,
          [ficha.campo]: valorDe(ficha, valor),
          ...(ficha.global ? {} : { _status: consultaDe ? 'draft' : 'published' }),
          edicion: [...aceptadas, propia].join('/'),
        },
      },
    )
    return { estado, cuerpo }
  }
  const despublicada = () => (aceptadas = [propia, `${propia}!`])
  return { guardar, despublicada }
}

const CHOQUE = /ha cambiado en otro sitio/

describe.each(Object.entries({ ...FICHAS, ...GLOBALES }))('%s', (_, preparar) => {
  test('quien la abrió antes de un cambio de otra persona no lo pisa', async () => {
    const ficha = await preparar()
    const deAna = await abrir(ficha, ana)
    const deEva = await abrir(ficha, eva)
    expect((await deEva.guardar('De Eva')).estado).toBe(200)
    const { estado, cuerpo } = await deAna.guardar('De Ana')
    expect(estado).toBe(409)
    expect(cuerpo.errors[0].data.errors).toEqual([
      { path: 'edicion', message: expect.stringMatching(CHOQUE) },
    ])
    expect(await valorGuardado(ficha)).toBe('De Eva')
    // Al volver a cargarla, sigue trabajando.
    expect((await (await abrir(ficha, ana)).guardar('De Ana')).estado).toBe(200)
    expect((await deEva.guardar('De Eva, otra vez')).estado).toBe(409)
    expect(await valorGuardado(ficha)).toBe('De Ana')
  })

  test('la misma persona con una pestaña vieja tampoco', async () => {
    const ficha = await preparar()
    const vieja = await abrir(ficha, ana)
    await (await abrir(ficha, ana)).guardar('Nueva')
    expect((await vieja.guardar('Vieja')).estado).toBe(409)
    expect(await valorGuardado(ficha)).toBe('Nueva')
  })

  test('sus propios guardados seguidos pasan, aunque no le haya llegado ninguna respuesta', async () => {
    const ficha = await preparar()
    const deAna = await abrir(ficha, ana)
    for (const valor of ['Uno', 'Dos', 'Tres'])
      expect((await deAna.guardar(valor)).estado).toBe(200)
    expect(await valorGuardado(ficha)).toBe('Tres')
  })

  test('sin sesión no se ve la marca', async () => {
    const ficha = await preparar()
    const consultaDe = ficha.global ? '' : '?depth=0'
    await (await abrir(ficha, ana)).guardar('Visible', '')
    expect(await leer(ficha, consultaDe)).toHaveProperty('edicion')
    const { estado, cuerpo } = await pedirApi('GET', ficha.ruta + consultaDe)
    expect(estado).toBe(200)
    expect(cuerpo).not.toHaveProperty('edicion')
  })
})

describe.each(Object.entries(FICHAS))('%s, con borradores', (_, preparar) => {
  test('ni «Publicar» ni guardar el borrador a mano pisan lo de otra', async () => {
    const ficha = await preparar()
    const deAna = await abrir(ficha, ana)
    await (await abrir(ficha, eva)).guardar('De Eva', '')
    for (const consultaDe of ['', '?draft=true']) {
      const { estado, cuerpo } = await deAna.guardar('De Ana', consultaDe)
      expect(estado).toBe(409)
      expect(cuerpo.errors[0].message).toMatch(CHOQUE)
    }
    expect((await leer(ficha, '?depth=0'))[ficha.campo]).toBe('De Eva')
  })

  test('al autoguardar no sale además el mensaje corto, que se repetiría con cada letra', async () => {
    const ficha = await preparar()
    const deAna = await abrir(ficha, ana)
    await (await abrir(ficha, eva)).guardar('De Eva')
    expect((await deAna.guardar('De Ana')).cuerpo.errors[0].message).toBe('')
  })

  test('después de despublicar se puede seguir; las demás pestañas se enteran', async () => {
    const ficha = await preparar()
    const deAna = await abrir(ficha, ana)
    const deEva = await abrir(ficha, eva)
    await deAna.guardar('Antes')
    const { estado } = await pedirApi('PATCH', `${ficha.ruta}?unpublishAllLocales=true`, {
      cookie: ana,
      datos: { _status: 'draft' },
    })
    expect(estado).toBe(200)
    expect((await deEva.guardar('De Eva')).estado).toBe(409)
    deAna.despublicada()
    expect((await deAna.guardar('Después')).estado).toBe(200)
    expect((await deAna.guardar('Y otra')).estado).toBe(200)
  })

  test('volver a lo publicado funciona, y quien la tuviera abierta se entera', async () => {
    const ficha = await preparar()
    const deEva = await abrir(ficha, eva)
    await (await abrir(ficha, ana)).guardar('A medias')
    const publicada = await leer(ficha, '?depth=0')
    const { estado } = await pedirApi('PATCH', ficha.ruta, { cookie: ana, datos: publicada })
    expect(estado).toBe(200)
    expect((await deEva.guardar('De Eva')).estado).toBe(409)
  })
})

test('una ficha nueva o duplicada desde el panel guarda la marca de quien la crea', async () => {
  const datos = { titulo: 'Nueva', edicion: '/!/marca-de-ana' }
  const nuevaFicha = await pedirApi('POST', '/noticias?draft=true', { cookie: ana, datos })
  expect(nuevaFicha.cuerpo.doc.edicion).toBe('marca-de-ana')
  const ficha = await FICHAS.Noticias()
  const copia = await pedirApi('POST', `${ficha.ruta}/duplicate?draft=true`, { cookie: eva })
  expect(copia.estado).toBe(200)
  expect(copia.cuerpo.doc.edicion).not.toBe((await leer(ficha)).edicion)
})

const versionDe = async (tabla: string, campo: string, valor: string) =>
  (await consulta(`select id from ${tabla} where ${campo} = $1 order by id limit 1`, [valor]))[0].id

test('restaurar una versión de una noticia funciona, y quien la tuviera abierta se entera', async () => {
  const ficha = await FICHAS.Noticias()
  const deAna = await abrir(ficha, ana)
  await deAna.guardar('La primera', '')
  await deAna.guardar('La segunda', '')
  const id = await versionDe('_noticias_v', 'version_titulo', 'La primera')
  expect((await pedirApi('POST', `/noticias/versions/${id}`, { cookie: eva })).estado).toBe(200)
  expect(await valorGuardado(ficha)).toBe('La primera')
  expect((await deAna.guardar('De Ana')).estado).toBe(409)
  expect((await (await abrir(ficha, eva)).guardar('De Eva')).estado).toBe(200)
})

test('restaurar los horarios también, aunque la versión sea de quien los tiene abiertos', async () => {
  const ficha = await GLOBALES.Horarios()
  const deAna = await abrir(ficha, ana)
  await deAna.guardar('los martes')
  await deAna.guardar('los jueves')
  const [{ version }] = await consulta(
    `select _parent_id as version from _horarios_v_version_filas where dias = 'los martes' limit 1`,
  )
  const r = await pedirApi('POST', `/globals/horarios/versions/${version}`, { cookie: eva })
  expect(r.estado).toBe(200)
  expect(await valorGuardado(ficha)).toBe('los martes')
  expect((await deAna.guardar('los viernes')).estado).toBe(409)
  expect((await (await abrir(ficha, eva)).guardar('los lunes')).estado).toBe(200)
})

test('se guardan las 20 últimas versiones de los horarios', async () => {
  for (let n = 1; n <= 22; n++)
    await payload.updateGlobal({ slug: 'horarios', data: { filas: fila(`día ${n}`) as never } })
  const { docs } = await payload.findGlobalVersions({ slug: 'horarios', limit: 50, sort: 'id' })
  expect(docs).toHaveLength(20)
  expect(docs[0].version.filas?.[0].dias).toBe('día 3')
})

test('lo que no viene de una ficha abierta se guarda sin más, y quien la tenga abierta se entera', async () => {
  const ficha = await FICHAS.Páginas()
  const deAna = await abrir(ficha, ana)
  const id = Number(ficha.ruta.split('/')[2])
  await payload.update({ collection: 'paginas', id, data: { titulo: 'Un script' }, draft: true })
  expect((await deAna.guardar('De Ana')).estado).toBe(409)
  expect(await valorGuardado(ficha)).toBe('Un script')
})

test('también con una ficha de antes de que existiera la marca', async () => {
  const ficha = await FICHAS.Noticias()
  await consulta('update noticias set edicion = null')
  await consulta('update _noticias_v set version_edicion = null')
  const deAna = await abrir(ficha, ana)
  const deEva = await abrir(ficha, eva)
  expect((await deEva.guardar('De Eva')).estado).toBe(200)
  expect((await deAna.guardar('De Ana')).estado).toBe(409)
})

test.each([
  ['una noticia', FICHAS.Noticias, 'select 1 from noticias for update'],
  ['los horarios', GLOBALES.Horarios, `select pg_advisory_xact_lock(hashtext('edicion:horarios'))`],
])('si dos guardan %s en el mismo instante, solo entra una', async (_, preparar, bloqueo) => {
  const ficha = await preparar()
  const abiertas = [await abrir(ficha, ana), await abrir(ficha, eva)]
  const cliente = await payload.db.pool.connect()
  let guardados: Promise<{ estado: number }[]>
  try {
    await cliente.query(`begin; ${bloqueo}`)
    guardados = Promise.all(abiertas.map(({ guardar }, i) => guardar(`La ${i}`)))
    await vi.waitFor(
      async () =>
        expect(await consulta('select 1 from pg_locks where not granted')).toHaveLength(2),
      5_000,
    )
    await cliente.query('commit')
  } finally {
    await cliente.query('rollback')
    cliente.release()
  }
  const estados = (await guardados).map(({ estado }) => estado)
  expect(estados.toSorted()).toEqual([200, 409])
  expect(await valorGuardado(ficha)).toBe(`La ${estados.indexOf(200)}`)
})
