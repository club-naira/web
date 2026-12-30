import config from '@payload-config'
import { getPayload, type Migration, type Payload } from 'payload'

import { migrations } from '../../migrations'

export async function vaciarBase(pool: Payload['db']['pool']): Promise<void> {
  const { rows } = await pool.query('select current_database() as base')
  if (rows[0].base !== 'naira_test') {
    throw new Error(`Solo se vacía naira_test, no ${rows[0].base}`)
  }
  await pool.query('drop schema public cascade; create schema public')
}

export async function prepararPayload(): Promise<Payload> {
  const payload = await getPayload({ config })
  await vaciarBase(payload.db.pool)
  await payload.db.migrate({ migrations: migrations as Migration[] })
  return payload
}
