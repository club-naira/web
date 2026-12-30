import { del, put } from '@vercel/blob'
import { randomUUID } from 'node:crypto'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import {
  type AfterErrorHook,
  APIError,
  type CollectionAfterChangeHook,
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
  (
    tipoPorContenido: (archivo: Archivo) => Promise<string>,
    cambiable: boolean,
  ): CollectionBeforeOperationHook =>
  async ({ args, operation, req }) => {
    if (req.query) delete req.query.uploadEdits
    if ('data' in args && args.data) delete (args.data as { prefix?: string }).prefix
    if (!req.file) return
    if (operation === 'update' && !cambiable) {
      throw new APIError('Una foto no se puede cambiar por otra. Sube la nueva y borra esta.', 400)
    }
    if (operation === 'update' && !('id' in args)) {
      throw new APIError('Los documentos se cambian de uno en uno.', 400)
    }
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
}, false)

export const recibirPdf = recibirArchivo(async ({ data }) => {
  if (data.subarray(0, 5).toString('latin1') !== '%PDF-') {
    throw new APIError('Solo se admiten documentos PDF', 400)
  }
  return 'application/pdf'
}, true)

// El adaptador envía los dos tamaños a la vez y no espera al segundo si falla el primero:
// con la pequeña ya enviada, al limpiar no queda ningún envío a medias.
export const enviarPequenaAntes: CollectionAfterChangeHook = async ({ doc, req }) => {
  const token = process.env.BLOB_READ_WRITE_TOKEN
  if (!token || !req.file) return
  const pequena = doc.sizes?.pequena
  req.context.enviados = [doc.filename, pequena?.filename].filter(Boolean)
  const datos = req.payloadUploadSizes?.pequena
  if (!datos) return
  await put(pequena.filename, datos, {
    access: 'public',
    addRandomSuffix: false,
    cacheControlMaxAge: 60 * 60 * 24 * 365,
    contentType: pequena.mimeType,
    token,
  })
  delete req.payloadUploadSizes!.pequena
}

// shortcut: Payload solo lo llama en peticiones HTTP; un script con la API local tiene que limpiar por su cuenta.
export const limpiarEnviados: AfterErrorHook = async ({ context, req }) => {
  const enviados = context.enviados as string[] | undefined
  if (!enviados) return
  try {
    await del(enviados, { token: process.env.BLOB_READ_WRITE_TOKEN })
  } catch (err) {
    req.payload.logger.error({
      err,
      msg: 'Han quedado ficheros sin ficha en el almacén',
      ficheros: enviados.join(' '),
    })
  }
}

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
