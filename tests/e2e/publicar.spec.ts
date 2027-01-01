import config from '@payload-config'
import { type APIRequestContext, expect, type Page, test } from '@playwright/test'
import { getPayload, type Payload } from 'payload'

import { foto, pdf } from '../fixtures/imagenes'
import { crearAna, entrarComo } from './entrarComo'

test.use({ viewport: { width: 375, height: 812 }, hasTouch: true })

let payload: Payload
const marca = Date.now()
const creadas: { coleccion: 'actividades' | 'noticias'; id: number }[] = []

test.beforeAll(async () => {
  payload = await getPayload({ config })
  await crearAna(payload)
})

test.afterAll(async () => {
  for (const { coleccion, id } of creadas) {
    await payload.delete({ collection: coleccion, where: { id: { equals: id } }, trash: true })
  }
  await payload.delete({ collection: 'fotos', where: { id: { exists: true } } })
})

test.beforeEach(({ context }) => entrarComo(payload, context, 'ana@example.com'))

const parrafo = (frase: string) => ({
  root: {
    type: 'root',
    version: 1,
    direction: null,
    format: '',
    indent: 0,
    children: [
      {
        type: 'paragraph',
        version: 1,
        children: [{ type: 'text', version: 1, text: frase, format: 0 }],
      },
    ],
  },
})

// Todo cambio va por la API del servidor, como en el panel: así se renueva la web.
async function api(request: APIRequestContext, metodo: string, ruta: string, data?: unknown) {
  const respuesta = await request.fetch(`/api${ruta}`, {
    method: metodo,
    data,
    headers: { Origin: process.env.URL_WEB! },
  })
  const cuerpo = await respuesta.json()
  expect(respuesta.ok(), JSON.stringify(cuerpo)).toBe(true)
  return cuerpo
}

async function publicar(request: APIRequestContext, titulo: string, mas: object = {}) {
  const { doc } = await api(request, 'POST', '/noticias', {
    titulo,
    texto: parrafo('Un texto inventado.'),
    _status: 'published',
    ...mas,
  })
  creadas.push({ coleccion: 'noticias', id: doc.id })
  return { id: doc.id as number, ruta: `/noticias/${doc.slug}` }
}

const autoguardar = (request: APIRequestContext, id: number, titulo: string) =>
  api(request, 'PATCH', `/noticias/${id}?draft=true&autosave=true`, {
    titulo,
    _status: 'draft',
  })

const h1 = (page: Page) => page.getByRole('heading', { level: 1 })

async function seVe(page: Page, ruta: string, titulo: string) {
  expect((await page.goto(ruta))!.status()).toBe(200)
  await expect(h1(page)).toHaveText(titulo)
}

const noExiste = async (page: Page, ruta: string) =>
  expect((await page.goto(ruta))!.status()).toBe(404)

const sinDesbordar = (page: Page) =>
  page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)

test('sin datos rellenos, todas las páginas responden', async ({ page }) => {
  await payload.db.pool.query('truncate datos_club, portada, horarios cascade')
  // Cualquier publicación renueva la web.
  await publicar(page.request, `Aviso ${marca}`)
  for (const ruta of ['/', '/noticias', '/actividades', '/horarios', '/contacto']) {
    expect((await page.goto(ruta))!.status(), ruta).toBe(200)
    await expect(h1(page)).toHaveCount(1)
    await expect(page.locator('a[href="tel:"], a[href="mailto:"]')).toHaveCount(0)
    await expect(page.locator('body')).not.toContainText(/undefined|null|NaN/)
    expect(await sinDesbordar(page), ruta).toBe(true)
  }
  await page.goto('/horarios')
  await expect(page.getByText('Pregúntanos')).toHaveCount(4)
  await noExiste(page, '/hazte-socia-no')
  await noExiste(page, '/noticias/no-existe')
})

