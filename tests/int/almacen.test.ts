import { createServer, type Server } from 'node:http'
import type { AddressInfo } from 'node:net'
import { existsSync } from 'node:fs'
import type { Payload } from 'payload'
import sharp from 'sharp'
import { afterAll, beforeAll, beforeEach, expect, test, vi } from 'vitest'

import { resolverEntrada } from '@/acceso/entrar'
import { crearCookieSesion } from '@/acceso/sesion'
import { urlFoto } from '@/fotos/urlFoto'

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
    if (falla) {
      respuesta.statusCode = 403
      return respuesta.end(JSON.stringify({ error: { code: 'forbidden', message: 'no' } }))
    }
    if (pathname === '/delete') {
      for (const url of JSON.parse(datos.toString()).urls) guardados.delete(url)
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

test('un documento se guarda como PDF, y al cambiarlo o borrarlo no queda el anterior', async () => {
  const archivo = { datos: pdf(), nombre: 'a.html', tipo: 'text/html' }
  const creado = await pedirApi('POST', '/documentos', {
    cookie: ana,
    datos: { titulo: 'Autorización' },
    archivo,
  })
  const { id, url } = creado.cuerpo.doc
  expect([...guardados].map(([u, { tipo }]) => [u, tipo])).toEqual([[url, 'application/pdf']])
  const cambiado = await pedirApi('PATCH', `/documentos/${id}`, { cookie: ana, archivo })
  expect(cambiado.cuerpo.doc.url).not.toBe(url)
  expect([...guardados.keys()]).toEqual([cambiado.cuerpo.doc.url])
  expect((await pedirApi('DELETE', `/documentos/${id}`, { cookie: ana })).estado).toBe(200)
  expect(guardados.size).toBe(0)
})
