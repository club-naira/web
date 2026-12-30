import { afterEach, expect, test, vi } from 'vitest'

import robots from '@/app/robots'
import { fechaLarga } from '@/web/fechas'

import nextConfig from '../../next.config'

afterEach(() => vi.unstubAllEnvs())

test('la fecha es la del día en Canarias', () => {
  expect(fechaLarga('2026-12-28T23:30:00.000Z')).toBe('28 de diciembre de 2026')
  expect(fechaLarga('2026-07-01T23:30:00.000Z')).toBe('2 de julio de 2026')
})

test('los buscadores solo entran con SITIO_PUBLICO=1, y nunca al panel', () => {
  for (const valor of ['', 'true', '0']) {
    vi.stubEnv('SITIO_PUBLICO', valor)
    expect(robots().rules).toEqual({ userAgent: '*', disallow: '/' })
  }
  vi.stubEnv('SITIO_PUBLICO', '1')
  expect(robots().rules).toEqual({
    userAgent: '*',
    allow: '/',
    disallow: ['/panel', '/vista-previa'],
  })
})

test('la cabecera noindex cubre toda la web hasta abrirla, y siempre el panel', async () => {
  const cerradas = async () =>
    (await nextConfig.headers!())
      .filter(({ headers }) => headers.some(({ key }) => key === 'X-Robots-Tag'))
      .map(({ source }) => source)
  expect(await cerradas()).toEqual(['/:ruta*'])
  vi.stubEnv('SITIO_PUBLICO', '1')
  expect(await cerradas()).toEqual(['/panel/:ruta*', '/vista-previa'])
})