test('publicar una noticia con seis fotos y verla en la web', async ({ page }) => {
  const titulo = `Torrijas ${marca}`
  // Deja la lista ya generada, para comprobar que se renueva.
  await page.goto('/noticias')
  await expect(page.getByRole('link', { name: titulo })).toHaveCount(0)

  await page.goto('/panel/collections/noticias/create')
  await expect(page).toHaveURL(/\/noticias\/\d+/)
  creadas.push({ coleccion: 'noticias', id: Number(page.url().match(/noticias\/(\d+)/)![1]) })
  await page.locator('#field-titulo').fill(titulo)
  await page.locator('.rich-text-lexical [contenteditable=true]').click()
  await page.keyboard.type('El viernes hicimos torrijas.')
  await page.locator('.subir-fotos input[type=file]').setInputFiles(
    await Promise.all(
      [1000, 1010, 1020, 1030, 1040, 1050].map(async (ancho) => ({
        name: `IMG_${ancho}.jpg`,
        mimeType: 'image/jpeg',
        buffer: await foto(ancho, 900),
      })),
    ),
  )
  await expect(page.getByText('6 fotos subidas.')).toBeVisible({ timeout: 30_000 })
  await page.getByRole('button', { name: /Publicar/ }).click()

  await expect(async () => {
    await page.goto('/noticias')
    await expect(page.getByRole('link', { name: titulo })).toBeVisible({ timeout: 1000 })
  }).toPass({ timeout: 60_000 })
  await page.getByRole('link', { name: titulo }).click()
  await expect(h1(page)).toHaveText(titulo)
  await expect(page.getByText('El viernes hicimos torrijas.')).toBeVisible()
  const fotos = page.locator('main img')
  await expect(fotos).toHaveCount(6)
  for (const img of await fotos.all()) {
    await img.scrollIntoViewIfNeeded()
    await expect(img).toHaveJSProperty('complete', true)
    expect(await img.evaluate((e: HTMLImageElement) => e.naturalWidth)).toBeGreaterThan(0)
  }
  await expect(fotos.nth(5)).toHaveAttribute('loading', 'lazy')
  await expect(fotos.first()).toHaveAttribute('width', /\d+/)
  expect(await sinDesbordar(page)).toBe(true)
})

test('en una página ya publicada, un cambio enciende «Publicar» sin recargar', async ({ page }) => {
  const { docs } = await payload.find({
    collection: 'paginas',
    where: { slug: { equals: 'cookies' } },
  })
  const { id } = docs[0]
  await payload.db.deleteVersions({ collection: 'paginas', where: { parent: { equals: id } } })
  const cambiar = (ruta: string, datos: object) =>
    api(page.request, 'PATCH', `/paginas/${id}${ruta}`, datos)
  // La más antigua es un autoguardado, como pasa al llegar a 20 versiones.
  await cambiar('?draft=true&autosave=true', { titulo: 'Cookies 1', _status: 'draft' })
  for (const titulo of ['Cookies 2', 'Cookies']) await cambiar('', { titulo, _status: 'published' })

  await page.goto(`/panel/collections/paginas/${id}`)
  const boton = page.locator('#action-save')
  await expect(boton).toBeDisabled()
  const guardado = page.waitForResponse(/paginas\/\d+\?.*autosave=true/)
  await page.locator('#field-titulo').fill('Cookies 3')
  await guardado
  // Mientras se escribe está encendido siempre; el fallo lo apagaba al terminar de guardarse.
  await page.waitForTimeout(1000)
  await expect(boton).toBeEnabled()
  await boton.click()
  const publicado = async () => (await payload.findByID({ collection: 'paginas', id })).titulo
  await expect.poll(publicado).toBe('Cookies 3')
  await cambiar('', { titulo: 'Cookies', _status: 'published' })
})

test('la vista previa enseña el borrador con sesión y da 404 sin ella', async ({
  page,
  browser,
}) => {
  const titulo = `Previa ${marca}`
  const { id, ruta } = await publicar(page.request, titulo)
  await seVe(page, ruta, titulo)
  await autoguardar(page.request, id, `${titulo} sin publicar`)
  await seVe(page, ruta, titulo)

  const vistaPrevia = `/vista-previa?coleccion=noticias&id=${id}`
  await page.goto(`/panel/collections/noticias/${id}`)
  await expect(page.locator('#preview-button')).toHaveAttribute('href', vistaPrevia)

  const fuera = await browser.newContext()
  const anonima = await fuera.newPage()
  await noExiste(anonima, vistaPrevia)

  await seVe(page, vistaPrevia, `${titulo} sin publicar`)
  await expect(page).toHaveURL(ruta)
  await expect(page.getByText('Vista previa')).toBeVisible()

  // El modo borrador sin sesión no enseña nada.
  const bypass = (await page.context().cookies()).filter((c) => c.name === '__prerender_bypass')
  expect(bypass).toHaveLength(1)
  await fuera.addCookies(bypass)
  await seVe(anonima, ruta, titulo)
  await expect(anonima.getByText('Vista previa')).toHaveCount(0)
  await fuera.close()

  await page.getByRole('link', { name: 'Salir de la vista previa' }).click()
  await expect(page.getByText('Vista previa')).toHaveCount(0)
  await seVe(page, ruta, titulo)
})

