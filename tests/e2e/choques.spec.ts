import config from '@payload-config'
import { type Browser, expect, type Page, test } from '@playwright/test'
import { getPayload, type Payload } from 'payload'

import { crearAna, entrarComo } from './entrarComo'

const MOVIL = { width: 375, height: 812 }
test.use({ viewport: MOVIL, hasTouch: true })

let payload: Payload
const creadas: number[] = []

test.beforeAll(async () => {
  payload = await getPayload({ config })
  await crearAna(payload)
  await payload.delete({ collection: 'personas', where: { email: { equals: 'eva@example.com' } } })
  await payload.create({
    collection: 'personas',
    data: { nombre: 'Eva', email: 'eva@example.com' },
  })
})

test.afterAll(async () => {
  await payload.delete({ collection: 'noticias', where: { id: { in: creadas } } })
  await payload.delete({ collection: 'personas', where: { email: { equals: 'eva@example.com' } } })
})

test.beforeEach(({ context }) => entrarComo(payload, context, 'ana@example.com'))
test.afterEach(({ page }) => page.unrouteAll({ behavior: 'ignoreErrors' }))

const aviso = (page: Page) => page.locator('.aviso-de-choque')
const sinDesbordar = (page: Page) =>
  page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)

async function noticia(_status: 'draft' | 'published') {
  const { id } = await payload.create({
    collection: 'noticias',
    data: {
      titulo: 'Excursión',
      fecha: '2026-12-30',
      texto: {
        root: {
          type: 'root',
          format: '',
          indent: 0,
          version: 1,
          direction: null,
          children: [
            { type: 'paragraph', version: 1, children: [{ type: 'text', text: 'x', version: 1 }] },
          ],
        },
      },
      _status,
    },
    draft: _status === 'draft',
    context: { sinRevalidar: true },
  })
  creadas.push(id)
  return id
}

const tituloGuardado = async (id: number, draft = true) =>
  (await payload.findByID({ collection: 'noticias', id, draft, depth: 0 })).titulo

async function abrir(page: Page, ruta: string) {
  await page.goto(`/panel${ruta}`)
  await expect(page.locator('.doc-controls')).toBeVisible()
  await page.waitForLoadState('networkidle')
}

async function abrirComoEva(browser: Browser, ruta: string) {
  const context = await browser.newContext({ viewport: MOVIL })
  await entrarComo(payload, context, 'eva@example.com')
  const page = await context.newPage()
  await abrir(page, ruta)
  return page
}

async function enOtroNavegador(
  browser: Browser,
  ruta: string,
  hacer: (page: Page) => Promise<void>,
) {
  const page = await abrirComoEva(browser, ruta)
  await hacer(page)
  await expect(aviso(page)).toHaveCount(0)
  await page.context().close()
}

const sinMensajes = async (page: Page) => {
  await expect(aviso(page)).toHaveCount(0)
  await expect(page.locator('dialog[open], [data-sonner-toast][data-type=error]')).toHaveCount(0)
}

test('en un borrador, lo que otra persona ha guardado no se pisa y lo mío sigue en pantalla', async ({
  page,
  browser,
}) => {
  const id = await noticia('draft')
  const ruta = `/collections/noticias/${id}`
  await abrir(page, ruta)
  await enOtroNavegador(browser, ruta, async (eva) => {
    await eva.locator('#field-titulo').fill('De Eva')
    await expect.poll(() => tituloGuardado(id)).toBe('De Eva')
  })
  await page.locator('#field-titulo').fill('De Ana')
  await expect(aviso(page)).toBeVisible()
  await expect(aviso(page)).toContainText('Alguien ha cambiado esto')
  await page.locator('#field-titulo').pressSequentially(', y sigo')
  await page.waitForTimeout(2000)
  await expect(aviso(page)).toBeVisible()
  await expect(page.locator('#field-titulo')).toHaveValue('De Ana, y sigo')
  expect(await tituloGuardado(id)).toBe('De Eva')
  expect(await sinDesbordar(page)).toBe(true)

  page.on('dialog', (dialogo) => dialogo.accept())
  await page.getByRole('button', { name: 'Volver a cargar la página' }).click()
  await expect(page.locator('#field-titulo')).toHaveValue('De Eva')
  await page.waitForLoadState('networkidle')
  await page.locator('#field-titulo').fill('De las dos')
  await expect.poll(() => tituloGuardado(id)).toBe('De las dos')
  await expect(aviso(page)).toHaveCount(0)
})

