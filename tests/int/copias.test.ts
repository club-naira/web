import { execFile } from 'node:child_process'
import { mkdtemp, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import path from 'node:path'

import { del, list, put } from '@vercel/blob'
import { nodemailerAdapter } from '@payloadcms/email-nodemailer'
import { defaultLoggerOptions, getPayload, type Payload } from 'payload'
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, test, vi } from 'vitest'

import { asegurarCuentasFijas, resolverEntrada } from '@/acceso/entrar'
import { crearCookieSesion } from '@/acceso/sesion'
import { GET, maxDuration } from '@/app/cron/diario/route'
import { asegurarPaginas, PAGINAS } from '@/colecciones/Paginas'
import { crearCopia, guardarCopia } from '@/copias/copiar'
import { CopiaRechazada, recuperarCopia } from '@/copias/recuperar'
import type { Persona } from '@/payload-types'
import { guardarSolicitud } from '@/solicitudes/guardar'
import {
  actividadesOfrecidas,
  datosClub,
  horarios,
  noticia,
  pagina,
  portada,
  ultimasNoticias,
} from '@/web/consultas'

import { BASE_DE_PRUEBAS } from '../baseDePruebas'
import { foto, pdf } from '../fixtures/imagenes'
import { migrations } from '../../migrations'
import { pedirApi, prepararPayload } from './preparar'

vi.mock('next/headers', () => ({
  draftMode: async () => ({ isEnabled: false }),
  headers: async () => new Headers(),
}))
vi.mock('@payloadcms/email-nodemailer', () => ({ nodemailerAdapter: vi.fn() }))
vi.mock('payload', async (original) => {
  const payload = await original<typeof import('payload')>()
  return { ...payload, getPayload: vi.fn(payload.getPayload) }
})
vi.mock('@vercel/blob', async (original) => ({
  ...(await original<typeof import('@vercel/blob')>()),
  del: vi.fn(),
  list: vi.fn(),
  put: vi.fn(),
}))

const DOMINGO = new Date('2027-01-03T04:20:00.000Z')
const LUNES = new Date('2027-01-04T04:20:00.000Z')
const NOMBRE = 'Inventada Apellidez'

let payload: Payload
let original: string
let antes: Awaited<ReturnType<typeof volcar>>
let ids: Record<string, number>
let escrito: string
const almacen = new Map<string, string>()

