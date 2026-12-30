import { expect, test } from '@playwright/test'

test('la portada responde', async ({ request }) => {
  expect((await request.get('/')).status()).toBe(200)
})

test('el panel está en /panel y en español', async ({ request }) => {
  const respuesta = await request.get('/panel', { headers: { 'accept-language': 'en' } })
  expect(respuesta.status()).toBe(200)
  const html = await respuesta.text()
  expect(html).toContain('lang="es"')
  expect(html).toContain('Panel del Naira')
})

test('/admin no existe', async ({ request }) => {
  expect((await request.get('/admin')).status()).toBe(404)
})

test('mientras la web no sea pública, los buscadores no entran', async ({ request }) => {
  for (const ruta of ['/', '/noticias', '/panel', '/vista-previa']) {
    expect((await request.get(ruta)).headers()['x-robots-tag'], ruta).toBe('noindex')
  }
  expect(await (await request.get('/robots.txt')).text()).toContain('Disallow: /\n')
})
