import { beforeAll, expect, test } from 'vitest'
import type { Payload } from 'payload'

import { prepararPayload } from './preparar'

let payload: Payload

beforeAll(async () => {
  payload = await prepararPayload()
})

test('trabaja contra naira_test con las tablas vacías', async () => {
  const { rows } = await payload.db.pool.query('select current_database() as base')
  expect(rows[0].base).toBe('naira_test')
  expect((await payload.count({ collection: 'personas' })).totalDocs).toBe(0)
})

test('las migraciones permiten guardar una persona', async () => {
  const persona = await payload.create({
    collection: 'personas',
    data: { nombre: 'Persona de prueba', email: 'prueba@example.com' },
  })
  expect(persona.email).toBe('prueba@example.com')
})