test('la vista previa sirve para algo que nunca se ha publicado', async ({ page, browser }) => {
  const titulo = `Nunca publicada ${marca}`
  const { doc } = await api(page.request, 'POST', '/noticias?draft=true', {})
  creadas.push({ coleccion: 'noticias', id: doc.id })
  await autoguardar(page.request, doc.id, titulo)

  await page.goto(`/vista-previa?coleccion=noticias&id=${doc.id}`)
  await expect(h1(page)).toHaveText(titulo)
  const anonima = await browser.newPage()
  await noExiste(anonima, new URL(page.url()).pathname)
  await anonima.close()
})

test('despublicar la quita, aunque tenga cambios sin publicar', async ({ page }) => {
  const titulo = `Despublicar ${marca}`
  const { id, ruta } = await publicar(page.request, titulo)
  await seVe(page, ruta, titulo)
  await autoguardar(page.request, id, `${titulo} a medias`)
  await api(page.request, 'PATCH', `/noticias/${id}`, { _status: 'draft' })
  await noExiste(page, ruta)
})

test('recuperar de la papelera la devuelve', async ({ page }) => {
  const titulo = `Papelera ${marca}`
  const { id, ruta } = await publicar(page.request, titulo)
  await seVe(page, ruta, titulo)
  await api(page.request, 'PATCH', `/noticias/${id}`, { deletedAt: new Date().toISOString() })
  await noExiste(page, ruta)
  await api(page.request, 'PATCH', `/noticias/${id}?trash=true`, {
    deletedAt: null,
    _status: 'published',
  })
  await seVe(page, ruta, titulo)
})

test('volver a una versión anterior cambia la web', async ({ page }) => {
  const titulo = `Versión ${marca}`
  const { id, ruta } = await publicar(page.request, titulo)
  await api(page.request, 'PATCH', `/noticias/${id}`, {
    titulo: `${titulo} dos`,
    _status: 'published',
  })
  await seVe(page, ruta, `${titulo} dos`)
  const { docs } = await api(
    page.request,
    'GET',
    `/noticias/versions?where[parent][equals]=${id}&sort=createdAt`,
  )
  await api(page.request, 'POST', `/noticias/versions/${docs[0].id}`)
  await seVe(page, ruta, titulo)
})

test('una actividad con «Se ofrece ahora» apagado no se ve', async ({ page }) => {
  const nombre = `Campamento ${marca}`
  const { doc } = await api(page.request, 'POST', '/actividades', {
    nombre,
    grupos: ['primaria'],
    cuando: 'del 1 al 10 de julio',
    resumen: 'Diez días inventados.',
    _status: 'published',
  })
  creadas.push({ coleccion: 'actividades', id: doc.id })
  const ruta = `/actividades/${doc.slug}`
  await seVe(page, ruta, nombre)
  await page.goto('/actividades')
  await expect(page.getByRole('link', { name: nombre })).toBeVisible()

  await api(page.request, 'PATCH', `/actividades/${doc.id}`, {
    seOfrece: false,
    _status: 'published',
  })
  await noExiste(page, ruta)
  await page.goto('/actividades')
  await expect(page.getByRole('link', { name: nombre })).toHaveCount(0)
})