const texto = (frase: string) => ({
  root: {
    type: 'root',
    format: '' as const,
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

const consulta = async (sql: string, valores?: unknown[]) =>
  (await payload.db.pool.query(sql, valores)).rows

// Lee la base por su cuenta, sin preguntar a la copia qué tablas hay.
async function volcar() {
  const tablas = await consulta(
    `select table_name as nombre from information_schema.tables where table_schema = 'public'
     and table_name !~ '^(solicitudes|payload_kv|payload_locked_documents|payload_migrations)'
     order by 1`,
  )
  const todo: Record<string, Record<string, unknown>[]> = {}
  for (const { nombre } of tablas) {
    todo[nombre] = (
      await consulta(`select row_to_json(t) as fila from "${nombre}" t order by id`)
    ).map(({ fila }) => fila)
  }
  const deSolicitudes = todo.payload_preferences.filter(({ key }) =>
    String(key).startsWith('collection-solicitudes'),
  )
  todo.payload_preferences = todo.payload_preferences.filter((p) => !deSolicitudes.includes(p))
  todo.payload_preferences_rels = todo.payload_preferences_rels.filter(
    (rel) => !deSolicitudes.some(({ id }) => id === rel.parent_id),
  )
  return todo
}

const arrancar = async () => {
  await asegurarCuentasFijas(payload)
  await asegurarPaginas(payload)
}

const baseNueva = async () => {
  payload = await prepararPayload()
  await arrancar()
}

async function sesion(correo: string) {
  const persona = await resolverEntrada(payload, { correo, verificado: true })
  return crearCookieSesion(payload, persona!)
}

async function preferencia(clave: string, persona: Persona) {
  const { estado } = await pedirApi('POST', `/payload-preferences/${clave}`, {
    cookie: await crearCookieSesion(payload, persona),
    datos: { value: { limit: 25 } },
  })
  expect(estado).toBe(200)
}

const alta = () =>
  guardarSolicitud(
    payload,
    {
      nombre: NOMBRE,
      fechaNacimiento: '2014-05-06T12:00:00.000Z',
      direccion: 'Calle Imaginaria, 7',
      codigoPostal: '38001',
      localidad: 'Santa Cruz de Tenerife',
      tutorNombre: 'Tutora Ficticia',
      tutorCorreo: 'tutora@example.com',
      tutorTelefono: '600000123',
      iban: 'ES9121000418450200051332',
      usoImagenes: 'no',
      informacion: false,
      autorizaciones: { texto: 'Acepto', fecha: '2026-12-30T12:00:00.000Z' },
    },
    'envio-inventado',
  )

async function llenar(): Promise<Record<string, number>> {
  const naira = (await resolverEntrada(payload, { correo: 'naira@example.com', verificado: true }))!
  const ana = await payload.create({
    collection: 'personas',
    data: { nombre: 'Ana', email: 'Ana.Prueba@example.com' },
  })
  const fotos: number[] = []
  for (const alt of ['Una', 'Dos', 'Tres']) {
    const datos = await foto(1200, 900)
    const { id } = await payload.create({
      collection: 'fotos',
      data: { alt },
      file: { data: datos, mimetype: 'image/jpeg', name: 'x.jpg', size: datos.length },
    })
    fotos.push(id)
  }
  const documento = await payload.create({
    collection: 'documentos',
    data: { titulo: 'Autorización' },
    file: { data: pdf(), mimetype: 'application/pdf', name: 'x.pdf', size: pdf().length },
  })

  const conCambios = await payload.create({
    collection: 'noticias',
    data: {
      titulo: 'Torrijas en el Naira',
      fecha: '2026-03-20T12:00:00.000Z',
      texto: texto('Lo publicado'),
      video: 'https://youtu.be/inventado',
      fotos,
      _status: 'published',
    },
  })
  await payload.update({
    collection: 'noticias',
    id: conCambios.id,
    data: { fotos: [fotos[2], fotos[0], fotos[1]], _status: 'published' },
  })
  await payload.update({
    collection: 'noticias',
    id: conCambios.id,
    draft: true,
    data: { titulo: 'Título a medias', texto: texto('Lo pendiente'), fotos: [fotos[1]] },
  })
  const sinPublicar = await payload.create({
    collection: 'noticias',
    draft: true,
    data: { titulo: 'Nunca publicada', texto: texto('Un «borrador» con ñ, €, 🎉 y \\ ') },
  })
  const enPapelera = await payload.create({
    collection: 'noticias',
    data: {
      titulo: 'A la papelera',
      fecha: '2026-04-20T12:00:00.000Z',
      texto: texto('Adiós'),
      _status: 'published',
    },
  })
  await payload.update({
    collection: 'noticias',
    id: enPapelera.id,
    data: { deletedAt: '2026-12-01T10:00:00.000Z' },
  })
  await consulta('update noticias set created_at = $1 where id = $2', [
    '2026-03-20T09:08:07.123Z',
    conCambios.id,
  ])

  const actividad = async (nombre: string) =>
    (
      await payload.create({
        collection: 'actividades',
        data: {
          nombre,
          grupos: ['universitarias', 'primaria'],
          cuando: 'sábados de 12:00 a 14:00',
          resumen: `Resumen de ${nombre}`,
          fotos: [fotos[1]],
          documento: documento.id,
          _status: 'published',
        },
      })
    ).id
  const taller = await actividad('Taller')
  const campamento = await actividad('Campamento')
  const { _order } = await payload.findByID({ collection: 'actividades', id: taller })
  const orden = await pedirApi('POST', '/reorder', {
    cookie: await crearCookieSesion(payload, ana),
    datos: {
      collectionSlug: 'actividades',
      docsToMove: [campamento],
      newKeyWillBe: 'less',
      orderableFieldName: '_order',
      target: { id: taller, key: _order },
    },
  })
  expect(orden.estado).toBe(200)

  await payload.update({
    collection: 'paginas',
    where: { slug: { equals: 'quienes-somos' } },
    data: {
      texto: texto('Somos el club'),
      fotos: [fotos[1], fotos[0]],
      documentos: [documento.id],
      _status: 'published',
    },
  })
  await payload.updateGlobal({
    slug: 'horarios',
    data: {
      filas: [
        { grupo: 'primaria', dias: 'viernes', inicio: '17:30', fin: '19:30', nota: 'Con merienda' },
        { grupo: 'universitarias', dias: 'lunes', inicio: '9:00', fin: '11:00' },
      ],
    },
  })
  await payload.updateGlobal({
    slug: 'portada',
    data: { frase: 'Un club de amigas', foto: fotos[2], actividadDestacada: campamento },
  })
  await payload.updateGlobal({
    slug: 'datos-club',
    data: { telefono: '600 000 000', direccion: 'Calle Falsa, 1', correo: 'club@example.com' },
  })

  await preferencia('collection-solicitudes', naira)
  await preferencia('collection-noticias', ana)
  await preferencia('collection-solicitudes-1', naira)

  await alta()
  return {
    ana: ana.id,
    conCambios: conCambios.id,
    sinPublicar: sinPublicar.id,
    enPapelera: enPapelera.id,
    ultimaFoto: fotos[2],
    primeraFoto: fotos[0],
    segundaFoto: fotos[1],
  }
}

beforeAll(async () => {
  await baseNueva()
  payload.logger.level = 'error'
  ids = await llenar()
  antes = await volcar()
  original = await crearCopia(payload)
})

afterAll(async () => {
  await payload.delete({ collection: 'fotos', where: { id: { exists: true } } })
  await payload.delete({ collection: 'documentos', where: { id: { exists: true } } })
})

beforeEach(() => {
  escrito = ''
  vi.stubEnv('COPIAS_BLOB_TOKEN', 'token-de-copias')
  const anotar = (...textos: unknown[]) => {
    escrito += textos.map(String).join(' ')
    return true
  }
  vi.spyOn(defaultLoggerOptions, 'write').mockImplementation(anotar)
  vi.spyOn(console, 'error').mockImplementation(anotar)
  vi.spyOn(console, 'warn').mockImplementation(anotar)
  almacen.clear()
  vi.mocked(put).mockImplementation(async (nombre, datos, opciones) => {
    expect(opciones).toMatchObject({ access: 'private', token: 'token-de-copias' })
    if (almacen.has(nombre) && !opciones.allowOverwrite) throw new Error('blob already exists')
    almacen.set(nombre, String(datos))
    return { pathname: nombre } as never
  })
  vi.mocked(list).mockImplementation(async (opciones) => {
    expect(opciones?.token).toBe('token-de-copias')
    const nombres = [...almacen.keys()].filter((n) => n.startsWith(opciones?.prefix ?? ''))
    return { blobs: nombres.map((pathname) => ({ pathname })), hasMore: false } as never
  })
  vi.mocked(del).mockImplementation(async (nombres, opciones) => {
    expect(opciones?.token).toBe('token-de-copias')
    for (const nombre of [nombres].flat()) almacen.delete(nombre)
  })
})

afterEach(() => {
  vi.useRealTimers()
  vi.restoreAllMocks()
  vi.unstubAllEnvs()
  vi.mocked(put).mockReset()
  vi.mocked(list).mockReset()
  vi.mocked(del).mockReset()
})

describe('la copia', () => {
  test('no contiene solicitudes, ni sus preferencias, ni sesiones', () => {
    expect(original).not.toContain('solicitudes')
    expect(original).not.toContain(NOMBRE)
    expect(original).not.toContain('envio-inventado')
    expect(original).toContain('collection-noticias')
    const { version, fecha, tablas } = JSON.parse(original)
    expect(version).toBe(1)
    expect(Date.parse(fecha)).toBeGreaterThan(0)
    expect(Object.keys(tablas).sort()).toEqual(Object.keys(antes).sort())
    expect(Object.keys(tablas).join()).not.toMatch(/locked|jobs|_kv|migrations|sessions/)
  })

  test('es de un solo momento, aunque alguien publique mientras se hace', async () => {
    const cliente = await payload.db.pool.connect()
    let copia: Promise<string>
    try {
      await cliente.query('begin')
      await cliente.query('lock table fotos in access exclusive mode')
      copia = crearCopia(payload)
      await vi.waitFor(async () =>
        expect(await consulta('select 1 from pg_locks where not granted')).not.toEqual([]),
      )
      for (const tabla of Object.keys(antes).filter((t) =>
        /^(noticias|personas|horarios)$/.test(t),
      ))
        await cliente.query(`update ${tabla} set updated_at = '2030-01-01'`)
      await cliente.query('commit')
    } finally {
      await cliente.query('rollback')
      cliente.release()
    }
    try {
      expect(JSON.parse(await copia).tablas).toEqual(JSON.parse(original).tablas)
    } finally {
      for (const tabla of ['noticias', 'personas', 'horarios'])
        for (const { id, updated_at } of antes[tabla])
          await consulta(`update ${tabla} set updated_at = $1 where id = $2`, [updated_at, id])
    }
    expect(await volcar()).toEqual(antes)
  }, 20_000)
})

describe('recuperar', () => {
  test('sobre una base con noticias da error, sin cambios', async () => {
    await expect(recuperarCopia(payload, original)).rejects.toThrow('noticias')
    expect(await volcar()).toEqual(antes)
    expect(await consulta('select nombre from solicitudes')).toEqual([{ nombre: NOMBRE }])
  })

  describe('en una base recién arrancada', () => {
    beforeAll(async () => {
      await baseNueva()
      await recuperarCopia(payload, original)
    })

    test('vuelve cada campo de cada tabla, sin duplicar lo que crea el arranque', async () => {
      expect(antes.personas).toHaveLength(3)
      expect(antes.paginas).toHaveLength(PAGINAS.length)
      expect(await volcar()).toEqual(antes)
      await arrancar()
      expect(await volcar()).toEqual(antes)
    })

    test('el panel ve publicada, pendiente, sin publicar, papelera e historial', async () => {
      const leer = (id: number, draft = false) =>
        payload.findByID({
          collection: 'noticias',
          id,
          draft,
          depth: 0,
          trash: true,
          showHiddenFields: true,
        })
      const { conCambios, sinPublicar, enPapelera, primeraFoto, segundaFoto, ultimaFoto } = ids
      expect(await leer(conCambios)).toMatchObject({
        titulo: 'Torrijas en el Naira',
        slug: 'torrijas-en-el-naira',
        fecha: '2026-03-20T12:00:00.000Z',
        createdAt: '2026-03-20T09:08:07.123Z',
        texto: texto('Lo publicado'),
        fotos: [ultimaFoto, primeraFoto, segundaFoto],
        publicada: true,
        _status: 'published',
      })
      expect(await leer(conCambios, true)).toMatchObject({
        titulo: 'Título a medias',
        slug: 'torrijas-en-el-naira',
        texto: texto('Lo pendiente'),
        fotos: [segundaFoto],
        _status: 'draft',
      })
      expect(await leer(sinPublicar, true)).toMatchObject({
        titulo: 'Nunca publicada',
        texto: texto('Un «borrador» con ñ, €, 🎉 y \\ '),
        publicada: false,
        _status: 'draft',
      })
      expect(await leer(enPapelera)).toMatchObject({
        titulo: 'A la papelera',
        deletedAt: '2026-12-01T10:00:00.000Z',
      })
      const { docs } = await payload.findVersions({
        collection: 'noticias',
        where: { parent: { equals: conCambios } },
        sort: 'id',
        depth: 0,
      })
      expect(docs.map(({ version }) => [version.titulo, version.fotos])).toEqual([
        ['Torrijas en el Naira', [primeraFoto, segundaFoto, ultimaFoto]],
        ['Torrijas en el Naira', [ultimaFoto, primeraFoto, segundaFoto]],
        ['Título a medias', [segundaFoto]],
      ])
    })

    test('la web pública enseña lo mismo que antes', async () => {
      const noticias = await ultimasNoticias()
      expect(noticias.map(({ slug, titulo }) => [slug, titulo])).toEqual([
        ['torrijas-en-el-naira', 'Torrijas en el Naira'],
      ])
      expect(noticias[0].foto?.alt).toBe('Tres')
      const ficha = await noticia('torrijas-en-el-naira')
      expect(ficha).toMatchObject({ texto: texto('Lo publicado') })
      expect(ficha!.fotos.map(({ alt }) => alt)).toEqual(['Tres', 'Una', 'Dos'])
      expect(ficha!.fotos[0].src).toBeTruthy()
      expect(await noticia('nunca-publicada')).toBeNull()
      expect(await noticia('a-la-papelera')).toBeNull()
      expect((await actividadesOfrecidas()).map(({ nombre }) => nombre)).toEqual([
        'Campamento',
        'Taller',
      ])
      expect(await horarios()).toMatchObject([
        { grupo: 'primaria', dias: 'viernes', inicio: '17:30', fin: '19:30', nota: 'Con merienda' },
        { grupo: 'universitarias', dias: 'lunes', inicio: '9:00', fin: '11:00' },
      ])
      expect(await portada()).toMatchObject({
        frase: 'Un club de amigas',
        foto: { alt: 'Tres' },
        destacada: { nombre: 'Campamento' },
      })
      expect((await datosClub()).correo).toBe('club@example.com')
      const versiones = await payload.findGlobalVersions({ slug: 'horarios', depth: 0 })
      expect(versiones.docs.map(({ version }) => version.filas?.length)).toEqual([2])
      expect(await pagina('quienes-somos')).toMatchObject({
        titulo: 'Quiénes somos',
        documentos: [{ titulo: 'Autorización' }],
      })
      expect(await pagina('privacidad')).toBeNull()
    })

    test('las personas entran, publican lo pendiente y crean fichas nuevas de todo', async () => {
      const cookie = await sesion('ana.prueba@example.com')
      const pedir = async (metodo: string, ruta: string, datos?: unknown, quien = cookie) => {
        const r = await pedirApi(metodo, ruta, { cookie: quien, datos })
        expect(r.estado, JSON.stringify(r.cuerpo)).toBeLessThan(300)
        return r.cuerpo.doc
      }
      expect((await pedirApi('GET', '/personas/me', { cookie })).cuerpo.user.id).toBe(ids.ana)
      const publicada = await pedir('PATCH', `/noticias/${ids.conCambios}`, {
        titulo: 'Título a medias',
        _status: 'published',
      })
      expect(publicada.slug).toBe('torrijas-en-el-naira')
      const nueva = await pedir('POST', '/noticias', {
        titulo: 'Torrijas en el Naira',
        texto: texto('Otra'),
        fotos: [ids.primeraFoto],
        _status: 'published',
      })
      expect(nueva.id).toBe(ids.enPapelera + 1)
      expect(nueva.slug).toBe('torrijas-en-el-naira-2')
      await pedir('POST', '/actividades', {
        nombre: 'Voluntariado',
        grupos: ['primaria'],
        cuando: 'martes',
        resumen: 'Ayudar',
        _status: 'published',
      })
      expect((await actividadesOfrecidas()).map(({ nombre }) => nombre)).toEqual([
        'Campamento',
        'Taller',
        'Voluntariado',
      ])
      await pedir(
        'POST',
        '/personas',
        { nombre: 'Eva', email: 'eva@example.com' },
        await sesion('naira@example.com'),
      )
      const datos = await foto(900, 900)
      await payload.create({
        collection: 'fotos',
        data: {},
        file: { data: datos, mimetype: 'image/jpeg', name: 'x.jpg', size: datos.length },
      })
    })
  })

  test('también sirve una base migrada en la que no ha arrancado nada', async () => {
    payload = await prepararPayload()
    await recuperarCopia(payload, original)
    expect(await volcar()).toEqual(antes)
  })

  test('una base que solo se ha mirado por dentro no cuenta como usada', async () => {
    await baseNueva()
    const naira = await resolverEntrada(payload, { correo: 'naira@example.com', verificado: true })
    await preferencia('nav', naira!)
    await recuperarCopia(payload, original)
    expect(await volcar()).toEqual(antes)
  })

  test('una copia de antes de la cuenta de administración vale, y luego se crea', async () => {
    const copia = JSON.parse(original)
    copia.tablas.personas = copia.tablas.personas.filter(
      ({ email }: Persona) => email !== 'admin@example.com',
    )
    await baseNueva()
    await recuperarCopia(payload, JSON.stringify(copia))
    expect(await consulta('select email from personas order by email')).toEqual([
      { email: 'Ana.Prueba@example.com' },
      { email: 'naira@example.com' },
    ])
    await payload.config.onInit!(payload)
    const { cuerpo } = await pedirApi('GET', '/personas', {
      cookie: await sesion('admin@example.com'),
    })
    expect(cuerpo.totalDocs).toBe(3)
  })

  describe('no pisa nada escrito por una persona', () => {
    beforeAll(baseNueva)

    test.each<[string, () => Promise<unknown>, string]>([
      [
        'otra persona',
        () =>
          payload.create({
            collection: 'personas',
            data: { nombre: 'Eva', email: 'eva@example.com' },
          }),
        `delete from personas where email = 'eva@example.com'`,
      ],
      [
        'el nombre de la cuenta del Naira',
        () => consulta(`update personas set nombre = 'Junta' where email = 'naira@example.com'`),
        `update personas set nombre = 'Club Naira' where nombre = 'Junta'`,
      ],
      [
        'el nombre de la cuenta de administración',
        () => consulta(`update personas set nombre = 'Eva' where email = 'admin@example.com'`),
        `update personas set nombre = 'Administración' where nombre = 'Eva'`,
      ],
      [
        'una página publicada',
        () => consulta(`update paginas set _status = 'published' where slug = 'cookies'`),
        `update paginas set _status = 'draft'`,
      ],
      [
        'un borrador en una página',
        () =>
          payload.update({
            collection: 'paginas',
            where: { slug: { equals: 'cookies' } },
            draft: true,
            data: { texto: texto('Escrito hoy') },
          }),
        `delete from _paginas_v where version_texto is not null`,
      ],
      [
        'los horarios',
        () => payload.updateGlobal({ slug: 'horarios', data: { filas: [] } }),
        `delete from horarios; delete from _horarios_v`,
      ],
      [
        'una versión de los horarios, aunque ya no haya horarios',
        async () => {
          await payload.updateGlobal({ slug: 'horarios', data: { filas: [] } })
          await consulta('delete from horarios')
        },
        `delete from _horarios_v`,
      ],
      [
        'una noticia en la papelera',
        () => consulta(`insert into noticias (titulo, deleted_at) values ('Vieja', now())`),
        `delete from noticias`,
      ],
    ])('%s', async (_, escribir, deshacer) => {
      await escribir()
      const habia = await volcar()
      await expect(recuperarCopia(payload, original)).rejects.toThrow('ya hay contenido')
      expect(await volcar()).toEqual(habia)
      await consulta(deshacer)
    })
  })

  test('si alguien está guardando a la vez, espera y no lo pisa', async () => {
    await baseNueva()
    const cliente = await payload.db.pool.connect()
    let recuperacion: Promise<unknown>
    try {
      await cliente.query(`begin; insert into noticias (titulo) values ('A la vez')`)
      recuperacion = recuperarCopia(payload, original).catch((error) => error)
      await vi.waitFor(async () =>
        expect(await consulta('select 1 from pg_locks where not granted')).not.toEqual([]),
      )
      await cliente.query('commit')
    } finally {
      await cliente.query('rollback')
      cliente.release()
    }
    expect(String(await recuperacion)).toContain('ya hay contenido en «noticias»')
    expect(await consulta('select titulo from noticias')).toEqual([{ titulo: 'A la vez' }])
  })

  describe('con la base y el código de versiones distintas', () => {
    beforeEach(baseNueva)

    const casos: [string, string, string][] = [
      [
        'falta un campo',
        'alter table noticias drop column video',
        'alter table noticias add column video varchar',
      ],
      [
        'sobra un campo',
        'alter table noticias add column nuevo varchar',
        'alter table noticias drop column nuevo',
      ],
      [
        'falta una tabla',
        'create schema aparte; alter table portada set schema aparte',
        'alter table aparte.portada set schema public; drop schema aparte',
      ],
      ['sobra una tabla', 'create table nueva (id int)', 'drop table nueva'],
    ]

    test.each(casos)('si %s, no recupera y dice qué hacer', async (_, alterar, deshacer) => {
      await consulta(alterar)
      try {
        const habia = await volcar()
        const error = await recuperarCopia(payload, original).catch((e) => e)
        expect(error).toBeInstanceOf(CopiaRechazada)
        expect(error.message).toContain('pnpm migrate')
        expect(await volcar()).toEqual(habia)
      } finally {
        await consulta(deshacer)
      }
    })

    test.each(casos)('si %s, no hace una copia que no serviría', async (_, alterar, deshacer) => {
      await consulta(alterar)
      try {
        await expect(crearCopia(payload)).rejects.toMatchObject({ code: 'BASE_DESFASADA' })
      } finally {
        await consulta(deshacer)
      }
    })

    test('al ponerla al día, se recupera', async () => {
      await recuperarCopia(payload, original)
      expect(await volcar()).toEqual(antes)
    })
  })

  describe('una copia que no vale no toca nada', () => {
    const cambiar = (cambio: (copia: ReturnType<typeof JSON.parse>) => void) => () => {
      const copia = JSON.parse(original)
      cambio(copia)
      return JSON.stringify(copia)
    }
    beforeAll(baseNueva)

    test.each<[string, () => string, RegExp]>([
      ['vacía', () => '', /dañado/],
      ['cortada', () => original.slice(0, -1), /dañado/],
      ['que no es una copia', () => 'null', /versión/],
      ['de otra versión', cambiar((c) => (c.version = 2)), /versión/],
      ['sin tablas', cambiar((c) => delete c.tablas), /tablas/],
      ['a la que le falta una tabla', cambiar((c) => delete c.tablas.portada), /tablas/],
      ['con solicitudes', cambiar((c) => (c.tablas.solicitudes = [])), /tablas/],
      ['con una tabla que no es una lista', cambiar((c) => (c.tablas.noticias = {})), /noticias/],
      ['con una fila rara', cambiar((c) => c.tablas.noticias.push(null)), /noticias/],
      ['con un campo de menos', cambiar((c) => delete c.tablas.noticias[1].slug), /noticias/],
      ['con un campo de más', cambiar((c) => (c.tablas.noticias[1].otro = 1)), /noticias/],
    ])('%s', async (_, copia, mensaje) => {
      const conexion = vi.spyOn(payload.db.pool, 'connect')
      await expect(recuperarCopia(payload, copia())).rejects.toThrow(mensaje)
      expect(conexion).not.toHaveBeenCalled()
    })

    test.each<[string, (c: ReturnType<typeof JSON.parse>) => void]>([
      ['le falta una tabla', (c) => delete c.tablas.portada],
      [
        'le falta un campo',
        (c) => c.tablas.noticias.forEach((n: object) => delete (n as never)['video']),
      ],
    ])('si %s, dice de qué migración es, para saber a qué código volver', async (_, cambio) => {
      const ultima = migrations.at(-1)!.name
      expect(JSON.parse(original).migracion).toBe(ultima)
      const error = await recuperarCopia(payload, cambiar(cambio)()).catch((e) => e)
      expect(error.message).toContain(`«${ultima}»`)

      for (const migracion of [undefined, 7, 'una\u001b[2Jrara']) {
        const sinNombre = cambiar((c) => Object.assign(c, { migracion }) && cambio(c))
        const otro = await recuperarCopia(payload, sinNombre()).catch((e) => e)
        expect(otro).toBeInstanceOf(CopiaRechazada)
        expect(otro.message).not.toMatch(/undefined|rara|migración/)
      }
    })

    test.each([
      ['una foto que no está', cambiar((c) => c.tablas.fotos.pop())],
      ['un valor imposible', cambiar((c) => (c.tablas.datos_club[0].updated_at = 'ayer'))],
    ])('con %s, se deshace entera', async (_, copia) => {
      const habia = await volcar()
      await expect(recuperarCopia(payload, copia())).rejects.toThrow()
      expect(await volcar()).toEqual(habia)
    })
  })
})

describe('scripts/recuperar.ts', () => {
  let carpeta: string
  const lanzar = (...argumentos: string[]) =>
    new Promise<{ codigo: number; salida: string }>((listo) => {
      execFile(
        'pnpm',
        ['recuperar', ...argumentos],
        { env: { ...process.env, DATABASE_URL: BASE_DE_PRUEBAS }, timeout: 60_000 },
        (error, fuera, errores) =>
          listo({ codigo: error ? Number(error.code) : 0, salida: fuera + errores }),
      )
    })
  const archivo = async (contenido: string) => {
    const ruta = path.join(carpeta, 'copia.json')
    await writeFile(ruta, contenido)
    return ruta
  }

  beforeAll(async () => {
    carpeta = await mkdtemp(path.join(tmpdir(), 'naira-copia-'))
    payload = await prepararPayload()
  })
  afterAll(() => rm(carpeta, { recursive: true }))

  test('sin confirmar, dice dónde escribiría y no escribe', async () => {
    const vacia = await volcar()
    for (const extra of [[], ['--confirmar', 'otra-base']]) {
      const { codigo, salida } = await lanzar(await archivo(original), ...extra)
      expect(codigo).toBe(1)
      expect(salida).toContain('127.0.0.1:54329/naira_test')
      expect(salida).not.toContain('naira:naira')
      expect(await volcar()).toEqual(vacia)
    }
  }, 60_000)

  test('si falla, no enseña datos de la copia', async () => {
    const copia = JSON.parse(original)
    copia.tablas.personas.push(copia.tablas.personas[1])
    const ruta = await archivo(JSON.stringify(copia))
    const r = await lanzar(ruta, '--confirmar', '127.0.0.1:54329/naira_test')
    expect(r.codigo).toBe(1)
    expect(r.salida).toContain('No se ha cambiado nada')
    expect(r.salida).not.toMatch(/example\.com|Ana/)
  }, 60_000)

  test('confirmada, recupera la copia', async () => {
    const ruta = await archivo(original)
    const r = await lanzar(ruta, '--confirmar', '127.0.0.1:54329/naira_test')
    expect(r.salida).toContain('Copia recuperada')
    expect(r.codigo).toBe(0)
    expect(await volcar()).toEqual(antes)
  }, 60_000)
})

describe('guardar', () => {
  const semana = (n: number) => new Date(DOMINGO.getTime() + n * 7 * 86_400_000)
  const nombreDe = (fecha: Date) => `copias/naira-${fecha.toISOString().slice(0, 10)}.json`

  test('al guardar la novena, queda la más reciente y siete más', async () => {
    for (let n = 0; n < 9; n++) await guardarCopia(`copia ${n}`, semana(n))
    expect([...almacen.keys()].sort()).toEqual(
      Array.from({ length: 8 }, (_, n) => nombreDe(semana(n + 1))),
    )
    expect(almacen.get(nombreDe(semana(8)))).toBe('copia 8')
  })

  test('repetirla el mismo domingo no echa a ninguna otra', async () => {
    for (let n = 0; n < 8; n++) await guardarCopia(`copia ${n}`, semana(n))
    await guardarCopia('repetida', semana(7))
    expect(almacen.size).toBe(8)
    expect(almacen.get(nombreDe(semana(7)))).toBe('repetida')
    expect(almacen.has(nombreDe(semana(0)))).toBe(true)
  })

  test('no borra archivos que no ha creado', async () => {
    const ajenos = [
      'copias/naira-antes-del-cambio.json',
      'copias/naira-2020-01-01.json.bak',
      'a.txt',
    ]
    for (const nombre of ajenos) almacen.set(nombre, 'ajeno')
    for (let n = 0; n < 9; n++) await guardarCopia(`copia ${n}`, semana(n))
    expect(almacen.size).toBe(8 + ajenos.length)
    expect([...almacen.keys()]).toEqual(expect.arrayContaining(ajenos))
  })

  test('si no se guarda la nueva, no borra ninguna', async () => {
    for (let n = 0; n < 8; n++) await guardarCopia(`copia ${n}`, semana(n))
    vi.mocked(put).mockRejectedValue(new Error('sin red'))
    await expect(guardarCopia('nueva', semana(8))).rejects.toThrow('sin red')
    expect(almacen.size).toBe(8)
    expect(del).not.toHaveBeenCalled()
  })

  test('si el almacén no responde, se rinde al minuto y no borra ninguna', async () => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] })
    vi.mocked(put).mockReturnValue(new Promise(() => {}))
    const resultado = guardarCopia('nueva', semana(0)).catch((error) => error)
    await vi.advanceTimersByTimeAsync(60_000)
    expect(await resultado).toMatchObject({ code: 'COPIAS_SIN_RESPUESTA' })
    expect(del).not.toHaveBeenCalled()
    vi.mocked(put).mockResolvedValue({} as never)
    await guardarCopia('nueva', semana(0))
    expect(vi.getTimerCount()).toBe(0)
  })

  test.each([
    ['falta la clave', '', 'token-de-fotos'],
    ['la clave es la del almacén de fotos', 'token-de-fotos', 'token-de-fotos'],
  ])('si %s, falla y no guarda en otro sitio', async (_, copias, fotos) => {
    vi.stubEnv('COPIAS_BLOB_TOKEN', copias)
    vi.stubEnv('BLOB_READ_WRITE_TOKEN', fotos)
    await expect(guardarCopia('{}', DOMINGO)).rejects.toThrow('COPIAS_BLOB_TOKEN')
    expect(put).not.toHaveBeenCalled()
  })
})

