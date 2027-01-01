import { spawn } from 'node:child_process'
import config from '@payload-config'
import { type Browser, expect, type Page, test } from '@playwright/test'
import { getPayload, type Payload } from 'payload'

import { AUTORIZACIONES } from '../../src/solicitudes/validar'
import { crearAna, entrarComo } from './entrarComo'

const MOVIL = { viewport: { width: 375, height: 812 }, hasTouch: true }
test.use(MOVIL)

const RUTA = '/hazte-socia'
const RECIBIDA = 'Hemos recibido la solicitud'
const TELEFONO = '928 00 00 00'
const IBAN = 'ES91 2100 0418 4502 0005 1332'
const TEXTOS = {
  nombre: 'Inventada Apellidez',
  fechaNacimiento: '2014-05-06',
  correo: 'inventada@example.com',
  direccion: 'Calle Imaginaria, 7',
  codigoPostal: '38001',
  localidad: 'Santa Cruz de Tenerife',
  tutorNombre: 'Tutora Ficticia',
  tutorCorreo: 'tutora@example.com',
  tutorTelefono: '600 000 123',
  iban: IBAN,
}

let payload: Payload

const sql = (consulta: string) => payload.db.pool.query(consulta)
const cuantas = async () => (await payload.count({ collection: 'solicitudes' })).totalDocs
const publicar = (_status: 'draft' | 'published', titulo = 'Hazte socia') =>
  payload.update({
    collection: 'paginas',
    where: { slug: { equals: 'hazte-socia' } },
    data: { titulo, _status, texto: parrafo('La cuota inventada son 10 euros.') },
  })