test('un grupo sin horario muestra «Pregúntanos» y el teléfono', async ({ page }) => {
  await api(page.request, 'POST', '/globals/datos-club', {
    telefono: '928 00 00 00',
    direccion: 'Calle Inventada, 1',
    correo: 'club@example.com',
  })
  await api(page.request, 'POST', '/globals/horarios', {
    filas: [{ grupo: 'primaria', dias: 'lunes', inicio: '9:00', fin: '10:30' }],
  })
  await page.goto('/horarios')
  await expect(page.getByText('lunes, de 9:00 a 10:30')).toBeVisible()
  await expect(page.getByText('Pregúntanos')).toHaveCount(3)
  await expect(page.getByRole('link', { name: '928 00 00 00' }).first()).toHaveAttribute(
    'href',
    'tel:928000000',
  )
  await page.goto('/contacto')
  await expect(page.getByText('Calle Inventada, 1')).toBeVisible()
  await expect(page.getByRole('link', { name: 'club@example.com' })).toBeVisible()
})

test('una foto sin texto alternativo usa «Foto de» y el título', async ({ page }) => {
  const titulo = `Mural ${marca}`
  const subida = await page.request.post('/api/fotos', {
    headers: { Origin: process.env.URL_WEB! },
    multipart: {
      _payload: '{}',
      file: { name: 'IMG_1.jpg', mimeType: 'image/jpeg', buffer: await foto(900, 600) },
    },
  })
  const { doc } = await subida.json()
  const { ruta } = await publicar(page.request, titulo, { fotos: [doc.id] })
  await page.goto(ruta)
  await expect(page.getByRole('img', { name: `Foto de ${titulo}` })).toBeVisible()
  await api(page.request, 'PATCH', `/fotos/${doc.id}`, { alt: 'Un mural pintado' })
  await page.goto(ruta)
  await expect(page.getByRole('img', { name: 'Un mural pintado' })).toBeVisible()
})

test('una página fija publicada sale en el menú con su PDF, y la portada destaca', async ({
  page,
}) => {
  await api(page.request, 'PATCH', '/paginas/1?draft=true', { _status: 'draft' })
  const subida = await page.request.post('/api/documentos', {
    headers: { Origin: process.env.URL_WEB! },
    multipart: {
      _payload: JSON.stringify({ titulo: `Folleto ${marca}` }),
      file: { name: 'f.pdf', mimeType: 'application/pdf', buffer: pdf() },
    },
  })
  const documento = (await subida.json()).doc
  const texto = parrafo('Somos un club inventado.')
  texto.root.children.unshift({ ...texto.root.children[0], type: 'heading', tag: 'h3' } as never)
  await api(page.request, 'PATCH', '/paginas/1', {
    texto,
    documentos: [documento.id],
    _status: 'published',
  })
  await page.goto('/')
  await page.getByRole('link', { name: 'Quiénes somos' }).click()
  await expect(h1(page)).toHaveText('Quiénes somos')
  await expect(page).toHaveTitle('Quiénes somos · Club Naira')
  await expect(page.getByRole('heading', { level: 2 })).toHaveText('Somos un club inventado.')
  const enlace = page.getByRole('link', { name: `Folleto ${marca} (PDF)` })
  expect((await page.request.get((await enlace.getAttribute('href'))!)).status()).toBe(200)

  const nombre = `Taller ${marca}`
  const { doc } = await api(page.request, 'POST', '/actividades', {
    nombre,
    grupos: ['primaria'],
    cuando: 'sábados',
    resumen: 'Un taller inventado.',
    _status: 'published',
  })
  creadas.push({ coleccion: 'actividades', id: doc.id })
  await api(page.request, 'POST', '/globals/portada', {
    frase: `Frase ${marca}`,
    actividadDestacada: doc.id,
  })
  await page.goto('/')
  await expect(page.getByText(`Frase ${marca}`)).toBeVisible()
  await expect(page.getByRole('link', { name: nombre })).toBeVisible()

  // Con la vista previa puesta, una actividad apagada se puede revisar, pero sigue fuera de la lista.
  await api(page.request, 'PATCH', `/actividades/${doc.id}`, {
    seOfrece: false,
    _status: 'published',
  })
  await page.goto('/')
  await expect(page.getByRole('link', { name: nombre })).toHaveCount(0)
  await seVe(page, `/vista-previa?coleccion=actividades&id=${doc.id}`, nombre)
  await page.goto('/actividades')
  await expect(page.getByRole('link', { name: nombre })).toHaveCount(0)

  await page.goto('/vista-previa?salir')
  await api(page.request, 'PATCH', '/paginas/1', { _status: 'draft' })
  await page.goto('/quienes-somos')
  await expect(page).toHaveURL('/')
})
