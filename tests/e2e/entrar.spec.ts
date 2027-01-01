import config from '@payload-config'
import { expect, type Page, test } from '@playwright/test'
import { getPayload, type Payload } from 'payload'

import { resolverEntrada } from '../../src/acceso/entrar'
import { crearAna, entrarComo } from './entrarComo'

let payload: Payload

test.beforeAll(async () => {
  payload = await getPayload({ config })
  await crearAna(payload)
})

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

// Next tiene otro `alert` propio, vacío.
const avisoDeAcceso = (page: Page) => page.getByRole('alert').filter({ hasText: 'acceso' })

// Mide lo que se pinta: que el texto exista no basta, antes salía en gris y a 12 px.
const contraste = (page: Page) =>
  avisoDeAcceso(page).evaluate((aviso) => {
    const lienzo = document.createElement('canvas').getContext('2d', { willReadFrequently: true })!
    const luz = (color: string) => {
      lienzo.fillStyle = color
      lienzo.fillRect(0, 0, 1, 1)
      const [r, g, b] = [...lienzo.getImageData(0, 0, 1, 1).data].map((n) => {
        const c = n / 255
        return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4
      })
      return 0.2126 * r + 0.7152 * g + 0.0722 * b
    }
    const entre = (uno: string, otro: string) => {
      const [a, b] = [luz(uno), luz(otro)].sort((x, y) => y - x)
      return (a + 0.05) / (b + 0.05)
    }
    const { backgroundColor: fondo, borderTopColor: borde } = getComputedStyle(aviso)
    let detras = aviso.parentElement!
    while (getComputedStyle(detras).backgroundColor === 'rgba(0, 0, 0, 0)') {
      detras = detras.parentElement!
    }
    const pagina = getComputedStyle(detras).backgroundColor
    return {
      fondoDistinto: fondo !== pagina && fondo !== 'rgba(0, 0, 0, 0)',
      borde: Math.min(entre(borde, pagina), entre(borde, fondo)),
      grosor: parseFloat(getComputedStyle(aviso).borderTopWidth),
      textos: [...aviso.querySelectorAll('p')].map((p) => ({
        letra: parseFloat(getComputedStyle(p).fontSize),
        contraste: entre(getComputedStyle(p).color, fondo),
      })),
    }
  })

for (const tema of ['light', 'dark']) {
  for (const width of [375, 1000]) {
    test(`quien no tiene acceso ve qué hacer, a ${width} px (${tema})`, async ({
      context,
      page,
    }) => {
      await context.addCookies([{ name: 'payload-theme', value: tema, url: process.env.URL_WEB! }])
      await page.setViewportSize({ width, height: 700 })
      await page.goto('/panel/login?error=sin-acceso')
      await expect(page.locator('html')).toHaveAttribute('data-theme', tema)
      const aviso = avisoDeAcceso(page)
      await expect(aviso).toContainText('Esta cuenta no tiene acceso. Pídelo al club')
      await expect(aviso).toContainText('vuelve a pulsar «Entrar con Google» y elige otra')

      const visto = await contraste(page)
      expect(visto.fondoDistinto).toBe(true)
      expect(visto.grosor).toBeGreaterThanOrEqual(2)
      expect(visto.borde).toBeGreaterThanOrEqual(3)
      expect(visto.textos).toHaveLength(2)
      for (const texto of visto.textos) {
        expect(texto.letra).toBeGreaterThanOrEqual(16)
        expect(texto.contraste).toBeGreaterThanOrEqual(4.5)
      }

      const [caja, boton] = [
        (await aviso.boundingBox())!,
        (await page.getByRole('link', { name: 'Entrar con Google' }).boundingBox())!,
      ]
      const centro = ({ x, width }: { x: number; width: number }) => x + width / 2
      expect(caja.y + caja.height).toBeLessThanOrEqual(boton.y)
      expect(Math.abs(centro(caja) - centro(boton))).toBeLessThanOrEqual(1)
      expect(Math.abs(centro(caja) - width / 2)).toBeLessThanOrEqual(10)
      expect(boton.y + boton.height).toBeLessThanOrEqual(700)
      expect(caja.x).toBeGreaterThanOrEqual(0)
      expect(caja.x + caja.width).toBeLessThanOrEqual(width)
    })
  }
}

test('sin error no hay aviso', async ({ page }) => {
  await page.goto('/panel/login')
  await expect(page.getByRole('link', { name: 'Entrar con Google' })).toBeVisible()
  await expect(avisoDeAcceso(page)).toHaveCount(0)
})

test('la cuenta del Naira ve el panel, añade a una persona y, al salir, se le vuelve a pedir entrada', async ({
  page,
  context,
}) => {
  await entrarComo(payload, context, 'naira@example.com')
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
  await entrarComo(payload, context, 'ana@example.com')
  await page.goto('/panel')
  await expect(page).toHaveURL(/\/panel$/)
  await expect(page.getByRole('link', { name: 'Entrar con Google' })).toHaveCount(0)
  await expect(page.locator('a[href*="/collections/personas"]')).toHaveCount(0)
  await page.goto('/panel/collections/personas')
  await expect(page.getByText('No se encontró nada')).toBeVisible()
})

test('la cuenta de administración ve «Personas» y «Solicitudes», como la del Naira', async ({
  page,
  context,
}) => {
  const menu = async (correo: string) => {
    await entrarComo(payload, context, correo)
    await page.goto('/panel')
    const enlaces = page.locator('nav a[href*="/collections/"], nav a[href*="/globals/"]')
    await expect(enlaces.first()).toBeAttached()
    return enlaces.evaluateAll((todos) => todos.map((a) => a.getAttribute('href')))
  }
  const delNaira = await menu('naira@example.com')
  expect(delNaira).toEqual(
    expect.arrayContaining(['/panel/collections/personas', '/panel/collections/solicitudes']),
  )
  expect(await menu('admin@example.com')).toEqual(delNaira)
  await page.goto('/panel/collections/personas')
  await expect(page.getByRole('link', { name: 'Club Naira' })).toBeVisible()
  expect(await menu('ana@example.com')).not.toContain('/panel/collections/solicitudes')
})

test('«Nueva noticia» abre un borrador ya guardado', async ({ page, context }) => {
  await entrarComo(payload, context, 'ana@example.com')
  await page.goto('/panel/collections/noticias/create')
  await expect(page).toHaveURL(/\/noticias\/\d+/)
  await expect(page.locator('#field-titulo')).toBeVisible()
})
