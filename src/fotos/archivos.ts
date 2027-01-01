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

import { PIXELES } from './limites'

const raiz = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..')

export const carpetaDeArchivos = (nombre: string) =>
  path.join(process.env.CARPETA_ARCHIVOS || raiz, nombre)

type Archivo = NonNullable<PayloadRequest['file']>

// El nombre y el tipo que manda quien sube no se usan: podrían llevar datos personales o mentir.
const recibirArchivo =
  (
    tipoPorContenido: (archivo: Archivo) => Promise<string>,
    alCambiarlo: string,
  ): CollectionBeforeOperationHook =>
  async ({ args, operation, req }) => {
    if (req.query) delete req.query.uploadEdits
    if ('data' in args && args.data) delete (args.data as { prefix?: string }).prefix
    if (!req.file) return
    if (operation === 'update') throw new APIError(alCambiarlo, 400)
    const tipo = await tipoPorContenido(req.file)
    req.file.mimetype = tipo
    req.file.name = `${randomUUID()}.${tipo.split('/')[1]}`
  }

export const recibirFoto = recibirArchivo(async ({ data }) => {
  // Solo lee la cabecera: pocos bytes pueden prometer más píxeles de los que caben en la memoria.
  const datos = await sharp(data, { limitInputPixels: false })
    .metadata()
    .catch(() => undefined)
  const formato = datos?.format
  if (formato !== 'jpeg' && formato !== 'png' && formato !== 'webp') {
    throw new APIError('Solo se admiten fotos en JPEG, PNG o WebP', 400)
  }
  if (datos!.width * datos!.height * (datos!.pages ?? 1) > PIXELES) {
    throw new APIError(
      'La foto tiene más de 50 megapíxeles. Súbela con «Añadir fotos», que la reduce, o haz antes una copia más pequeña.',
      400,
    )
  }
  return `image/${formato}`
}, 'Una foto no se puede cambiar por otra. Sube la nueva y borra esta.')

export const recibirPdf = recibirArchivo(async ({ data }) => {
  if (data.subarray(0, 5).toString('latin1') !== '%PDF-') {
    throw new APIError('Solo se admiten documentos PDF', 400)
  }
  return 'application/pdf'
}, 'Un PDF no se puede cambiar por otro. Sube el PDF nuevo como otro documento y elígelo en la página.')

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
    allowOverwrite: true,
    cacheControlMaxAge: 60 * 60 * 24 * 365,
    contentType: pequena.mimeType,
    token,
  })
  delete req.payloadUploadSizes!.pequena
}

// shortcut: Payload solo lo llama en peticiones HTTP; un script con la API local tiene que limpiar por su cuenta.
export const limpiarEnviados: AfterErrorHook = async ({ collection, context, req }) => {
  const enviados = context.enviados as string[] | undefined
  if (!collection || !enviados) return
  try {
    // La base puede haber guardado la ficha aunque se perdiera su respuesta. Sin `req`: fuera de la transacción fallida.
    const { totalDocs } = await req.payload.count({
      collection: collection.slug as 'documentos' | 'fotos',
      where: {
        or: enviados.map((nombre, i) => ({
          [i ? 'sizes.pequena.filename' : 'filename']: { equals: nombre },
        })),
      },
    })
    if (totalDocs) return
    await del(enviados, { token: process.env.BLOB_READ_WRITE_TOKEN })
  } catch (err) {
    req.payload.logger.error({
      err,
      msg: 'Puede haber ficheros sin ficha en el almacén',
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
