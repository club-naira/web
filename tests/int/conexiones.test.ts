import { createLocalReq, initTransaction, killTransaction, type Payload } from 'payload'
import { afterEach, beforeAll, beforeEach, expect, test, vi } from 'vitest'

import { prepararPayload } from './preparar'

let payload: Payload
let escrito: string[]

beforeAll(async () => {
  payload = await prepararPayload()
  payload.logger.level = 'silent'
})
beforeEach(() => {
  escrito = []
  vi.spyOn(console, 'error').mockImplementation((linea) => escrito.push(String(linea)))
})
afterEach(() => vi.restoreAllMocks())

const cortar = async (pids: number[]) => {
  const { rows } = await payload.db.pool.query(
    'select pg_terminate_backend(pid) from unnest($1::int[]) as pid',
    [pids],
  )
  expect(rows).toHaveLength(pids.length)
}

// Una línea limpia por conexión: ni la dirección, ni el usuario, ni la consulta.
const quedaEscrito = async (cuantas: number) => {
  await vi.waitFor(() => expect(escrito).toHaveLength(cuantas), { timeout: 5000 })
  for (const linea of escrito) {
    expect(Object.keys(JSON.parse(linea))).toEqual(['msg', 'err'])
    expect(JSON.parse(linea).msg).toBe('Se ha cortado una conexión con la base de datos')
    expect(linea).not.toMatch(/127\.0\.0\.1|54329|naira_test|pg_sleep|processID/)
  }
}

const sigueFuncionando = async () =>
  expect((await payload.count({ collection: 'noticias' })).totalDocs).toBe(0)

test('si se cortan conexiones paradas, lo siguiente funciona', async () => {
  const clientes = await Promise.all([1, 2, 3, 4].map(() => payload.db.pool.connect()))
  const pids = await Promise.all(
    clientes.map(async (c) => (await c.query('select pg_backend_pid() as pid')).rows[0].pid),
  )
  const [cortador, ...paradas] = clientes
  paradas.forEach((cliente) => cliente.release())
  await cortador.query('select pg_terminate_backend(pid) from unnest($1::int[]) as pid', [
    pids.slice(1),
  ])
  await quedaEscrito(3)
  cortador.release()
  await sigueFuncionando()
})

test('si se corta una en plena consulta, falla esa consulta y lo siguiente funciona', async () => {
  const cliente = await payload.db.pool.connect()
  const otro = await payload.db.pool.connect()
  for (const c of [cliente, otro]) {
    const { pid } = (await c.query('select pg_backend_pid() as pid')).rows[0]
    const consulta = expect(c.query('select pg_sleep(30)')).rejects.toMatchObject({ code: '57P01' })
    await cortar([pid])
    await consulta
  }
  await quedaEscrito(2)
  cliente.release()
  otro.release()
  await sigueFuncionando()
})

test('si se corta a mitad de una transacción, lo suyo falla y lo siguiente funciona', async () => {
  const ocupada = await payload.db.pool.connect()
  const req = await createLocalReq({}, payload)
  await initTransaction(req)
  const { sessions } = payload.db as unknown as {
    sessions: Record<
      string,
      { db: { execute: (q: string) => Promise<{ rows: { pid: number }[] }> } }
    >
  }
  const { rows } = await sessions[String(req.transactionID)].db.execute(
    'select pg_backend_pid() as pid',
  )
  await cortar([rows[0].pid])
  await quedaEscrito(1)
  await expect(payload.count({ collection: 'noticias', req })).rejects.toThrow()
  await killTransaction(req)
  ocupada.release()
  await sigueFuncionando()
})
