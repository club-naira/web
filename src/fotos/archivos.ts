import { del } from '@vercel/blob'
import { randomUUID } from 'node:crypto'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import {
  APIError,
  type CollectionBeforeDeleteHook,
  type CollectionBeforeOperationHook,
  type PayloadRequest,
} from 'payload'
import sharp from 'sharp'

const raiz = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..')

export const carpetaDeArchivos = (nombre: string) =>
  path.join(process.env.CARPETA_ARCHIVOS || raiz, nombre)

type Archivo = NonNullable<PayloadRequest['file']>

// El nombre y el tipo que manda quien sube no se usan: podrían llevar datos personales o mentir.
const recibirArchivo =
  (tipoPorContenido: (archivo: Archivo) => Promise<string>): CollectionBeforeOperationHook =>
  async ({ args, req }) => {
    if (req.query) delete req.query.uploadEdits
    if ('data' in args && args.data) delete (args.data as { prefix?: string }).prefix
    if (!req.file) return
    const tipo = await tipoPorContenido(req.file)
    req.file.mimetype = tipo
    req.file.name = `${randomUUID()}.${tipo.split('/')[1]}`
  }

export const recibirFoto = recibirArchivo(async ({ data }) => {
  const formato = await sharp(data)
    .metadata()
    .then((datos) => datos.format)
    .catch(() => undefined)
  if (formato !== 'jpeg' && formato !== 'png' && formato !== 'webp') {
    throw new APIError('Solo se admiten fotos en JPEG, PNG o WebP', 400)
  }
  return `image/${formato}`
})

export const recibirPdf = recibirArchivo(async ({ data }) => {
  if (data.subarray(0, 5).toString('latin1') !== '%PDF-') {
    throw new APIError('Solo se admiten documentos PDF', 400)
  }
  return 'application/pdf'
})

// El adaptador de Blob solo anota sus fallos al borrar: la ficha desaparecería y la foto seguiría pública.
export const borrarDelAlmacen: CollectionBeforeDeleteHook = async ({ collection, id, req }) => {
  const token = process.env.BLOB_READ_WRITE_TOKEN
  if (!token) return
  const doc = await req.payload.findByID({
    collection: collection.slug as 'documentos' | 'fotos',
    id,
    depth: 0,
    req,
  })
  const direcciones = [doc.url, 'sizes' in doc && doc.sizes?.pequena?.url]
  try {
    await del(
      direcciones.filter((url) => typeof url === 'string'),
      { token },
    )
  } catch (err) {
    req.payload.logger.error({ err, msg: 'No se ha podido borrar del almacén' })
    throw new APIError('No se ha podido borrar. Inténtalo otra vez dentro de un rato.', 503)
  }
}
