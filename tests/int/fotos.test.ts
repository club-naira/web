import config from '@payload-config'
import { revalidatePath } from 'next/cache.js'
import { readdir, readFile } from 'node:fs/promises'
import path from 'node:path'
import { crc32 } from 'node:zlib'
import { handleEndpoints, type Payload } from 'payload'
import sharp from 'sharp'
import { beforeAll, beforeEach, describe, expect, test, vi } from 'vitest'

import { resolverEntrada } from '@/acceso/entrar'
import { crearCookieSesion } from '@/acceso/sesion'
import { asegurarPaginas } from '@/colecciones/Paginas'
import { espacioUsado, textoEspacio } from '@/fotos/EspacioUsado'
import { intercalar } from '@/fotos/intercalar'
import { SUBIDA } from '@/fotos/limites'
import { urlFoto } from '@/fotos/urlFoto'
import type { Documento, Foto } from '@/payload-types'

import { color, foto, fotoConGps, fotoGirada, pdf } from '../fixtures/imagenes'
import { pedirApi, prepararPayload } from './preparar'

vi.mock('next/cache.js', () => ({ revalidatePath: vi.fn() }))

const AL_AZAR = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}/

let payload: Payload
let ana: string

const carpeta = (nombre: 'media' | 'documentos') => path.join(process.env.CARPETA_ARCHIVOS!, nombre)
const enDisco = (nombre: 'media' | 'documentos') => readdir(carpeta(nombre)).catch(() => [])
const leer = (nombre: string) => readFile(path.join(carpeta('media'), nombre))

async function subir(datos: Buffer, extra: { nombre?: string; tipo?: string } = {}): Promise<Foto> {
  const r = await pedirApi('POST', '/fotos', { cookie: ana, archivo: { datos, ...extra } })
  expect(r.estado, JSON.stringify(r.cuerpo)).toBe(201)
  return r.cuerpo.doc
}

async function subirPdf(titulo = 'Autorización', nombre = 'x.pdf', tipo = 'application/pdf') {
  const r = await pedirApi('POST', '/documentos', {
    cookie: ana,
    datos: { titulo },
    archivo: { datos: pdf(), nombre, tipo },
  })
  expect(r.estado, JSON.stringify(r.cuerpo)).toBe(201)
  return r.cuerpo.doc as Documento
}

const dosTamanos = async (doc: Foto) =>
  Promise.all([leer(doc.filename!), leer(doc.sizes!.pequena!.filename!)])

const texto = {
  root: {
    type: 'root',
    format: '' as const,
    indent: 0,
    version: 1,
    direction: null,
    children: [
      { type: 'paragraph', version: 1, children: [{ type: 'text', text: 'x', version: 1 }] },
    ],
  },
}

beforeAll(async () => {
  payload = await prepararPayload()
  payload.logger.level = 'silent'
  await asegurarPaginas(payload)
  await payload.create({
    collection: 'personas',
    data: { nombre: 'Ana', email: 'ana@example.com' },
  })
  const persona = await resolverEntrada(payload, { correo: 'ana@example.com', verificado: true })
  ana = await crearCookieSesion(payload, persona!)
})

beforeEach(() => vi.mocked(revalidatePath).mockClear())

