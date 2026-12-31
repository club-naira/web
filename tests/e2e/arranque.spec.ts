import { spawn } from 'node:child_process'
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

test('la tarea diaria no responde a cualquiera', async ({ request }) => {
  const respuesta = await request.get('/cron/diario')
  expect(respuesta.status()).toBe(401)
  expect(respuesta.headers()['cache-control']).toBe('no-store')
})

test('mientras la web no sea pública, los buscadores no entran', async ({ request }) => {
  for (const ruta of ['/', '/noticias', '/panel', '/vista-previa']) {
    expect((await request.get(ruta)).headers()['x-robots-tag'], ruta).toBe('noindex')
  }
  expect(await (await request.get('/robots.txt')).text()).toContain('Disallow: /\n')
})

test('una dirección que no existe responde en español y con el menú', async ({ page }) => {
  for (const ruta of ['/foo/bar', '/wp-content/uploads/a.pdf']) {
    expect((await page.goto(ruta))!.status(), ruta).toBe(404)
    await expect(page.locator('html')).toHaveAttribute('lang', 'es')
    await expect(page.getByRole('heading', { level: 1 })).toHaveText('Página no encontrada')
    await expect(page.getByRole('navigation', { name: 'Principal' })).toBeVisible()
  }
})

test('el panel y la API siguen dando sus propios errores', async ({ request }) => {
  const api = await request.get('/api/no-existe/nada')
  expect(api.status()).toBe(404)
  expect(api.headers()['content-type']).toContain('application/json')
  expect(await (await request.get('/panel/no-existe')).text()).not.toContain('Ir al inicio')
})

test('si falla la base, la página de error sale en español', async ({ page }) => {
  const url = 'http://localhost:3101'
  const servidor = spawn(
    process.execPath,
    ['node_modules/next/dist/bin/next', 'start', '--port', '3101'],
    {
      env: { ...process.env, DATABASE_URL: 'postgres://naira:naira@127.0.0.1:1/naira_test' },
      stdio: 'ignore',
    },
  )
  try {
    await expect(async () => {
      expect((await page.request.get(`${url}/robots.txt`)).status()).toBe(200)
    }).toPass()
    // Una dirección sin página guardada obliga a consultar la base.
    expect((await page.goto(`${url}/noticias/sin-base-${Date.now()}`))!.status()).toBe(500)
    await expect(page.getByRole('heading', { level: 1 })).toHaveText('Algo ha fallado')
    await expect(page.locator('html')).toHaveAttribute('lang', 'es')
    await expect(page.getByRole('link', { name: 'Volver a intentarlo' })).toHaveAttribute(
      'href',
      '',
    )
    await expect(page.getByRole('link', { name: 'Ir al inicio' })).toHaveAttribute('href', '/')
  } finally {
    servidor.kill()
  }
})
