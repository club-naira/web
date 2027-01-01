import { createServer, type Server } from 'node:http'
import type { AddressInfo } from 'node:net'
import { existsSync } from 'node:fs'
import { rm } from 'node:fs/promises'
import { setTimeout as pausa } from 'node:timers/promises'
import type { Payload } from 'payload'
import sharp from 'sharp'
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, test, vi } from 'vitest'

import { resolverEntrada } from '@/acceso/entrar'
import { crearCookieSesion } from '@/acceso/sesion'
import { asegurarPaginas } from '@/colecciones/Paginas'
import { urlFoto } from '@/fotos/urlFoto'
import { leerCopia } from '@/traspaso/copia'
import { planear, traspasar } from '@/traspaso/traspasar'

import { copiaInventada } from '../fixtures/copiaInventada'
import { foto, fotoConGps, pdf } from '../fixtures/imagenes'
import { pedirApi, prepararPayload } from './preparar'

// Un almacén de mentira con el protocolo de @vercel/blob: no sale a la red.
vi.hoisted(() => {
  process.env.BLOB_READ_WRITE_TOKEN = 'vercel_blob_rw_prueba_inventado'
  process.env.VERCEL_BLOB_API_URL = 'http://127.0.0.1:1'
  process.env.VERCEL_BLOB_RETRIES = '0'
})

const BASE = 'https://prueba.public.blob.vercel-storage.com/'
const guardados = new Map<string, { datos: Buffer; tipo?: string }>()
let falla = false
let fallaAlGuardar = 0
let fallaAlBorrar = false
let alGuardar: ((turno: number) => Promise<unknown>) | undefined
let recibidos = 0
let servidor: Server
let payload: Payload
let ana: string

beforeAll(async () => {
  servidor = createServer(async (peticion, respuesta) => {
    const trozos: Buffer[] = []
    for await (const trozo of peticion) trozos.push(trozo)
    const datos = Buffer.concat(trozos)
    const { pathname, searchParams } = new URL(peticion.url!, 'http://x')
    respuesta.setHeader('content-type', 'application/json')
    const guardando = pathname !== '/delete'
    const turno = guardando ? ++recibidos : 0
    if (guardando) await alGuardar?.(turno)
    if (guardando && fallaAlGuardar && turno !== fallaAlGuardar) await pausa(300)
    if (falla || (guardando ? turno === fallaAlGuardar : fallaAlBorrar)) {
      respuesta.statusCode = 403
      return respuesta.end(JSON.stringify({ error: { code: 'forbidden', message: 'no' } }))
    }
    if (!guardando) {
      for (const url of JSON.parse(datos.toString()).urls) guardados.delete(new URL(url, BASE).href)
      return respuesta.end('null')
    }
    const url = BASE + searchParams.get('pathname')
    guardados.set(url, { datos, tipo: peticion.headers['x-content-type'] as string })
    respuesta.end(JSON.stringify({ url, pathname: searchParams.get('pathname') }))
  })
  await new Promise<void>((listo) => servidor.listen(0, '127.0.0.1', listo))
  process.env.VERCEL_BLOB_API_URL = `http://127.0.0.1:${(servidor.address() as AddressInfo).port}`

  payload = await prepararPayload()
  payload.logger.level = 'silent'
  await payload.create({
    collection: 'personas',
    data: { nombre: 'Ana', email: 'ana@example.com' },
  })
  const persona = await resolverEntrada(payload, { correo: 'ana@example.com', verificado: true })
  ana = await crearCookieSesion(payload, persona!)
})

afterAll(() => servidor.close())

beforeEach(() => {
  falla = false
  fallaAlGuardar = 0
  fallaAlBorrar = false
  alGuardar = undefined
  recibidos = 0
  guardados.clear()
})

const subir = async (datos: Buffer) => {
  const archivo = { datos, nombre: 'Lucía.jpg' }
  const r = await pedirApi('POST', '/fotos', { cookie: ana, datos: { prefix: 'Lucía' }, archivo })
  expect(r.estado, JSON.stringify(r.cuerpo)).toBe(201)
  return r.cuerpo.doc
}

test('al almacén solo llegan los dos ficheros convertidos, y se borran con la ficha', async () => {
  const doc = await subir(await fotoConGps())
  expect([...guardados.keys()].sort()).toEqual(
    [urlFoto(doc, 'grande'), urlFoto(doc, 'pequena')].sort(),
  )
  for (const [url, { datos, tipo }] of guardados) {
    expect(url).toMatch(/\.com\/[0-9a-f-]{36}(-800x600)?\.webp$/)
    expect(tipo).toBe('image/webp')
    const { format, exif, xmp } = await sharp(datos).metadata()
    expect([format, exif, xmp]).toEqual(['webp', undefined, undefined])
    expect(datos.includes('MARCA-OCULTA')).toBe(false)
  }
  expect(existsSync(`${process.env.CARPETA_ARCHIVOS}/media/${doc.filename}`)).toBe(false)

  const r = await pedirApi('DELETE', `/fotos/${doc.id}?select[alt]=true`, { cookie: ana })
  expect(r.estado).toBe(200)
  expect(guardados.size).toBe(0)
})

