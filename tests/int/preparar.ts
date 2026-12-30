import 'dotenv/config'
import { getPayload, type Migration, type Payload } from 'payload'

import { migrations } from '../../migrations'
import { BASE_DE_PRUEBAS } from '../baseDePruebas'

export async function prepararPayload(): Promise<Payload> {
  process.env.DATABASE_URL = BASE_DE_PRUEBAS
  const { default: config } = await import('../../src/payload.config')
  const payload = await getPayload({ config })
  await payload.db.pool.query('drop schema public cascade; create schema public')
  await payload.db.migrate({ migrations: migrations as Migration[] })
  return payload
}