const parrafo = (frase: string) => ({
  root: {
    type: 'root',
    version: 1,
    direction: null,
    format: '' as const,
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

const publicarPrivacidad = (_status: 'draft' | 'published') =>
  payload.update({
    collection: 'paginas',
    where: { slug: { equals: 'privacidad' } },
    data: { _status },
  })

test.beforeAll(async () => {
  payload = await getPayload({ config })
  await publicarPrivacidad('published')
  await payload.updateGlobal({
    slug: 'datos-club',
    data: { telefono: TELEFONO, direccion: 'Calle Inventada, 1', correo: 'club@example.com' },
  })
})

test.beforeEach(async () => {
  await sql('delete from solicitudes')
  await publicar('published')
})

test.afterAll(async () => {
  await sql('delete from solicitudes')
  await publicar('draft')
  await publicarPrivacidad('draft')
})

const campo = (page: Page, nombre: string) => page.locator(`main form [name="${nombre}"]`)
const imagenes = (page: Page, valor: 'si' | 'no') =>
  page.locator(`[name="usoImagenes"][value="${valor}"]`)
const enviar = (page: Page) => page.getByRole('button', { name: /Envia/ })
const recibida = (page: Page) => page.getByRole('heading', { name: RECIBIDA })
const aviso = (page: Page) => page.locator('main form .aviso')

async function rellenar(page: Page, cambios: Partial<typeof TEXTOS> = {}) {
  for (const [nombre, valor] of Object.entries({ ...TEXTOS, ...cambios })) {
    await campo(page, nombre).fill(valor)
  }
  await campo(page, 'privacidad').check()
  await campo(page, 'actividades').check()
  await imagenes(page, 'no').check()
}

async function sigueEscrito(page: Page, cambios: Partial<typeof TEXTOS> = {}) {
  for (const [nombre, valor] of Object.entries({ ...TEXTOS, ...cambios })) {
    await expect(campo(page, nombre)).toHaveValue(valor)
  }
  await expect(campo(page, 'privacidad')).toBeChecked()
  await expect(campo(page, 'actividades')).toBeChecked()
  await expect(campo(page, 'informacion')).not.toBeChecked()
  await expect(imagenes(page, 'no')).toBeChecked()
}

async function sinJavaScript(browser: Browser, prueba: (page: Page) => Promise<void>) {
  const contexto = await browser.newContext({ ...MOVIL, javaScriptEnabled: false })
  await prueba(await contexto.newPage())
  await contexto.close()
}

const conYSinJavaScript = (nombre: string, prueba: (page: Page) => Promise<void>) => {
  test(nombre, ({ page }) => prueba(page))
  test(`${nombre}, sin JavaScript`, ({ browser }) => sinJavaScript(browser, prueba))
}

async function conLaTablaRota(prueba: () => Promise<void>) {
  await sql('alter table solicitudes rename to solicitudes_rota')
  try {
    await prueba()
  } finally {
    await sql('alter table solicitudes_rota rename to solicitudes')
  }
}

conYSinJavaScript('envío correcto', async (page) => {
  const respuesta = await page.goto(RUTA)
  expect(respuesta!.headers()['cache-control']).toContain('no-store')
  await expect(page).toHaveTitle('Hazte socia · Club Naira')
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Hazte socia')
  await expect(page.getByText('La cuota inventada')).toBeVisible()
  await rellenar(page)
  await enviar(page).click()
  await expect(recibida(page)).toBeFocused()
  await expect(page.locator('main form')).toHaveCount(0)
  await expect(page).toHaveURL(RUTA)
  expect(await page.content()).not.toMatch(/Apellidez|1332/)

  const { docs, totalDocs } = await payload.find({ collection: 'solicitudes' })
  expect(totalDocs).toBe(1)
  expect(docs[0]).toMatchObject({
    nombre: TEXTOS.nombre,
    ibanFinal: '1332',
    usoImagenes: 'no',
    informacion: false,
  })
  expect(docs[0].autorizaciones.texto).toContain(`[Sí] ${AUTORIZACIONES.privacidad}`)
})

conYSinJavaScript('doble pulsación', async (page) => {
  await page.goto(RUTA)
  await rellenar(page)
  await enviar(page).dblclick({ noWaitAfter: true })
  await expect(recibida(page)).toBeVisible()
  expect(await cuantas()).toBe(1)
})

conYSinJavaScript('con errores no se pierde lo escrito', async (page) => {
  await page.goto(RUTA)
  const malos = { codigoPostal: '380', tutorTelefono: '12', iban: 'ES00 1234' }
  await rellenar(page, malos)
  const idEnvio = await campo(page, 'idEnvio').inputValue()
  await enviar(page).click()

  await expect(campo(page, 'codigoPostal')).toBeFocused()
  await expect(page.locator('[aria-invalid="true"]')).toHaveCount(3)
  for (const nombre of Object.keys(malos)) {
    await expect(campo(page, nombre)).toHaveAttribute('aria-invalid', 'true')
    await expect(campo(page, nombre)).toHaveAccessibleDescription(/^Revisa/)
  }
  await sigueEscrito(page, malos)
  await expect(campo(page, 'idEnvio')).toHaveValue(idEnvio)
  expect(await cuantas()).toBe(0)

  await rellenar(page)
  await enviar(page).click()
  await expect(recibida(page)).toBeFocused()
  expect(await cuantas()).toBe(1)
})

conYSinJavaScript('«Uso de imágenes» llega sin respuesta marcada', async (page) => {
  await page.goto(RUTA)
  await expect(imagenes(page, 'si')).not.toBeChecked()
  await expect(imagenes(page, 'no')).not.toBeChecked()
  for (const nombre of ['privacidad', 'actividades', 'informacion']) {
    await expect(campo(page, nombre)).not.toBeChecked()
  }
  await enviar(page).click()
  await expect(campo(page, 'nombre')).toBeFocused()
  const pregunta = page.getByRole('radiogroup', { name: AUTORIZACIONES.usoImagenes })
  await expect(pregunta).toHaveAttribute('aria-invalid', 'true')
  await expect(pregunta).toHaveAccessibleDescription('Elige sí o no. Las dos respuestas valen')

  await rellenar(page)
  await imagenes(page, 'si').check()
  await enviar(page).click()
  await expect(recibida(page)).toBeVisible()
  expect((await payload.find({ collection: 'solicitudes' })).docs[0].usoImagenes).toBe('si')
})

test('si solo falta el uso de imágenes, el foco va a la pregunta', async ({ page }) => {
  await page.goto(RUTA)
  for (const [nombre, valor] of Object.entries(TEXTOS)) await campo(page, nombre).fill(valor)
  await campo(page, 'privacidad').check()
  await campo(page, 'actividades').check()
  await enviar(page).click()
  await expect(imagenes(page, 'si')).toBeFocused()
  await expect(imagenes(page, 'si')).not.toBeChecked()
})

conYSinJavaScript('un robot que rellena el campo trampa', async (page) => {
  await page.goto(RUTA)
  const trampa = campo(page, 'sitioWeb')
  await expect(trampa).toBeHidden()
  await expect(trampa).toHaveAttribute('autocomplete', 'off')
  await rellenar(page)
  await trampa.evaluate((e: HTMLInputElement) => (e.value = 'https://example.com'))
  await enviar(page).click()
  await expect(recibida(page)).toBeFocused()
  expect(await cuantas()).toBe(0)
})

conYSinJavaScript('al pasar el límite', async (page) => {
  await sql(`insert into solicitudes (nombre, fecha_nacimiento, direccion, codigo_postal, localidad,
      tutor_nombre, tutor_correo, tutor_telefono, iban_final, uso_imagenes, autorizaciones_texto,
      autorizaciones_fecha, iban_cifrado, id_envio, estado, created_at)
    select 'Otra', now(), 'x', '38001', 'x', 'x', 'otra@example.com', '600000000', '0000', 'no', 'x',
      now(), 'x', 'otra-' || n, 'nueva', now() from generate_series(1, 20) n`)
  await page.goto(RUTA)
  await rellenar(page)
  await enviar(page).click()
  await expect(aviso(page)).toBeFocused()
  await expect(aviso(page)).toContainText('dentro de una hora')
  await expect(aviso(page).getByRole('link', { name: TELEFONO })).toHaveAttribute(
    'href',
    'tel:928000000',
  )
  await sigueEscrito(page)
  expect(await cuantas()).toBe(20)
})

conYSinJavaScript('si algo falla no se pierde lo escrito y se puede reintentar', async (page) => {
  await page.goto(RUTA)
  await rellenar(page)
  await conLaTablaRota(async () => {
    await enviar(page).click()
    await expect(aviso(page)).toBeFocused()
    await expect(aviso(page)).toContainText('No hemos podido enviar la solicitud')
    await expect(aviso(page)).toContainText(TELEFONO)
    await sigueEscrito(page)
  })
  await enviar(page).click()
  await expect(recibida(page)).toBeFocused()
  expect(await cuantas()).toBe(1)
})

test('con la base caída del todo, sin JavaScript, lo escrito vuelve', async ({ browser }) => {
  const caido = 'http://localhost:3101'
  const servidor = spawn(
    process.execPath,
    ['node_modules/next/dist/bin/next', 'start', '--port', '3101'],
    {
      env: { ...process.env, DATABASE_URL: 'postgres://naira:naira@127.0.0.1:1/naira_test' },
      stdio: 'ignore',
    },
  )
  try {
    await sinJavaScript(browser, async (page) => {
      await expect(async () => {
        expect((await page.request.get(`${caido}/robots.txt`)).status()).toBe(200)
      }).toPass()
      await page.goto(RUTA)
      await rellenar(page)
      await page.route(RUTA, async (ruta) => {
        const headers = { ...ruta.request().headers(), origin: caido }
        await ruta.fulfill({ response: await ruta.fetch({ url: `${caido}${RUTA}`, headers }) })
      })
      await enviar(page).click()
      await expect(aviso(page)).toContainText('Lo que has escrito sigue aquí')
      await sigueEscrito(page)
      await page.unroute(RUTA)
      await enviar(page).click()
      await expect(recibida(page)).toBeVisible()
    })
    expect(await cuantas()).toBe(1)
  } finally {
    servidor.kill()
  }
})

test('si se pierde la respuesta, reintentar no guarda otra', async ({ page }) => {
  await page.goto(RUTA)
  await rellenar(page)
  await page.route(RUTA, async (ruta) => {
    await ruta.fetch()
    await ruta.abort()
  })
  await enviar(page).click()
  await expect(aviso(page)).toBeFocused()
  await expect(aviso(page)).toContainText('No sabemos si la solicitud ha llegado')
  await expect(aviso(page)).toContainText('no se guardará dos veces')
  await expect(aviso(page)).toContainText(TELEFONO)
  expect(await cuantas()).toBe(1)
  await sigueEscrito(page)

  await page.unroute(RUTA)
  await enviar(page).click()
  await expect(recibida(page)).toBeFocused()
  expect(await cuantas()).toBe(1)
})

test('si la web se ha actualizado, pide volver a cargar la página', async ({ page }) => {
  await page.goto(RUTA)
  await rellenar(page)
  await page.route(RUTA, async (ruta) => {
    const headers = ruta.request().headers()
    await ruta.continue({
      headers: { ...headers, 'next-action': headers['next-action'].replace(/.{8}$/, '00000000') },
    })
  })
  await enviar(page).click()
  await expect(aviso(page)).toBeFocused()
  await expect(aviso(page)).toContainText('La web se ha actualizado')
  await expect(aviso(page)).toContainText('vuelve a cargar la página')
  await expect(aviso(page)).toContainText(TELEFONO)
  await sigueEscrito(page)
  expect(await cuantas()).toBe(0)

  await page.unroute(RUTA)
  await page.reload()
  await rellenar(page)
  await enviar(page).click()
  await expect(recibida(page)).toBeFocused()
  expect(await cuantas()).toBe(1)
})

test('con JavaScript, la respuesta no lleva nada de lo escrito', async ({ page }) => {
  await page.goto(RUTA)
  await rellenar(page, { iban: 'ES00 1234' })
  const respuesta = page.waitForResponse((r) => r.request().method() === 'POST')
  await enviar(page).click()
  const cuerpo = await (await respuesta).text()
  expect(cuerpo).toContain('Revisa el IBAN')
  expect(cuerpo).not.toMatch(/Apellidez|Ficticia|ES00|example\.com/)
})

test('mientras se envía, el botón lo dice', async ({ page }) => {
  await page.goto(RUTA)
  await rellenar(page)
  let seguir = () => {}
  const espera = new Promise<void>((resolver) => (seguir = resolver))
  await page.route(RUTA, async (ruta) => {
    await espera
    await ruta.continue()
  })
  await enviar(page).click()
  await expect(enviar(page)).toHaveText('Enviando…')
  await expect(enviar(page)).toHaveAttribute('aria-disabled', 'true')
  seguir()
  await expect(recibida(page)).toBeVisible()
})

test('tras enviar una, «Hazte socia» y el botón atrás dejan apuntar a otra', async ({ page }) => {
  await page.goto(RUTA)
  await rellenar(page)
  await enviar(page).click()
  await expect(recibida(page)).toBeVisible()

  await page.getByRole('link', { name: 'Hazte socia' }).click()
  await expect(campo(page, 'nombre')).toHaveValue('')
  await rellenar(page, { nombre: 'Segunda Apellidez' })
  await enviar(page).click()
  await expect(recibida(page)).toBeVisible()
  expect(await cuantas()).toBe(2)

  await page.getByRole('link', { name: 'Contacto' }).click()
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Contacto')
  await page.goBack()
  await rellenar(page, { nombre: 'Tercera Apellidez' })
  await enviar(page).click()
  await expect(recibida(page)).toBeVisible()
  expect(await cuantas()).toBe(3)
})

test('atrás tras enviar, sin JavaScript, también deja apuntar a otra', async ({ browser }) => {
  await sinJavaScript(browser, async (page) => {
    await page.goto(RUTA)
    await rellenar(page)
    await enviar(page).click()
    await expect(recibida(page)).toBeVisible()
    await page.goBack()
    await rellenar(page, { nombre: 'Segunda Apellidez' })
    await enviar(page).click()
    await expect(recibida(page)).toBeVisible()
  })
  expect(await cuantas()).toBe(2)
})

test('cada visita trae su propio idEnvio', async ({ page }) => {
  await page.goto(RUTA)
  const primero = await campo(page, 'idEnvio').inputValue()
  await page.goto(RUTA)
  expect(await campo(page, 'idEnvio').inputValue()).not.toBe(primero)
})

test('se entiende y se maneja solo con el teclado y cabe en el móvil', async ({ page }) => {
  await page.goto(RUTA)
  await expect(page.getByText('salvo lo que pone «opcional»')).toBeVisible()
  await expect(page.getByRole('group', { name: 'Padre, madre o tutor' })).toBeVisible()
  await expect(page.getByRole('link', { name: /Leer la Política de Privacidad/ })).toHaveAttribute(
    'href',
    '/privacidad',
  )
  await campo(page, 'nombre').focus()
  const recorrido: string[] = []
  for (let i = 0; i < 25; i++) {
    recorrido.push(await page.evaluate(() => document.activeElement?.getAttribute('name') ?? ''))
    await page.keyboard.press('Tab')
  }
  expect(recorrido).toContain('iban')
  expect(recorrido).toContain('usoImagenes')
  expect(recorrido).not.toContain('sitioWeb')
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(
    true,
  )
})

test('sin publicar no hay formulario ni se guarda nada', async ({ page, context, browser }) => {
  await page.goto(RUTA)
  await rellenar(page)
  await publicar('draft', 'Hazte socia a medias')
  await enviar(page).click()
  await expect(aviso(page)).toContainText(TELEFONO)
  await sigueEscrito(page)
  expect(await cuantas()).toBe(0)

  const respuesta = await page.goto(RUTA)
  expect(respuesta!.status()).toBe(404)
  expect(await page.content()).not.toContain('idEnvio')

  await crearAna(payload)
  await entrarComo(payload, context, 'ana@example.com')
  const { docs } = await payload.find({
    collection: 'paginas',
    where: { slug: { equals: 'hazte-socia' } },
  })
  await page.goto(`/vista-previa?coleccion=paginas&id=${docs[0].id}`)
  await expect(page).toHaveURL(RUTA)
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Hazte socia a medias')
  await rellenar(page)
  await enviar(page).click()
  await expect(aviso(page)).toBeFocused()
  expect(await cuantas()).toBe(0)

  await sinJavaScript(browser, async (fuera) => {
    expect((await fuera.goto(RUTA))!.status()).toBe(404)
  })
})

test('sin la página de privacidad publicada no hay formulario, y quien ya lo tenía no lo envía', async ({
  page,
}) => {
  await page.goto(RUTA)
  await rellenar(page)
  await publicarPrivacidad('draft')
  try {
    await enviar(page).click()
    await expect(aviso(page)).toContainText(TELEFONO)
    await sigueEscrito(page)
    expect(await cuantas()).toBe(0)
    expect((await page.goto(RUTA))!.status()).toBe(404)
    await page.goto(`${RUTA}?antigua`)
    await expect(page).toHaveURL('/')
  } finally {
    await publicarPrivacidad('published')
  }
  expect((await page.goto(RUTA))!.status()).toBe(200)
})
