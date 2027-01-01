'use server'

import config from '@payload-config'
import { after } from 'next/server'
import { createHash } from 'node:crypto'
import { getPayload, type Payload } from 'payload'

import { avisarSolicitud } from '@/solicitudes/avisar'
import { guardarSolicitud } from '@/solicitudes/guardar'
import {
  AUTORIZACIONES,
  type DatosSolicitud,
  ETIQUETAS,
  validarSolicitud,
} from '@/solicitudes/validar'

export type Estado = {
  resultado?: 'recibida' | 'limite' | 'cerrado' | 'fallo' | 'sinRespuesta' | 'desactualizado'
  errores?: Record<string, string>
  valores?: Record<string, string>
  idEnvio?: string
}

const UUID = /^[\da-f]{8}(-[\da-f]{4}){3}-[\da-f]{12}$/

// Volver atrás tras enviar trae el mismo idEnvio: con los datos dentro, otra hija no pasa por repetida.
const claveDe = (idEnvio: string, datos: DatosSolicitud) =>
  createHash('sha256')
    .update(JSON.stringify([idEnvio, { ...datos, autorizaciones: undefined }]))
    .digest('base64url')

export async function enviar(form: FormData): Promise<Estado> {
  let payload: Payload | undefined
  try {
    if (form.get('sitioWeb')) return { resultado: 'recibida' }
    const idEnvio = form.get('idEnvio')
    if (typeof idEnvio !== 'string' || !UUID.test(idEnvio)) return { resultado: 'fallo' }
    const solicitud = validarSolicitud(form, new Date())
    if (!solicitud.ok) return { errores: solicitud.errores }

    payload = await getPayload({ config })
    const { totalDocs: publicadas } = await payload.count({
      collection: 'paginas',
      where: { slug: { in: ['hazte-socia', 'privacidad'] } },
      overrideAccess: false,
    })
    if (publicadas !== 2) return { resultado: 'cerrado' }

    const { datos } = solicitud
    const guardado = await guardarSolicitud(payload, datos, claveDe(idEnvio, datos))
    if (guardado === 'limite') return { resultado: 'limite' }
    if (guardado === 'guardada') after(() => avisarSolicitud(payload!))
    return { resultado: 'recibida' }
  } catch (error) {
    payload?.logger.error({ err: error, msg: 'No se pudo recibir una solicitud' })
    return { resultado: 'fallo' }
  }
}

// Sin JavaScript la página se pinta de nuevo: solo entonces vuelve lo escrito.
export async function enviarSinJavaScript(_: Estado, form: FormData): Promise<Estado> {
  const estado = await enviar(form)
  if (estado.resultado === 'recibida') return estado
  const valores: Record<string, string> = {}
  for (const campo of Object.keys({ ...ETIQUETAS, ...AUTORIZACIONES })) {
    const valor = form.get(campo)
    if (typeof valor === 'string') valores[campo] = valor
  }
  const idEnvio = form.get('idEnvio')
  return {
    ...estado,
    valores,
    idEnvio: typeof idEnvio === 'string' && UUID.test(idEnvio) ? idEnvio : undefined,
  }
}
