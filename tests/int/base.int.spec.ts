import { beforeAll, expect, test } from 'vitest'
import type { Payload } from 'payload'

import { BASE_DE_PRUEBAS } from '../baseDePruebas'
import { prepararPayload, vaciarBase } from './preparar'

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

test('no vacía una base que no sea naira_test', async () => {
  await payload.db.pool.query('drop database if exists naira_desechable')
  await payload.db.pool.query('create database naira_desechable')
  const otra = new payload.db.pg!.Pool({
    connectionString: BASE_DE_PRUEBAS.replace(/naira_test$/, 'naira_desechable'),
  })
  try {
    await otra.query('create table testigo (id int)')
    await expect(vaciarBase(otra)).rejects.toThrow('naira_desechable')
    const { rows } = await otra.query("select to_regclass('public.testigo') as tabla")
    expect(rows[0].tabla).toBe('testigo')
  } finally {
    await otra.end()
    await payload.db.pool.query('drop database naira_desechable')
  }
}, 30_000)
