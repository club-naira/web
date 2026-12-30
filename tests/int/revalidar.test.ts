import { revalidatePath } from 'next/cache.js'
import type { Payload } from 'payload'
import { beforeAll, expect, test, vi } from 'vitest'

import { crearCookieSesion } from '@/acceso/sesion'
import { revalidarWeb } from '@/web/revalidar'

import { foto } from '../fixtures/imagenes'
import { pedirApi, prepararPayload } from './preparar'

vi.mock('next/cache.js', () => ({ revalidatePath: vi.fn() }))

test('renueva la web, salvo que se pida que no', () => {
  revalidarWeb({ context: { sinRevalidar: true } })
  expect(revalidatePath).not.toHaveBeenCalled()
  revalidarWeb({ context: {} })
  expect(revalidatePath).toHaveBeenCalledWith('/', 'layout')
})

test('calla cuando Next no deja renovar, pero no otros errores', () => {
  const falla = (mensaje: string) =>
    vi.mocked(revalidatePath).mockImplementationOnce(() => {
      throw new Error(mensaje)
    })
  falla('Route "/panel": `revalidatePath /` can\'t be called during render.')
  expect(() => revalidarWeb({ context: {} })).not.toThrow()
  falla('Invariant: static generation store missing in revalidatePath /')
  expect(() => revalidarWeb({ context: {} })).not.toThrow()
  falla('otra cosa')
  expect(() => revalidarWeb({ context: {} })).toThrow('otra cosa')
})

let payload: Payload
let cookie: string

beforeAll(async () => {
  payload = await prepararPayload()
  const ana = await payload.create({
    collection: 'personas',
    data: { nombre: 'Ana', email: 'ana@example.com' },
  })
  cookie = await crearCookieSesion(payload, ana)
})

// Pide por la API, como el panel, y dice si se ha renovado la web.
async function pedir(metodo: string, ruta: string, datos?: unknown, archivo?: { datos: Buffer }) {
  vi.mocked(revalidatePath).mockClear()
  const { estado, cuerpo } = await pedirApi(metodo, ruta, { cookie, datos, archivo })
  expect(estado, JSON.stringify(cuerpo)).toBeLessThan(300)
  return { doc: cuerpo.doc, renueva: vi.mocked(revalidatePath).mock.calls.length > 0 }
}

const texto = {
  root: {
    type: 'root',
    version: 1,
    direction: null,
    format: '' as const,
    indent: 0,
    children: [
      { type: 'paragraph', version: 1, children: [{ type: 'text', version: 1, text: 'Hola' }] },
    ],
  },
}

test('guardar un borrador no renueva la web; publicar, despublicar y la papelera sí', async () => {
  const nueva = await pedir('POST', '/noticias?draft=true', { titulo: 'Excursión' })
  expect(nueva.renueva).toBe(false)
  const ruta = `/noticias/${nueva.doc.id}`
  const autoguardado = () =>
    pedir('PATCH', `${ruta}?draft=true&autosave=true`, { titulo: 'Otra', _status: 'draft' })

  expect((await autoguardado()).renueva).toBe(false)
  expect((await pedir('PATCH', ruta, { texto, _status: 'published' })).renueva).toBe(true)
  expect((await autoguardado()).renueva).toBe(false)
  // Con cambios pendientes, despublicar va de borrador a borrador y aun así cambia la web.
  expect((await pedir('PATCH', ruta, { _status: 'draft' })).renueva).toBe(true)
  expect((await pedir('PATCH', `${ruta}?draft=true`, { _status: 'published' })).renueva).toBe(true)
  await autoguardado()
  expect((await pedir('PATCH', ruta, { deletedAt: new Date().toISOString() })).renueva).toBe(true)
  const recuperada = await pedir('PATCH', `${ruta}?trash=true`, {
    deletedAt: null,
    _status: 'published',
  })
  expect(recuperada.renueva).toBe(true)
  expect((await pedir('DELETE', ruta)).renueva).toBe(true)
})

test('subir una foto no renueva la web; cambiar su texto y borrarla sí', async () => {
  const subida = await pedir('POST', '/fotos', {}, { datos: await foto(900, 600) })
  expect(subida.renueva).toBe(false)
  const ruta = `/fotos/${subida.doc.id}`
  expect((await pedir('PATCH', ruta, { alt: 'Un mural' })).renueva).toBe(true)
  expect((await pedir('DELETE', ruta)).renueva).toBe(true)
})
