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

type Peticion = {
  cookie?: string
  datos?: unknown
  origen?: string | null
}

export async function pedirApi(
  metodo: string,
  ruta: string,
  { cookie, datos, origen = process.env.URL_WEB }: Peticion = {},
) {
  const headers = new Headers({ 'Content-Type': 'application/json' })
  if (cookie) headers.set('Cookie', cookie.split(';')[0])
  if (origen && metodo !== 'GET') headers.set('Origin', origen)
  const respuesta = await handleEndpoints({
    config,
    request: new Request(`${process.env.URL_WEB}/api${ruta}`, {
      method: metodo,
      headers,
      body: datos === undefined ? undefined : JSON.stringify(datos),
    }),
  })
  return { estado: respuesta.status, cabeceras: respuesta.headers, cuerpo: await respuesta.json() }
}