test('en un borrador, a quien tiene lo bueno no le molesta el rechazo de la otra', async ({
  page,
  browser,
}) => {
  const id = await noticia('draft')
  const ruta = `/collections/noticias/${id}`
  const titulo = (de: Page) => de.locator('#field-titulo')
  await abrir(page, ruta)
  const eva = await abrirComoEva(browser, ruta)
  await titulo(eva).fill('De Eva')
  await expect.poll(() => tituloGuardado(id)).toBe('De Eva')

  await titulo(page).fill('De Ana')
  await expect(aviso(page)).toBeVisible()

  let escrito = 'De Eva'
  for (const trozo of [', y sigo', ', y sigo más']) {
    await titulo(eva).press('End')
    await titulo(eva).pressSequentially(trozo)
    escrito += trozo
    await expect.poll(() => tituloGuardado(id)).toBe(escrito)
    await sinMensajes(eva)
  }
  await expect(titulo(eva)).toHaveValue(escrito)
  await eva.context().close()
})

test('«Publicar» tampoco pisa lo que otra persona acaba de publicar', async ({ page, browser }) => {
  const id = await noticia('published')
  const ruta = `/collections/noticias/${id}`
  await abrir(page, ruta)
  await enOtroNavegador(browser, ruta, async (eva) => {
    await eva.locator('#field-titulo').fill('De Eva')
    await eva.getByRole('button', { name: /Publicar/ }).click()
    await expect.poll(() => tituloGuardado(id, false)).toBe('De Eva')
  })
  // Sin esperar al autoguardado, que también avisaría.
  await page.route(/autosave=true/, (r) => r.abort())
  await page.locator('#field-titulo').fill('De Ana')
  await page.getByRole('button', { name: /Publicar/ }).click()
  await expect(page.getByText('No se ha guardado: esto ha cambiado')).toBeVisible()
  await expect(aviso(page)).toBeVisible()
  await expect(page.locator('#field-titulo')).toHaveValue('De Ana')
  expect(await tituloGuardado(id, false)).toBe('De Eva')
})

test.describe('en la portada', () => {
  const frase = async () => (await payload.findGlobal({ slug: 'portada', depth: 0 })).frase
  const campo = (page: Page) => page.locator('#field-frase')
  const guardar = (page: Page) => page.getByRole('button', { name: 'Guardar' }).click()
  const deEva = (browser: Browser) =>
    enOtroNavegador(browser, '/globals/portada', async (eva) => {
      await campo(eva).fill('De Eva')
      await guardar(eva)
      await expect.poll(frase).toBe('De Eva')
    })

  test.beforeEach(async ({ page }) => {
    await payload.updateGlobal({
      slug: 'portada',
      data: { frase: 'La de antes' },
      context: { sinRevalidar: true },
    })
    await abrir(page, '/globals/portada')
  })

  test('«Guardar» tampoco pisa lo de otra, y lo mío sigue en pantalla', async ({
    page,
    browser,
  }) => {
    // Payload solo mira si hay cambios al empezar a escribir: esto es después.
    const revisado = page.waitForResponse((r) => r.request().method() === 'POST')
    await campo(page).fill('De')
    await revisado
    await deEva(browser)
    await campo(page).fill('De Ana')
    await guardar(page)
    await expect(aviso(page)).toBeVisible()
    await expect(campo(page)).toHaveValue('De Ana')
    expect(await frase()).toBe('De Eva')
    expect(await sinDesbordar(page)).toBe(true)

    page.on('dialog', (dialogo) => dialogo.accept())
    await page.getByRole('button', { name: 'Volver a cargar la página' }).click()
    await expect(campo(page)).toHaveValue('De Eva')
    await page.waitForLoadState('networkidle')
    for (const texto of ['De las dos', 'De las dos, otra vez']) {
      await campo(page).fill(texto)
      await guardar(page)
      await expect.poll(frase).toBe(texto)
    }
    await expect(aviso(page)).toHaveCount(0)
  })

  test('a quien tiene lo bueno no le molesta el rechazo de la otra', async ({ page, browser }) => {
    const revisado = page.waitForResponse((r) => r.request().method() === 'POST')
    await campo(page).fill('De')
    await revisado
    const eva = await abrirComoEva(browser, '/globals/portada')
    await campo(eva).fill('De Eva')
    await guardar(eva)
    await expect.poll(frase).toBe('De Eva')

    await campo(page).fill('De Ana')
    await guardar(page)
    await expect(aviso(page)).toBeVisible()

    for (const texto of ['De Eva, y sigo', 'De Eva, y sigo más']) {
      await campo(eva).fill(texto)
      await guardar(eva)
      await expect.poll(frase).toBe(texto)
      await sinMensajes(eva)
    }
    await expect(campo(eva)).toHaveValue('De Eva, y sigo más')
    await eva.context().close()
  })

  test('si ya había cambiado al empezar a escribir, Payload hace recargar y se puede seguir', async ({
    page,
    browser,
  }) => {
    await deEva(browser)
    await campo(page).fill('De Ana')
    await page.getByRole('button', { name: 'Recargar documento' }).click()
    await expect(campo(page)).toHaveValue('De Eva')
    await page.waitForLoadState('networkidle')
    await campo(page).fill('De las dos')
    await guardar(page)
    await expect.poll(frase).toBe('De las dos')
    await expect(aviso(page)).toHaveCount(0)
  })
})

