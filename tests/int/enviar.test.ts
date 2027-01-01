import { inspect } from 'node:util'

import { defaultLoggerOptions, type Payload } from 'payload'
import { afterEach, beforeAll, beforeEach, expect, test, vi } from 'vitest'

import { enviar, enviarSinJavaScript } from '@/app/(web)/hazte-socia/enviar'
import { asegurarPaginas } from '@/colecciones/Paginas'

import { FINAL_DEL_IBAN, prepararPayload } from './preparar'

const alResponder: (() => Promise<void>)[] = []
vi.mock('next/server', () => ({
  after: (tarea: () => Promise<void>) => void alResponder.push(tarea),
}))

const ID = '0b0e7c1e-5b0a-4c5e-9d3a-1f2e3d4c5b6a'
const RELLENO = {
  idEnvio: ID,
  nombre: 'Inventada Apellidez',
  fechaNacimiento: '2014-05-06',
  correo: '',
  direccion: 'Calle Imaginaria, 7',
  codigoPostal: '38001',
  localidad: 'Santa Cruz de Tenerife',
  tutorNombre: 'Tutora Ficticia',
  tutorCorreo: 'tutora@example.com',
  tutorTelefono: '600 000 123',
  iban: 'ES91 2100 0418 4502 0005 1332',
  privacidad: 'on',
  actividades: 'on',
  usoImagenes: 'no',
}

const formulario = (cambios: Record<string, string> = {}) => {
  const form = new FormData()
  for (const [campo, valor] of Object.entries({ ...RELLENO, ...cambios })) form.set(campo, valor)
  return form
}

let payload: Payload
let escrito: string
const poner = (slug: string, _status: 'draft' | 'published') =>
  payload.update({
    collection: 'paginas',
    where: { slug: { equals: slug } },
    data: { _status },
    context: { sinRevalidar: true },
  })
const cuantas = async () => (await payload.count({ collection: 'solicitudes' })).totalDocs

beforeAll(async () => {
  payload = await prepararPayload()
  await asegurarPaginas(payload)
  await poner('hazte-socia', 'published')
  await poner('privacidad', 'published')
})

beforeEach(async () => {
  await payload.db.pool.query('delete from solicitudes')
  alResponder.length = 0
  escrito = ''
  const anotar = (...textos: unknown[]) => {
    escrito += textos.map((texto) => inspect(texto)).join(' ')
    return true
  }
  vi.spyOn(defaultLoggerOptions, 'write').mockImplementation(anotar)
  for (const nivel of ['log', 'info', 'warn', 'error'] as const) {
    vi.spyOn(console, nivel).mockImplementation(anotar)
  }
})

afterEach(() => {
  vi.restoreAllMocks()
  expect(escrito).not.toMatch(/Apellidez|Ficticia|example\.com|600 000/)
  expect(escrito).not.toMatch(FINAL_DEL_IBAN)
})

test('avisa una sola vez, después de responder, aunque se envíe dos veces a la vez', async () => {
  const correo = vi.spyOn(payload, 'sendEmail').mockResolvedValue(undefined)
  expect(await Promise.all([enviar(formulario()), enviar(formulario())])).toEqual([
    { resultado: 'recibida' },
    { resultado: 'recibida' },
  ])
  expect(await cuantas()).toBe(1)
  expect(correo).not.toHaveBeenCalled()
  expect(alResponder).toHaveLength(1)
  await alResponder[0]()
  expect(correo).toHaveBeenCalledOnce()
})

test('el mismo idEnvio con otra hija es otra solicitud', async () => {
  await enviar(formulario())
  expect(await enviar(formulario({ nombre: 'Segunda Apellidez' }))).toEqual({
    resultado: 'recibida',
  })
  expect(await cuantas()).toBe(2)
})

test('no guarda ni avisa con la trampa rellena o un idEnvio con otra forma', async () => {
  expect(await enviar(formulario({ sitioWeb: 'https://example.com' }))).toEqual({
    resultado: 'recibida',
  })
  for (const idEnvio of ['', 'x', `${ID}0`, `${ID}\n`, 'a'.repeat(5000)]) {
    expect(await enviar(formulario({ idEnvio })), idEnvio.slice(0, 50)).toEqual({
      resultado: 'fallo',
    })
  }
  expect(await enviar('no es un formulario' as never)).toEqual({ resultado: 'fallo' })
  expect(await cuantas()).toBe(0)
  expect(alResponder).toHaveLength(0)
})

test('si falla la base, responde sin lanzar y sin escribir los datos', async () => {
  for (const tabla of ['solicitudes', 'paginas']) {
    await payload.db.pool.query(`alter table ${tabla} rename to rota`)
    try {
      expect(await enviar(formulario()), tabla).toEqual({ resultado: 'fallo' })
    } finally {
      await payload.db.pool.query(`alter table rota rename to ${tabla}`)
    }
    expect(escrito).toContain('No se pudo recibir una solicitud')
    escrito = escrito.replaceAll('No se pudo recibir una solicitud', '')
  }
})

test('solo sin JavaScript vuelve lo escrito, y nunca si se ha recibido', async () => {
  const malo = { iban: 'ES00 1234', sobra: 'nada' }
  expect(Object.keys(await enviar(formulario(malo)))).toEqual(['errores'])
  const estado = await enviarSinJavaScript({}, formulario(malo))
  const { idEnvio, ...escritos } = RELLENO
  expect(estado.valores).toEqual({ ...escritos, iban: 'ES00 1234' })
  expect(estado.idEnvio).toBe(idEnvio)
  expect(await enviarSinJavaScript({}, formulario())).toEqual({ resultado: 'recibida' })
})

test.each(['hazte-socia', 'privacidad'])(
  'sin la página «%s» publicada, el formulario está cerrado',
  async (slug) => {
    await poner(slug, 'draft')
    try {
      expect(await enviar(formulario())).toEqual({ resultado: 'cerrado' })
      expect(await cuantas()).toBe(0)
      expect(alResponder).toHaveLength(0)
    } finally {
      await poner(slug, 'published')
    }
    expect(await enviar(formulario())).toEqual({ resultado: 'recibida' })
  },
)