describe('/cron/diario', () => {
  const pedir = (autorizacion: string | null = `Bearer ${process.env.CRON_SECRET}`) =>
    GET(
      new Request('http://localhost:3000/cron/diario', {
        headers: autorizacion === null ? {} : { Authorization: autorizacion },
      }),
    )
  const ponerHora = (fecha: Date) => vi.useFakeTimers({ toFake: ['Date'], now: fecha })
  const solicitudes = async () =>
    Number((await consulta('select count(*) from solicitudes'))[0].count)

  const enviar = vi.fn()

  beforeAll(async () => {
    await baseNueva()
    await llenar()
  })

  beforeEach(async () => {
    await consulta('delete from solicitudes')
    await alta()
    await consulta(`update solicitudes set created_at = '2026-01-01'`)
    ponerHora(DOMINGO)
    vi.stubEnv('GMAIL_APP_PASSWORD', 'clave-inventada')
    enviar.mockReset()
    vi.mocked(nodemailerAdapter).mockResolvedValue(() => ({
      name: 'de-mentira',
      defaultFromAddress: 'naira@example.com',
      defaultFromName: 'Web',
      sendEmail: enviar,
    }))
  })

  const fallaLaCopia = () => vi.stubEnv('COPIAS_BLOB_TOKEN', '')
  const fallaLaLimpieza = () =>
    vi
      .spyOn(payload.db, 'deleteOne')
      .mockRejectedValue(new Error(`Failed query: delete params: ${NOMBRE}`))

  test('sin Authorization: Bearer CRON_SECRET → 401', async () => {
    const buena = process.env.CRON_SECRET
    for (const mala of [null, '', 'Bearer ', 'Bearer otra', buena!, `Bearer ${buena}x`]) {
      const respuesta = await pedir(mala)
      expect(respuesta.status).toBe(401)
      expect(respuesta.headers.get('cache-control')).toBe('no-store')
    }
    vi.stubEnv('CRON_SECRET', '')
    for (const mala of [null, '', 'Bearer ', 'Bearer', 'Bearer undefined'])
      expect((await pedir(mala)).status).toBe(401)
    vi.stubEnv('CRON_SECRET', undefined)
    expect((await pedir('Bearer undefined')).status).toBe(401)
    expect(await solicitudes()).toBe(1)
    expect(put).not.toHaveBeenCalled()
  })

  test('si falla la copia, la limpieza se hace igual y responde 500', async () => {
    fallaLaCopia()
    const respuesta = await pedir()
    expect(respuesta.status).toBe(500)
    expect(await respuesta.json()).toEqual({ limpieza: 'hecha', copia: 'fallida' })
    expect(await solicitudes()).toBe(0)
    expect(escrito).toContain('FALTA_COPIAS_BLOB_TOKEN')
  })

  test('si falla la limpieza, la copia se hace igual y responde 500', async () => {
    fallaLaLimpieza()
    const respuesta = await pedir()
    const cuerpo = await respuesta.text()
    expect(respuesta.status).toBe(500)
    expect(JSON.parse(cuerpo)).toEqual({ limpieza: 'fallida', copia: 'hecha' })
    expect([...almacen.keys()]).toEqual(['copias/naira-2027-01-03.json'])
    for (const dato of [NOMBRE, 'example.com', 'Torrijas']) {
      expect(cuerpo).not.toContain(dato)
      expect(escrito).not.toContain(dato)
    }
  })

  test('el domingo limpia y guarda una copia que se puede recuperar', async () => {
    const respuesta = await pedir()
    expect(respuesta.status).toBe(200)
    expect(respuesta.headers.get('cache-control')).toBe('no-store')
    expect(await respuesta.json()).toEqual({ limpieza: 'hecha', copia: 'hecha' })
    expect(await solicitudes()).toBe(0)
    const [[nombre, copia]] = almacen
    expect(nombre).toBe('copias/naira-2027-01-03.json')
    expect(JSON.parse(copia).tablas).toEqual(JSON.parse(await crearCopia(payload)).tablas)
    expect((await pedir()).status).toBe(200)
    expect(almacen.size).toBe(1)
    expect(enviar).not.toHaveBeenCalled()
  })

  const hayCopiaDel = (dia: string) => almacen.set(`copias/naira-${dia}.json`, 'anterior')
  const copiaDe = async () => (await (await pedir()).json()).copia

  test('el resto de días solo limpia, si la del domingo se hizo', async () => {
    hayCopiaDel('2027-01-03')
    for (let dia = 4; dia <= 9; dia++) {
      ponerHora(new Date(`2027-01-0${dia}T04:20:00.000Z`))
      const respuesta = await pedir()
      expect(respuesta.status).toBe(200)
      expect(await respuesta.json()).toEqual({ limpieza: 'hecha', copia: 'no toca' })
    }
    expect(put).not.toHaveBeenCalled()
    expect(enviar).not.toHaveBeenCalled()
  })

  test('si la del domingo falló o no se hizo, se hace el primer día que se pueda', async () => {
    hayCopiaDel('2026-12-27')
    ponerHora(LUNES)
    vi.mocked(put).mockRejectedValueOnce(new Error('sin almacén'))
    expect(await copiaDe()).toBe('fallida')
    ponerHora(new Date('2027-01-05T04:20:00.000Z'))
    expect(await copiaDe()).toBe('hecha')
    expect(await copiaDe()).toBe('no toca')
    ponerHora(new Date('2027-01-06T04:20:00.000Z'))
    expect(await copiaDe()).toBe('no toca')
    expect([...almacen.keys()]).toEqual([
      'copias/naira-2026-12-27.json',
      'copias/naira-2027-01-05.json',
    ])
  })

  test('otro archivo del almacén no cuenta como copia', async () => {
    almacen.set('copias/naira-2027-01-03-a-medias.json', 'x')
    ponerHora(LUNES)
    expect(await copiaDe()).toBe('hecha')
  })

  test.each([
    ['falla', () => Promise.reject(new Error(`params: ${NOMBRE}`))],
    ['no contesta', () => new Promise<never>(() => {})],
  ])('si el almacén %s al mirar la última, se hace otra por si acaso', async (_, responder) => {
    hayCopiaDel('2027-01-03')
    vi.useFakeTimers({ toFake: ['Date', 'setTimeout', 'clearTimeout'], now: LUNES })
    vi.mocked(list).mockImplementationOnce(responder)
    let copia: string | undefined
    void copiaDe().then((c) => (copia = c))
    await vi.waitFor(async () => {
      await vi.advanceTimersByTimeAsync(5_000)
      expect(copia).toBe('hecha')
    })
    expect(Date.now() - LUNES.getTime()).toBeLessThan(60_000)
    expect(escrito).not.toContain(NOMBRE)
  })

  describe('el aviso de que algo ha fallado', () => {
    const COPIA = 'Ha fallado la copia de seguridad.'
    const LIMPIEZA = 'Ha fallado el borrado de solicitudes antiguas.'
    const LAS_DOS = 'Han fallado el borrado de solicitudes antiguas y la copia de seguridad.'

    test.each<[string, () => unknown, string]>([
      ['la copia', fallaLaCopia, COPIA],
      ['la limpieza', fallaLaLimpieza, LIMPIEZA],
      ['las dos', () => [fallaLaCopia(), fallaLaLimpieza()], LAS_DOS],
    ])('si falla %s, sale un solo correo que lo dice, sin datos', async (_, fallar, que) => {
      fallar()
      expect((await pedir()).status).toBe(500)
      expect(enviar).toHaveBeenCalledTimes(1)
      const [{ to, subject, text, ...resto }] = enviar.mock.calls[0]
      expect(to).toBe('admin@example.com')
      expect(subject).toBe('Ha fallado la tarea diaria de la web del Naira')
      expect(text).toContain(que)
      expect(text).toContain('domingo, 3 de enero de 2027')
      expect(text).toContain('registros de Vercel')
      expect(subject + text).not.toMatch(/@|Failed query|BLOB|Error|nventada/)
      expect(resto).toEqual({})
    })

    test.each([undefined, '', '  '])(
      'sin PANEL_ADMIN_EMAIL (%j) va a la cuenta del Naira',
      async (valor) => {
        vi.stubEnv('PANEL_ADMIN_EMAIL', valor)
        fallaLaCopia()
        await pedir()
        expect(enviar.mock.calls.map(([{ to }]) => to)).toEqual(['naira@example.com'])
      },
    )

    test.each([
      [DOMINGO, 'fallida', LAS_DOS],
      [LUNES, 'no toca', LIMPIEZA],
    ])('sale aunque Payload no arranque (%s)', async (dia, copia, que) => {
      hayCopiaDel('2027-01-03')
      ponerHora(dia)
      vi.mocked(getPayload).mockRejectedValueOnce(new Error(`params: ${NOMBRE}`))
      const respuesta = await pedir()
      expect(respuesta.status).toBe(500)
      expect(await respuesta.json()).toEqual({ limpieza: 'fallida', copia })
      expect(enviar).toHaveBeenCalledTimes(1)
      expect(enviar.mock.calls[0][0].text).toContain(que)
      expect(escrito).toContain('ha fallado la limpieza')
      expect(escrito).not.toContain(NOMBRE)
    })

    test('si la base o el correo no contestan, responde antes del límite de Vercel', async () => {
      vi.useFakeTimers({ toFake: ['Date', 'setTimeout', 'clearTimeout'], now: DOMINGO })
      vi.mocked(getPayload).mockReturnValueOnce(new Promise(() => {}))
      enviar.mockReturnValue(new Promise(() => {}))
      let respuesta: Response | undefined
      void pedir().then((r) => (respuesta = r))
      await vi.advanceTimersByTimeAsync(40_000)
      expect(enviar).toHaveBeenCalledTimes(1)
      expect(respuesta?.status).toBe(500)
      expect(await respuesta!.json()).toEqual({ limpieza: 'fallida', copia: 'fallida' })
      expect(vi.getTimerCount()).toBe(0)
    })

    test('si cada parte se queda colgada, tampoco se llega al límite', async () => {
      vi.useFakeTimers({ toFake: ['Date', 'setTimeout', 'clearTimeout'], now: DOMINGO })
      vi.spyOn(payload, 'delete').mockReturnValue(new Promise(() => {}) as never)
      vi.spyOn(payload.db.drizzle, 'transaction').mockReturnValue(new Promise(() => {}) as never)
      enviar.mockReturnValue(new Promise(() => {}))
      let respuesta: Response | undefined
      void pedir().then((r) => (respuesta = r))
      await vi.advanceTimersByTimeAsync((maxDuration - 20) * 1000)
      expect(respuesta?.status).toBe(500)
      expect(enviar.mock.calls[0][0].text).toContain(LAS_DOS)
    })

    test('si el correo no sale, queda registrado sin datos y sigue siendo un 500', async () => {
      fallaLaCopia()
      enviar.mockRejectedValue(
        Object.assign(new Error('Rechazado admin@example.com'), { code: 'EAUTH' }),
      )
      const respuesta = await pedir()
      expect(respuesta.status).toBe(500)
      expect(await respuesta.json()).toEqual({ limpieza: 'hecha', copia: 'fallida' })
      expect(escrito).toContain('EAUTH')
      expect(escrito).not.toContain('@example.com')
    })

    test('sin contraseña de Gmail también se responde 500, y queda dicho', async () => {
      vi.stubEnv('GMAIL_APP_PASSWORD', '')
      fallaLaCopia()
      expect((await pedir()).status).toBe(500)
      expect(escrito).toContain('Falta GMAIL_APP_PASSWORD')
    })
  })

  test.each([
    ['2027-07-03T22:59:00.000Z', 'no toca'],
    ['2027-07-03T23:01:00.000Z', 'hecha'],
    ['2027-07-04T22:59:00.000Z', 'hecha'],
    ['2027-07-04T23:01:00.000Z', 'no toca'],
  ])('el domingo es el de Canarias: %s → %s', async (hora, copia) => {
    hayCopiaDel('2027-06-29')
    ponerHora(new Date(hora))
    expect(await copiaDe()).toBe(copia)
  })
})