test('escribir deprisa con autoguardados lentos no avisa de nada', async ({ page }) => {
  test.setTimeout(60_000)
  await page.goto('/panel/collections/noticias/create')
  await expect(page).toHaveURL(/\/noticias\/\d+/)
  const id = Number(page.url().match(/noticias\/(\d+)/)![1])
  creadas.push(id)
  let n = 0
  await page.route(/autosave=true/, async (ruta) => {
    // Unas tardan en salir y otras en volver; una se pierde ya guardada.
    const turno = n++ % 3
    if (turno === 0) await new Promise((listo) => setTimeout(listo, 2500))
    const respuesta = await ruta.fetch()
    if (turno === 2) return ruta.abort()
    if (turno === 1) await new Promise((listo) => setTimeout(listo, 2500))
    await ruta.fulfill({ response: respuesta })
  })
  // Hasta que el formulario está listo el campo está desactivado, y `pressSequentially` no espera.
  await expect(page.locator('#field-titulo')).toBeEditable()
  // Payload autoguarda tras dos segundos sin cambios.
  let frase = ''
  for (const trozo of [
    'Una noticia',
    ' que se escribe',
    ' a tirones',
    ' y sin parar',
    ' a mirar',
  ]) {
    await page.locator('#field-titulo').pressSequentially(trozo, { delay: 60 })
    frase += trozo
    await page.waitForTimeout(2100)
  }
  await expect.poll(() => tituloGuardado(id), { timeout: 15_000 }).toBe(frase)
  await page.locator('#field-titulo').pressSequentially('.')
  await expect.poll(() => tituloGuardado(id), { timeout: 15_000 }).toBe(`${frase}.`)
  expect(n).toBeGreaterThan(3)
  await expect(aviso(page)).toHaveCount(0)
})

test('después de despublicar, restaurar o volver a lo publicado se sigue escribiendo', async ({
  page,
}) => {
  const id = await noticia('published')
  const titulo = page.locator('#field-titulo')
  const escribir = async (texto: string) => {
    await page.waitForLoadState('networkidle')
    await titulo.fill(texto)
    await expect.poll(() => tituloGuardado(id)).toBe(texto)
    await expect(aviso(page)).toHaveCount(0)
  }
  await abrir(page, `/collections/noticias/${id}`)
  await escribir('Cambio a medias')

  await page.locator('#action-revert-to-published').click()
  await page.getByRole('button', { name: 'Confirmar' }).click()
  await expect(titulo).toHaveValue('Excursión')
  await escribir('Otro cambio')

  await page.locator('.doc-controls__popup button').first().click()
  await page.locator('#action-unpublish').click()
  await page.getByRole('button', { name: 'Confirmar' }).click()
  await expect.poll(() => tituloGuardado(id, false)).toBe('Otro cambio')
  await expect(titulo).toHaveValue('Otro cambio')
  await escribir('Después de despublicar')

  const { docs } = await payload.findVersions({
    collection: 'noticias',
    where: { parent: { equals: id }, 'version.titulo': { equals: 'Excursión' } },
    limit: 1,
  })
  await page.goto(`/panel/collections/noticias/${id}/versions/${docs[0].id}`)
  await page
    .getByRole('button', { name: /Restaurar/ })
    .first()
    .click()
  await page.getByRole('button', { name: 'Confirmar' }).click()
  await expect(titulo).toHaveValue('Excursión')
  await escribir('Después de restaurar')
})