test('si el almacén no la borra, la ficha se queda y se puede volver a intentar', async () => {
  const docs = [await subir(await foto(1000, 1000)), await subir(await foto(1000, 1000))]
  const varias = `/fotos?where[id][in]=${docs.map(({ id }) => id)}`
  falla = true
  const una = await pedirApi('DELETE', `/fotos/${docs[0].id}`, { cookie: ana })
  expect(una.estado).toBe(503)
  expect(una.cuerpo.errors[0].message).toContain('No se ha podido borrar')
  expect((await pedirApi('DELETE', varias, { cookie: ana })).estado).toBe(400)
  expect((await payload.count({ collection: 'fotos' })).totalDocs).toBe(2)
  expect(guardados.size).toBe(4)

  falla = false
  expect((await pedirApi('DELETE', varias, { cookie: ana })).estado).toBe(200)
  expect((await payload.count({ collection: 'fotos' })).totalDocs).toBe(0)
  expect(guardados.size).toBe(0)
})

test('un documento se guarda como PDF, y se borra con la ficha', async () => {
  const archivo = { datos: pdf(), nombre: 'a.html', tipo: 'text/html' }
  const creado = await pedirApi('POST', '/documentos', {
    cookie: ana,
    datos: { titulo: 'Autorización' },
    archivo,
  })
  const { id, url } = creado.cuerpo.doc
  expect([...guardados].map(([u, { tipo }]) => [u, tipo])).toEqual([[url, 'application/pdf']])
  const cambiado = await pedirApi('PATCH', `/documentos/${id}`, { cookie: ana, archivo })
  expect(cambiado.estado).toBe(400)
  expect([...guardados.keys()]).toEqual([url])
  expect((await pedirApi('DELETE', `/documentos/${id}`, { cookie: ana })).estado).toBe(200)
  expect(guardados.size).toBe(0)
})

const SIN_LIMPIAR = 'Puede haber ficheros sin ficha en el almacén'
const intentarSubir = async () =>
  pedirApi('POST', '/fotos', { cookie: ana, archivo: { datos: await foto(1000, 1000) } })
const cuantasFotos = async () => (await payload.count({ collection: 'fotos' })).totalDocs

test.each([1, 2])('si falla el envío %i de los dos, no queda ninguno', async (n) => {
  const antes = await cuantasFotos()
  fallaAlGuardar = n
  expect((await intentarSubir()).estado).toBe(500)
  await pausa(500)
  expect([...guardados.keys()]).toEqual([])
  expect(await cuantasFotos()).toBe(antes)
})

test('si falla la base después de guardar los ficheros, tampoco quedan', async () => {
  const antes = await cuantasFotos()
  const guardar = vi.spyOn(payload.db, 'commitTransaction').mockRejectedValueOnce(new Error('no'))
  const r = await intentarSubir()
  guardar.mockRestore()
  expect(r.estado).toBe(500)
  expect([...guardados.keys()]).toEqual([])
  expect(await cuantasFotos()).toBe(antes)
})

describe('si la base guarda la ficha pero su respuesta se pierde', () => {
  const subirSinRespuesta = async () => {
    const guardar = payload.db.commitTransaction
    const espia = vi.spyOn(payload.db, 'commitTransaction').mockImplementationOnce(async (id) => {
      await guardar.call(payload.db, id)
      throw new Error('no')
    })
    const r = await intentarSubir()
    espia.mockRestore()
    expect(r.estado).toBe(500)
    return (await payload.find({ collection: 'fotos', sort: '-id', limit: 1 })).docs[0]
  }

  test('la ficha conserva sus ficheros', async () => {
    const antes = await cuantasFotos()
    const doc = await subirSinRespuesta()
    expect(await cuantasFotos()).toBe(antes + 1)
    expect([...guardados.keys()].sort()).toEqual(
      [urlFoto(doc, 'grande'), urlFoto(doc, 'pequena')].sort(),
    )
  })

  test('y no se puede comprobar, no se borra nada y queda anotado', async () => {
    const contar = vi.spyOn(payload.db, 'count').mockRejectedValueOnce(new Error('no'))
    const anotar = vi.spyOn(payload.logger, 'error')
    await subirSinRespuesta()
    const mensajes = anotar.mock.calls.map(([apunte]) => (apunte as { msg?: string }).msg)
    anotar.mockRestore()
    contar.mockRestore()
    expect(guardados.size).toBe(2)
    expect(mensajes).toContain(SIN_LIMPIAR)
  })
})