describe('al subir una foto', () => {
  test('se guarda WebP de 2000 y 800', async () => {
    const doc = await subir(await foto(4000, 3000), { nombre: 'Lucía en la piscina.jpg' })
    expect(doc).toMatchObject({
      mimeType: 'image/webp',
      width: 2000,
      height: 1500,
      sizes: { pequena: { mimeType: 'image/webp', width: 800, height: 600 } },
    })
    const [grande, pequena] = await dosTamanos(doc)
    expect(await sharp(grande).metadata()).toMatchObject({ format: 'webp', width: 2000 })
    expect(await sharp(pequena).metadata()).toMatchObject({ format: 'webp', width: 800 })
    expect(urlFoto(doc, 'grande')).toContain(doc.filename)
    expect(urlFoto(doc, 'pequena')).toContain(doc.sizes!.pequena!.filename)
  })

  test('el nombre es al azar y no sale del que traía', async () => {
    const doc = await subir(await foto(1000, 1000), { nombre: 'Lucía en la piscina.jpg' })
    expect(doc.filename).toMatch(AL_AZAR)
    expect(doc.filename).toMatch(/\.webp$/)
    expect(doc.sizes!.pequena!.filename).toMatch(AL_AZAR)
    expect(JSON.stringify(doc)).not.toMatch(/luc|piscina/i)
    expect((await enDisco('media')).join()).not.toMatch(/luc|piscina/i)
  })

  test('una foto pequeña no se agranda', async () => {
    const doc = await subir(await foto(400, 300))
    expect(doc).toMatchObject({ width: 400, height: 300 })
    expect(doc.sizes?.pequena?.filename ?? null).toBeNull()
    expect(urlFoto(doc, 'pequena')).toBe(urlFoto(doc, 'grande'))
  })

  test('una foto girada por EXIF sale derecha', async () => {
    const doc = await subir(await fotoGirada())
    expect(doc).toMatchObject({ width: 900, height: 1200 })
    for (const imagen of await dosTamanos(doc)) {
      const { width, height } = await sharp(imagen).metadata()
      expect(width! / height!).toBeCloseTo(0.75)
      expect(await color(imagen, 10, 10)).toBe('rojo')
      expect(await color(imagen, 10, height! - 10)).toBe('azul')
    }
  })

  test.each(['jpeg', 'png', 'webp'] as const)('la ubicación desaparece (%s)', async (formato) => {
    const original = await fotoConGps(formato)
    const antes = await sharp(original).metadata()
    expect(antes.exif?.includes('MARCA-OCULTA')).toBe(true)
    expect(antes.xmp).toBeDefined()

    const doc = await subir(original, { tipo: `image/${formato}` })
    for (const imagen of await dosTamanos(doc)) {
      const { exif, xmp, iptc } = await sharp(imagen).metadata()
      expect([exif, xmp, iptc]).toEqual([undefined, undefined, undefined])
      expect(imagen.includes('MARCA-OCULTA')).toBe(false)
    }
  })

  test('pedir un recorte por la API no se salta la conversión', async () => {
    const original = await fotoConGps()
    const consultas = [
      'uploadEdits[crop][x]=0&uploadEdits[crop][y]=0&uploadEdits[widthInPixels]=1200&uploadEdits[heightInPixels]=900',
      'uploadEdits[crop][x]=10&uploadEdits[crop][y]=10&uploadEdits[widthInPixels]=500&uploadEdits[heightInPixels]=500',
    ]
    for (const consulta of consultas) {
      const r = await pedirApi('POST', `/fotos?${consulta}`, {
        cookie: ana,
        archivo: { datos: original },
      })
      expect(r.estado).toBe(201)
      expect(r.cuerpo.doc).toMatchObject({ width: 1200, mimeType: 'image/webp' })
      for (const imagen of await dosTamanos(r.cuerpo.doc)) {
        const { format, exif } = await sharp(imagen).metadata()
        expect([format, exif]).toEqual(['webp', undefined])
      }
    }
  })
})

