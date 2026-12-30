import config from '@payload-config'
import { type BrowserContext, expect, test } from '@playwright/test'
import { getPayload, type Payload } from 'payload'

import { resolverEntrada } from '../../src/acceso/entrar'
import { crearCookieSesion } from '../../src/acceso/sesion'

let payload: Payload

test.beforeAll(async () => {
  payload = await getPayload({ config })
  await payload.delete({ collection: 'personas', where: { email: { equals: 'ana@example.com' } } })
  await payload.create({
    collection: 'personas',
    data: { nombre: 'Ana', email: 'ana@example.com' },
  })
})

test.afterAll(async () => {
  await payload.destroy()
})

async function entrarComo(context: BrowserContext, correo: string) {
  const persona = await resolverEntrada(payload, { correo, verificado: true })
  const [nombre, valor] = (await crearCookieSesion(payload, persona!)).split(';')[0].split('=')
  await context.addCookies([
    { name: nombre, value: valor, url: process.env.URL_WEB!, httpOnly: true, sameSite: 'Lax' },
  ])
}

test('el botón lleva a Google con el retorno esperado', async ({ page }) => {
  let destino = ''
  await page.route('**/acceso/google', async (ruta) => {
    const respuesta = await ruta.fetch({ maxRedirects: 0 })
    destino = respuesta.headers().location
    await ruta.fulfill({ body: 'Fuera del panel' })
  })
  await page.goto('/panel')
  await expect(page).toHaveURL(/\/panel\/login/)
  await expect(page.locator('input[type=password]')).toHaveCount(0)
  await page.getByRole('link', { name: 'Entrar con Google' }).click()
  await expect(page.getByText('Fuera del panel')).toBeVisible()
  const { origin, searchParams: parametros } = new URL(destino)
  expect(origin).toBe('https://accounts.google.com')
  expect(parametros.get('redirect_uri')).toBe(`${process.env.URL_WEB}/acceso/google/retorno`)
  expect(parametros.get('client_id')).toBe('cliente-de-pruebas')
})

test('quien no tiene acceso lee qué hacer', async ({ page }) => {
  await page.goto('/panel/login?error=sin-acceso')
  await expect(page.getByText('Esta cuenta no tiene acceso. Pídelo al club')).toBeVisible()
  await expect(page.getByRole('link', { name: 'Entrar con Google' })).toBeVisible()
})

test('la cuenta del Naira ve el panel, añade a una persona y, al salir, se le vuelve a pedir entrada', async ({
  page,
  context,
}) => {
  await entrarComo(context, 'naira@example.com')
  await page.goto('/panel/collections/personas/create')
  await page.getByLabel('Nombre').fill('Berta')
  const correo = `berta${Date.now()}@example.com`
  await page.getByLabel('Correo de Google').fill(correo)
  await page.getByRole('button', { name: 'Guardar' }).click()
  await expect(page).toHaveURL(/\/personas\/\d+/)
  expect(await resolverEntrada(payload, { correo, verificado: true })).not.toBeNull()

  await page.goto('/panel/logout')
  await expect(page).toHaveURL(/\/panel\/login/)
  await expect(page.getByRole('link', { name: 'Entrar con Google' })).toBeVisible()
  await page.goto('/panel')
  await expect(page).toHaveURL(/\/panel\/login/)
})

test('una persona normal ve el panel sin «Personas»', async ({ page, context }) => {
  await entrarComo(context, 'ana@example.com')
  await page.goto('/panel')
  await expect(page).toHaveURL(/\/panel$/)
  await expect(page.getByRole('link', { name: 'Entrar con Google' })).toHaveCount(0)
  await expect(page.locator('a[href*="/collections/personas"]')).toHaveCount(0)
  await page.goto('/panel/collections/personas')
  await expect(page.getByText('No se encontró nada')).toBeVisible()
})

test('«Nueva noticia» abre un borrador ya guardado', async ({ page, context }) => {
  await entrarComo(context, 'ana@example.com')
  await page.goto('/panel/collections/noticias/create')
  await expect(page).toHaveURL(/\/noticias\/\d+/)
  await expect(page.locator('#field-titulo')).toBeVisible()
})