test('si tampoco se puede limpiar, queda anotado sin datos personales', async () => {
  fallaAlGuardar = 2
  fallaAlBorrar = true
  const anotar = vi.spyOn(payload.logger, 'error')
  const r = await pedirApi('POST', '/fotos', {
    cookie: ana,
    datos: { alt: 'Lucía' },
    archivo: { datos: await foto(1000, 1000), nombre: 'Lucía.jpg' },
  })
  const apuntes = anotar.mock.calls.map(([apunte]) => apunte as unknown as Record<string, unknown>)
  anotar.mockRestore()
  expect(r.estado).toBe(500)
  const apunte = apuntes.find(({ msg }) => msg === SIN_LIMPIAR)
  expect(apunte?.ficheros).toMatch(/^[0-9a-f-]{36}\.webp [0-9a-f-]{36}-800x800\.webp$/)
  expect(JSON.stringify(apunte)).not.toMatch(/luc/i)
})

describe('el traspaso de la web antigua', () => {
  let carpeta: string
  let plan: Awaited<ReturnType<typeof planear>>
  const lanzar = () => traspasar(payload, plan, { contar: () => {} })

  beforeAll(async () => {
    fallaAlBorrar = false
    await payload.delete({ collection: 'fotos', where: { id: { exists: true } } })
    await asegurarPaginas(payload)
    carpeta = await copiaInventada()
    plan = await planear(await leerCopia(carpeta))
  })
  afterAll(() => rm(carpeta, { recursive: true }))

  test.each([1, 2, 4])('si falla el envío %i, para sin dejar ficheros sueltos', async (n) => {
    fallaAlGuardar = n
    const antes = await cuantasFotos()
    await expect(lanzar()).rejects.toThrow()
    await pausa(500)
    expect(guardados.size).toBe(((await cuantasFotos()) - antes) * 2)
  })

  test('si no se puede apuntar, borra lo que acaba de enviar', async () => {
    const antes = await cuantasFotos()
    const crear = payload.create.bind(payload)
    const espia = vi
      .spyOn(payload, 'create')
      .mockImplementation(((opciones: Parameters<typeof crear>[0]) =>
        opciones.collection === 'traspaso'
          ? Promise.reject(new Error('se ha cortado'))
          : crear(opciones)) as never)
    await expect(lanzar()).rejects.toThrow('se ha cortado')
    espia.mockRestore()
    expect(recibidos).toBe(2)
    expect(guardados.size).toBe(0)
    expect(await cuantasFotos()).toBe(antes)
  })

  describe('si se corta la conexión de la foto', () => {
    let cortadas: number
    let antes: number
    const cortar = async () => {
      const { rows } = await payload.db.pool.query(
        `select pg_terminate_backend(pid) from pg_stat_activity
         where datname = current_database() and state = 'idle in transaction'
         and pid not in (select pid from pg_locks where locktype = 'advisory')`,
      )
      cortadas = rows.length
    }
    beforeEach(async () => {
      vi.spyOn(console, 'error').mockImplementation(() => {})
      antes = await cuantasFotos()
    })
    afterEach(async () => {
      const escrito = vi.mocked(console.error).mock.calls.join()
      vi.restoreAllMocks()
      expect(cortadas).toBe(1)
      expect(recibidos).toBe(2)
      expect(guardados.size).toBe(0)
      expect(await cuantasFotos()).toBe(antes)
      expect(escrito).toContain('Se ha cortado una conexión con la base de datos')
    })

    test.each([1, 2])('en el envío %i, limpia y para', async (n) => {
      alGuardar = async (turno) => turno === n && cortar()
      await expect(lanzar()).rejects.toThrow()
    })

    test('al apuntarla, limpia y para', async () => {
      const crear = payload.create.bind(payload)
      vi.spyOn(payload, 'create').mockImplementation((async (
        opciones: Parameters<typeof crear>[0],
      ) => {
        if (opciones.collection === 'traspaso') await cortar()
        return crear(opciones)
      }) as never)
      await expect(lanzar()).rejects.toThrow()
    })
  })

  test('al repetirlo termina, y nunca envía más de lo que dijo', async () => {
    const quedan = 6 - (await cuantasFotos())
    await lanzar()
    expect(await cuantasFotos()).toBe(6)
    expect(guardados.size).toBe(quedan * 2)
    expect(recibidos).toBe(quedan * 2)
  })
})