describe('no se admite', () => {
  // Una cabecera que promete 60.000 × 60.000 píxeles en unos pocos bytes.
  const bomba = async () => {
    const png = await sharp({
      create: { width: 8, height: 8, channels: 3, background: 'red' },
    })
      .png()
      .toBuffer()
    png.writeUInt32BE(60_000, 16)
    png.writeUInt32BE(60_000, 20)
    png.writeUInt32BE(crc32(png.subarray(12, 29)), 29)
    return png
  }
  const lisa = (width: number, height: number) =>
    sharp({ create: { width, height, channels: 3, background: 'red' } })
      .jpeg()
      .toBuffer()
  const animada = async () =>
    sharp(await Promise.all([lisa(3000, 9000), foto(3000, 9000)]), { join: { animated: true } })
      .webp()
      .toBuffer()

  test.each([
    ['de más de 50 megapíxeles', () => lisa(8000, 6400)],
    ['que miente sobre su tamaño', bomba],
    ['animada, contando todas sus imágenes', animada],
  ])('una foto %s, y dice qué hacer', async (_, crear) => {
    const datos = await crear()
    expect(datos.length).toBeLessThan(SUBIDA)
    const habia = (await enDisco('media')).length
    const { estado, cuerpo } = await pedirApi('POST', '/fotos', { cookie: ana, archivo: { datos } })
    expect(estado).toBe(400)
    expect(cuerpo.errors[0].message).toMatch(/50 megapíxeles.*«Añadir fotos»/)
    expect((await enDisco('media')).length).toBe(habia)
  })

  test('una de 50 megapíxeles justos sí', async () => {
    expect(await subir(await lisa(8000, 6250))).toMatchObject({ width: 2000 })
  })

  const rechazada = async (
    ruta: string,
    peticion: Parameters<typeof pedirApi>[2],
    estado = 400,
    mensaje?: string,
  ) => {
    const antes = [await enDisco('media'), await enDisco('documentos')]
    const r = await pedirApi('POST', ruta, { cookie: ana, ...peticion })
    expect(r.estado, JSON.stringify(r.cuerpo)).toBe(estado)
    if (mensaje) expect(JSON.stringify(r.cuerpo)).toContain(mensaje)
    expect([await enDisco('media'), await enDisco('documentos')]).toEqual(antes)
  }

  test('más de 4 MB por la API', async () => {
    const datos = Buffer.concat([await foto(100, 100), Buffer.alloc(4_000_000)])
    await rechazada('/fotos', { archivo: { datos } }, 413, 'máximo 4 MB')
    const grande = Buffer.concat([Buffer.alloc(4_000_000, ' '), pdf()])
    const archivo = { datos: grande, tipo: 'application/pdf' }
    await rechazada('/documentos', { archivo, datos: { titulo: 'x' } }, 413, 'máximo 4 MB')
  })

  test('un PDF, un HEIC, un SVG o una página web en fotos, digan lo que digan ser', async () => {
    const html = Buffer.from('<html><script>alert(1)</script></html>')
    const svg = Buffer.from('<svg xmlns="http://www.w3.org/2000/svg" width="9" height="9"/>')
    const heic = await readFile(new URL('../fixtures/foto.heic', import.meta.url))
    for (const datos of [pdf(), heic, html, svg]) {
      for (const [nombre, tipo] of [
        ['a.jpg', 'image/jpeg'],
        ['a.jpg', 'text/html'],
        ['a.html', 'image/png'],
        ['a.svg', 'image/svg+xml'],
      ]) {
        await rechazada('/fotos', { archivo: { datos, nombre, tipo } }, 400, 'JPEG, PNG o WebP')
      }
    }
  })

  test('una imagen o una página web en documentos', async () => {
    for (const datos of [await foto(50, 50), Buffer.from('<html>%PDF-1.4 xref %%EOF</html>')]) {
      const archivo = { datos, nombre: 'a.pdf', tipo: 'application/pdf' }
      await rechazada('/documentos', { archivo, datos: { titulo: 'x' } }, 400, 'PDF')
    }
  })

  test('un documento sin título', async () => {
    await rechazada('/documentos', {
      archivo: { datos: pdf(), nombre: 'a.pdf' },
      datos: { titulo: ' ' },
    })
  })

  test('traer una foto de otra dirección, ni duplicarla', async () => {
    await rechazada('/fotos', { datos: { filename: 'a.jpg', url: 'https://example.com/a.jpg' } })
    const r = await pedirApi('GET', '/fotos/paste-url?src=https://example.com/a.jpg', {
      cookie: ana,
    })
    expect(r.estado).toBe(400)
    const { id } = await subir(await foto(50, 50))
    await rechazada(`/fotos/${id}/duplicate`, { datos: {} }, 404)
  })

  test('subir sin sesión', async () => {
    await rechazada('/fotos', { cookie: undefined, archivo: { datos: await foto(50, 50) } }, 403)
    await rechazada('/documentos', { cookie: undefined, archivo: { datos: pdf() } }, 403)
  })
})

test('una foto no se puede cambiar por otra, solo su texto', async () => {
  const doc = await subir(await foto(1000, 1000))
  const archivo = { datos: await foto(900, 900) }
  for (const ruta of [`/fotos/${doc.id}`, `/fotos?where[id][equals]=${doc.id}`]) {
    const r = await pedirApi('PATCH', ruta, { cookie: ana, datos: { alt: 'Mural' }, archivo })
    expect(r.estado).toBe(400)
    expect(r.cuerpo.errors[0].message).toContain('Sube la nueva')
  }
  const r = await pedirApi('PATCH', `/fotos/${doc.id}`, { cookie: ana, datos: { alt: 'Mural' } })
  expect(r.cuerpo.doc).toMatchObject({ alt: 'Mural', filename: doc.filename, width: 1000 })
  await dosTamanos(doc)
})

