import { inspect } from 'node:util'

import { defaultLoggerOptions, type Payload } from 'payload'
import { afterEach, beforeAll, beforeEach, expect, test, vi } from 'vitest'

import { asegurarCuentasFijas, resolverEntrada } from '@/acceso/entrar'
import { crearCookieSesion } from '@/acceso/sesion'

import { pedirApi, prepararPayload } from './preparar'

const NOMBRE = 'Inventada Apellidez'
const CORREO = 'inventada@example.com'

let payload: Payload
let escrito: string

beforeAll(async () => {
  payload = await prepararPayload()
  await asegurarCuentasFijas(payload)
})

beforeEach(() => {
  escrito = ''
  const anotar = (texto: unknown) => {
    escrito += String(texto)
    return true
  }
  vi.spyOn(defaultLoggerOptions, 'write').mockImplementation(anotar)
  vi.spyOn(console, 'error').mockImplementation(anotar)
})

afterEach(() => {
  vi.restoreAllMocks()
})

const sinDatos = () => {
  expect(escrito).not.toContain('Inventada')
  expect(escrito).not.toContain('Apellidez')
  expect(escrito).not.toContain('inventada')
}

const fallar = () =>
  payload
    .create({ collection: 'personas', data: { nombre: `${NOMBRE}\u0000`, email: CORREO } })
    .then(
      () => {
        throw new Error('La escritura tenía que fallar')
      },
      (error: Error) => error,
    )

test('una escritura fallida deja en el registro el diagnóstico, no los datos', async () => {
  const naira = await resolverEntrada(payload, { correo: 'naira@example.com', verificado: true })
  const { estado, cuerpo } = await pedirApi('POST', '/personas', {
    cookie: await crearCookieSesion(payload, naira!),
    datos: { nombre: `${NOMBRE}\u0000`, email: CORREO },
  })
  expect(estado).toBe(500)
  expect(JSON.stringify(cuerpo)).not.toContain('nventada')
  sinDatos()
  const { err } = JSON.parse(escrito)
  expect(err.type).toBe('DrizzleQueryError')
  expect(err.stack).toMatch(/^\s+at .+:\d+:\d+/)
  expect(err.cause).toMatchObject({ code: '22021' })
})

test('tampoco escapan por otras formas de registrar', async () => {
  const error = await fallar()
  expect(error.message).toContain(CORREO)

  payload.logger.error(error)
  payload.logger.error(`No se pudo guardar: ${error}`)
  payload.logger.error(error, `No se pudo guardar: ${error.message}`)
  payload.logger.error('No se pudo guardar: %s', error)
  payload.logger.error({ msg: 'No se pudo guardar', data: { nombre: NOMBRE }, error })
  payload.logger.child({}).error({ err: new Error(CORREO, { cause: { detail: CORREO } }) })
  expect(escrito.trim().split('\n')).toHaveLength(6)
  expect(escrito).toContain('No se pudo guardar')
  sinDatos()
})

test('se conservan la restricción y la tabla, y se ignora una traza falsa en el mensaje', () => {
  const error = Object.assign(new Error(`falla\n    at ${NOMBRE} (${CORREO}:1:1)`), {
    code: '23505',
    constraint: 'personas_clave_correo_idx',
    table: 'personas',
    detail: `Key (clave_correo)=(${CORREO}) already exists.`,
  })
  payload.logger.error({ err: error, msg: 'Fallo' })
  sinDatos()
  expect(JSON.parse(escrito)).toMatchObject({
    msg: 'Fallo',
    err: { code: '23505', constraint: 'personas_clave_correo_idx', table: 'personas' },
  })
})

test.each([
  ['naira@example.com', 'PANEL_OWNER_EMAIL'],
  ['admin@example.com', 'PANEL_ADMIN_EMAIL'],
])(
  'si falla la base al arrancar, el error no lleva el correo %s, pero dice que mires %s',
  async (correo, variable) => {
    const buscar = payload.find
    vi.spyOn(payload, 'find').mockImplementation(((opciones: never) =>
      JSON.stringify(opciones).includes(correo)
        ? Promise.reject(new Error(`params: ${correo}`))
        : buscar.call(payload, opciones)) as never)
    const error = await asegurarCuentasFijas(payload).catch((e) => e)
    expect(error).toBeInstanceOf(Error)
    expect(inspect(error, { depth: 9 }) + escrito).not.toContain(correo)
    expect(escrito).toContain('No se pudo asegurar')
    expect(error.message).toContain(variable)
  },
)
