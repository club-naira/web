import config from '@payload-config'
import { getPayload, handleEndpoints, type Migration, type Payload } from 'payload'

import { migrations } from '../../migrations'

export async function vaciarBase(pool: Payload['db']['pool']): Promise<void> {
  const { rows } = await pool.query('select current_database() as base')
  if (rows[0].base !== 'naira_test') {
    throw new Error(`Solo se vacía naira_test, no ${rows[0].base}`)
  }
  await pool.query('drop schema public cascade; create schema public')
}

export async function prepararPayload(): Promise<Payload> {
  const payload = await getPayload({ config, disableOnInit: true })
  await vaciarBase(payload.db.pool)
  await payload.db.migrate({ migrations: migrations as Migration[] })
  return payload
}

// Suelto o entre comillas: dentro de una hora, un identificador o una línea de código sale por casualidad.
export const FINAL_DEL_IBAN = /(?<![\w:.-])1332(?![\w:.-])/

type Peticion = {
  cookie?: string
  datos?: unknown
  archivo?: { datos: Buffer; nombre?: string; tipo?: string }
  origen?: string | null
}

export async function pedirApi(
  metodo: string,
  ruta: string,
  { cookie, datos, archivo, origen = process.env.URL_WEB }: Peticion = {},
) {
  const headers = new Headers()
  let body: BodyInit | undefined = datos === undefined ? undefined : JSON.stringify(datos)
  if (archivo) {
    const { nombre = 'IMG_0001.jpg', tipo = 'image/jpeg' } = archivo
    const formulario = new FormData()
    formulario.append('_payload', JSON.stringify(datos ?? {}))
    formulario.append('file', new Blob([new Uint8Array(archivo.datos)], { type: tipo }), nombre)
    body = formulario
  } else headers.set('Content-Type', 'application/json')
  if (cookie) headers.set('Cookie', cookie.split(';')[0])
  if (origen && metodo !== 'GET') headers.set('Origin', origen)
  const respuesta = await handleEndpoints({
    config,
    request: new Request(`${process.env.URL_WEB}/api${ruta}`, {
      method: metodo,
      headers,
      body,
    }),
  })
  return { estado: respuesta.status, cabeceras: respuesta.headers, cuerpo: await respuesta.json() }
}