describe('los documentos', () => {
  test('llevan título, y nombre y tipo puestos por el servidor', async () => {
    const doc = await subirPdf('Autorización', 'Lista de niñas.html', 'text/html')
    expect(doc.titulo).toBe('Autorización')
    expect(doc.mimeType).toBe('application/pdf')
    expect(doc.filename).toMatch(new RegExp(`${AL_AZAR.source}\\.pdf$`))
  })

  test('el PDF no se puede cambiar por otro, solo el título', async () => {
    const doc = await subirPdf()
    const archivo = { datos: pdf(), nombre: 'otro.pdf', tipo: 'application/pdf' }
    for (const ruta of [`/documentos/${doc.id}`, `/documentos?where[id][equals]=${doc.id}`]) {
      const r = await pedirApi('PATCH', ruta, { cookie: ana, archivo })
      expect(r.estado).toBe(400)
      expect(r.cuerpo.errors[0].message).toContain('Sube el PDF nuevo como otro documento')
    }
    const datos = { titulo: 'Autorización 2027' }
    const r = await pedirApi('PATCH', `/documentos/${doc.id}`, { cookie: ana, datos })
    expect(r.cuerpo.doc).toMatchObject({ ...datos, filename: doc.filename })
    expect(await enDisco('documentos')).toContain(doc.filename)
  })
})

describe('borrar una foto', () => {
  test('elimina los dos ficheros, la quita de todas partes y todo se sigue leyendo y editando', async () => {
    const [a, borrada, c] = [
      await subir(await foto(1000, 1000)),
      await subir(await foto(1000, 1000)),
      await subir(await foto(1000, 1000)),
    ]
    const fotos = [a.id, borrada.id, c.id]
    const noticia = await payload.create({
      collection: 'noticias',
      data: { titulo: 'Con fotos', fecha: '2026-12-30', texto, fotos, _status: 'published' },
    })
    const borrador = await payload.update({
      collection: 'noticias',
      id: noticia.id,
      data: { titulo: 'Con fotos, cambiada' },
      draft: true,
    })
    const actividad = await payload.create({
      collection: 'actividades',
      data: {
        nombre: 'Con fotos',
        grupos: ['primaria'],
        cuando: 'julio',
        resumen: 'r',
        fotos,
        _status: 'published',
      },
    })
    const { docs } = await payload.find({ collection: 'paginas', limit: 1 })
    const pagina = await payload.update({
      collection: 'paginas',
      id: docs[0].id,
      data: { fotos, _status: 'published' },
    })
    await payload.updateGlobal({ slug: 'portada', data: { frase: 'Hola', foto: borrada.id } })
    vi.mocked(revalidatePath).mockClear()

    const r = await pedirApi('DELETE', `/fotos/${borrada.id}?select[alt]=true`, { cookie: ana })
    expect(r.estado, JSON.stringify(r.cuerpo)).toBe(200)
    expect(revalidatePath).toHaveBeenCalledWith('/', 'layout')

    const ficheros = await enDisco('media')
    expect(ficheros).not.toContain(borrada.filename)
    expect(ficheros).not.toContain(borrada.sizes!.pequena!.filename)
    expect(ficheros).toContain(a.filename)
    expect((await pedirApi('GET', `/fotos/${borrada.id}`, { cookie: ana })).estado).toBe(404)

    const quedan = [a.id, c.id]
    for (const [collection, id] of [
      ['noticias', noticia.id],
      ['actividades', actividad.id],
      ['paginas', pagina.id],
    ] as const) {
      for (const draft of [false, true]) {
        const doc = await payload.findByID({ collection, id, draft, depth: 0 })
        expect(doc.fotos).toEqual(quedan)
      }
      const versiones = await payload.findVersions({
        collection,
        where: { parent: { equals: id } },
        depth: 0,
      })
      const conFotos = versiones.docs.filter((v) => v.version.fotos?.length)
      expect(conFotos.length).toBeGreaterThan(0)
      for (const { version } of conFotos) expect(version.fotos).toEqual(quedan)
    }
    const portada = await payload.findGlobal({ slug: 'portada', depth: 0 })
    expect([portada.frase, portada.foto ?? null]).toEqual(['Hola', null])

    const editada = await pedirApi('PATCH', `/noticias/${noticia.id}`, {
      cookie: ana,
      datos: { titulo: 'Editada después', fotos: [c.id, a.id] },
    })
    expect(editada.estado, JSON.stringify(editada.cuerpo)).toBe(200)
    expect(borrador.id).toBe(noticia.id)
  })

  test('una ficha abierta que aún la tenía se puede guardar', async () => {
    const [queda, borrada] = [await subir(await foto(50, 50)), await subir(await foto(50, 50))]
    const documento = await subirPdf()
    await payload.delete({ collection: 'fotos', id: borrada.id })
    await payload.delete({ collection: 'documentos', id: documento.id })
    const datos = { titulo: 'Abierta', fecha: '2026-12-30', texto, fotos: [borrada.id, queda.id] }
    const r = await pedirApi('POST', '/noticias?draft=true&depth=0', { cookie: ana, datos })
    expect(r.estado, JSON.stringify(r.cuerpo)).toBe(201)
    expect(r.cuerpo.doc.fotos).toEqual([queda.id])

    const { docs } = await payload.find({ collection: 'paginas', limit: 1 })
    const pagina = await pedirApi('PATCH', `/paginas/${docs[0].id}?draft=true&depth=0`, {
      cookie: ana,
      datos: { documentos: [documento.id] },
    })
    expect(pagina.estado, JSON.stringify(pagina.cuerpo)).toBe(200)
    expect(pagina.cuerpo.doc.documentos ?? []).toEqual([])
    const portada = await pedirApi('POST', '/globals/portada?depth=0', {
      cookie: ana,
      datos: { frase: 'Hola', foto: borrada.id },
    })
    expect(portada.estado, JSON.stringify(portada.cuerpo)).toBe(200)
    expect(portada.cuerpo.result.foto ?? null).toBeNull()
  })

  test('varias desde la lista también borra sus ficheros', async () => {
    const dos = [await subir(await foto(1000, 1000)), await subir(await foto(1000, 1000))]
    const r = await pedirApi(
      'DELETE',
      `/fotos?where[id][in]=${dos.map((f) => f.id)}&select[alt]=true`,
      { cookie: ana },
    )
    expect(r.estado, JSON.stringify(r.cuerpo)).toBe(200)
    const ficheros = await enDisco('media')
    for (const f of dos) {
      expect(ficheros).not.toContain(f.filename)
      expect(ficheros).not.toContain(f.sizes!.pequena!.filename)
    }
  })

  test('nadie sin sesión la borra, pero sí se ve por su dirección', async () => {
    const doc = await subir(await foto(50, 50))
    expect((await pedirApi('DELETE', `/fotos/${doc.id}`)).estado).toBe(403)
    const respuesta = await handleEndpoints({
      config,
      request: new Request(urlFoto(doc, 'grande')),
    })
    expect(respuesta.status).toBe(200)
    expect(respuesta.headers.get('content-type')).toBe('image/webp')
    await respuesta.arrayBuffer()
  })
})

describe('el espacio', () => {
  test('suma los dos tamaños y los documentos', async () => {
    await payload.delete({ collection: 'fotos', where: { id: { exists: true } } })
    await payload.delete({ collection: 'documentos', where: { id: { exists: true } } })
    expect(await espacioUsado(payload)).toEqual({ bytes: 0, limite: 1_000_000_000 })
    const [f, d] = [await subir(await foto(1000, 1000)), await subirPdf()]
    expect(await espacioUsado(payload)).toEqual({
      bytes: f.filesize! + f.sizes!.pequena!.filesize! + d.filesize!,
      limite: 1_000_000_000,
    })
  })

  test('avisa con texto desde el 80 %', () => {
    const limite = 1_000_000_000
    expect(textoEspacio({ bytes: 60_000_000, limite })).toEqual({
      uso: 'Fotos y documentos: 60 MB de 1.000 MB',
      aviso: false,
    })
    expect(textoEspacio({ bytes: 799_999_999, limite }).aviso).toBe(false)
    expect(textoEspacio({ bytes: 800_000_000, limite }).aviso).toBe(true)
  })
})

test('la base lleva las columnas del almacén aunque no esté activo', () => {
  for (const coleccion of ['fotos', 'documentos'] as const) {
    const campos = payload.collections[coleccion].config.flattenedFields.map(({ name }) => name)
    expect(campos).toEqual(expect.arrayContaining(['prefix', '_objectKey']))
  }
})

test('las fotos subidas quedan en el orden elegido, aunque una entre después', () => {
  expect(intercalar([], [1, 2, 3])).toEqual([1, 2, 3])
  expect(intercalar([9, 1, 3], [1, 2, 3])).toEqual([9, 1, 2, 3])
  expect(intercalar([2, 3, 9], [1, 2, 3])).toEqual([1, 2, 3, 9])
  expect(intercalar([3, 9, 1], [1, 2, 3])).toEqual([3, 9, 1, 2])
  expect(intercalar([9], [1, 2])).toEqual([9, 1, 2])
})
