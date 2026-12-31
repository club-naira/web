import config from '@payload-config'
import { expect, type Page, type Request, test } from '@playwright/test'
import path from 'node:path'
import { getPayload, type Payload } from 'payload'

import type { Foto } from '../../src/payload-types'
import { foto, fotoDeDoceMegas } from '../fixtures/imagenes'
import { crearAna, entrarComo } from './entrarComo'

const MOVIL = { width: 375, height: 812 }
test.use({ viewport: MOVIL, hasTouch: true })

const HEIC = path.join(import.meta.dirname, '../fixtures/foto.heic')
const SUBIDA = /\/api\/fotos\?depth=0$/
const SOLO_TARJETAS = /\/api\/fotos$/

let payload: Payload

test.beforeAll(async () => {
  payload = await getPayload({ config })
  await crearAna(payload)
})

test.afterAll(async () => {
  await payload.delete({ collection: 'fotos', where: { id: { exists: true } } })
})

test.beforeEach(({ context }) => entrarComo(payload, context, 'ana@example.com'))
test.afterEach(({ page }) => page.unrouteAll({ behavior: 'ignoreErrors' }))

const ANCHOS = [1000, 1010, 1020, 1030, 1040, 1050]
const seis = () =>
  Promise.all(
    ANCHOS.map(async (ancho, i) => ({
      name: `IMG_${i + 1}.jpg`,
      mimeType: 'image/jpeg',
      buffer: await foto(ancho, 900),
    })),
  )

async function nuevaNoticia(page: Page) {
  await page.goto('/panel/collections/noticias/create')
  await expect(page).toHaveURL(/\/noticias\/\d+/)
  await expect(page.getByRole('button', { name: 'Añadir fotos' })).toBeVisible()
  return Number(page.url().match(/noticias\/(\d+)/)![1])
}

const PUBLICADA = {
  titulo: 'Excursión',
  fecha: '2026-12-30',
  texto: {
    root: {
      type: 'root',
      format: '' as const,
      indent: 0,
      version: 1,
      direction: null,
      children: [
        { type: 'paragraph', version: 1, children: [{ type: 'text', text: 'x', version: 1 }] },
      ],
    },
  },
  _status: 'published' as const,
}

const elegir = (
  page: Page,
  archivos: Parameters<ReturnType<Page['locator']>['setInputFiles']>[0],
) => page.locator('.subir-fotos input[type=file]').setInputFiles(archivos)

const fila = (page: Page, nombre: string) =>
  page.locator('.subir-fotos__lista li').filter({ hasText: nombre })

const guardadas = async (id: number) => {
  const { fotos } = await payload.findByID({ collection: 'noticias', id, draft: true, depth: 1 })
  return (fotos ?? []) as Foto[]
}
const anchosGuardados = async (id: number) => (await guardadas(id)).map(({ width }) => width)

const sinDesbordar = (page: Page) =>
  page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)

test('seis fotos a la vez quedan en orden', async ({ page }) => {
  const id = await nuevaNoticia(page)
  let abiertas = 0
  let maximo = 0
  let n = 0
  await page.route(SUBIDA, async (ruta) => {
    const primera = n++ === 0
    maximo = Math.max(maximo, ++abiertas)
    await new Promise((listo) => setTimeout(listo, primera ? 1500 : 300))
    const respuesta = await ruta.fetch()
    abiertas--
    await ruta.fulfill({ response: respuesta })
  })
  await elegir(page, await seis())
  await expect(page.getByText('6 fotos subidas.')).toBeVisible({ timeout: 30_000 })
  await expect.poll(() => anchosGuardados(id), { timeout: 15_000 }).toEqual(ANCHOS)
  expect(maximo).toBe(3)
  await expect(page.locator('#field-fotos .upload-relationship-details')).toHaveCount(6)
  expect(await sinDesbordar(page)).toBe(true)
})

// Retiene en orden las respuestas de los autoguardados, ya hechos en el servidor.
async function retenerAutoguardados(page: Page) {
  const llegadas: { fotos: number[]; soltar: () => void }[] = []
  let libre = false
  await page.route(/\/api\/noticias\/\d+\?.*autosave=true/, async (ruta) => {
    const cuerpo = ruta.request().postData() ?? ''
    const fotos = JSON.parse(cuerpo.match(/"fotos":(\[.*?\])/)?.[1] ?? '[]')
    const respuesta = await ruta.fetch()
    await new Promise<void>((soltar) => {
      llegadas.push({ fotos, soltar })
      if (libre) soltar()
    })
    await ruta.fulfill({ response: respuesta })
  })
  const llegar = (n: number) =>
    expect.poll(() => llegadas.length, { timeout: 15_000 }).toBeGreaterThanOrEqual(n)
  const soltarTodas = () => {
    libre = true
    llegadas.forEach(({ soltar }) => soltar())
  }
  return { llegadas, llegar, soltarTodas }
}

const puestas = (page: Page) => page.locator('#field-fotos .upload-relationship-details')

test.describe('con un autoguardado lento', () => {
  test('las fotos que entran mientras tanto no se pierden, ni lo escrito', async ({ page }) => {
    const id = await nuevaNoticia(page)
    const { llegar, soltarTodas } = await retenerAutoguardados(page)
    const titulo = page.locator('#field-titulo')
    await titulo.fill('Excursión')
    await llegar(1)
    await elegir(page, (await seis()).slice(0, 2))
    await expect(page.getByText('2 fotos subidas.')).toBeVisible()
    await titulo.press('End')
    await titulo.pressSequentially('!')
    soltarTodas()
    await page.waitForTimeout(500)
    await expect(puestas(page)).toHaveCount(2)
    await expect(titulo).toHaveValue('Excursión!')
    await expect.poll(() => anchosGuardados(id), { timeout: 15_000 }).toEqual(ANCHOS.slice(0, 2))
  })

  test('si entran después de escribir, no se pierde lo escrito', async ({ page }) => {
    const id = await nuevaNoticia(page)
    const { llegar, soltarTodas } = await retenerAutoguardados(page)
    const titulo = page.locator('#field-titulo')
    await titulo.fill('Excursión')
    await llegar(1)
    await titulo.press('End')
    await titulo.pressSequentially('!')
    await elegir(page, (await seis()).slice(0, 1))
    await expect(page.getByText('1 foto subida.')).toBeVisible()
    soltarTodas()
    await page.waitForTimeout(500)
    await expect(titulo).toHaveValue('Excursión!')
    await expect.poll(() => anchosGuardados(id), { timeout: 15_000 }).toEqual([ANCHOS[0]])
    const guardada = await payload.findByID({ collection: 'noticias', id, draft: true })
    expect(guardada.titulo).toBe('Excursión!')
  })

  test('si empieza justo después de que entren, siguen ahí', async ({ page }) => {
    const id = await nuevaNoticia(page)
    const { llegadas, llegar, soltarTodas } = await retenerAutoguardados(page)
    await elegir(page, (await seis()).slice(0, 1))
    await expect(page.getByText('1 foto subida.')).toBeVisible()
    await llegar(1)
    expect(llegadas[0].fotos).toHaveLength(1)
    await page.locator('#field-titulo').fill('Excursión')
    soltarTodas()
    await expect.poll(() => anchosGuardados(id), { timeout: 15_000 }).toEqual([ANCHOS[0]])
    await page.waitForTimeout(2000)
    await expect(puestas(page)).toHaveCount(1)
    expect(await anchosGuardados(id)).toEqual([ANCHOS[0]])
  })

  test('una foto quitada a propósito no vuelve', async ({ page }) => {
    const id = await nuevaNoticia(page)
    const { llegadas, llegar, soltarTodas } = await retenerAutoguardados(page)
    await elegir(page, (await seis()).slice(0, 2))
    await expect(page.getByText('2 fotos subidas.')).toBeVisible()
    await llegar(1)
    expect(llegadas[0].fotos).toHaveLength(2)
    await page.locator('#field-fotos .icon--x').first().click()
    await expect(puestas(page)).toHaveCount(1)
    await page.locator('#field-titulo').fill('Excursión')
    soltarTodas()
    await page.waitForTimeout(2000)
    await expect(puestas(page)).toHaveCount(1)
    await expect.poll(() => anchosGuardados(id), { timeout: 15_000 }).toEqual([ANCHOS[1]])
  })
})

test.describe('con la noticia publicada con tres fotos', () => {
  let id: number
  let fotos: number[]

  test.beforeEach(async ({ page }) => {
    fotos = await Promise.all(
      ANCHOS.slice(0, 3).map(async (ancho) => {
        const data = await foto(ancho, 900)
        const file = { data, mimetype: 'image/jpeg', name: `${ancho}.jpg`, size: data.length }
        return (await payload.create({ collection: 'fotos', data: {}, file })).id
      }),
    )
    const data = { ...PUBLICADA, fotos }
    id = (await payload.create({ collection: 'noticias', data })).id
    await page.goto(`/panel/collections/noticias/${id}`)
    await expect(puestas(page)).toHaveCount(3)
  })

  // Las tarjetas se pintan con una consulta aparte.
  const pideTarjetas = (ids: number[]) => (peticion: Request) =>
    SOLO_TARJETAS.test(peticion.url()) &&
    String(
      [...new URLSearchParams(peticion.postData() ?? '')]
        .filter(([clave]) => clave.includes('[in]'))
        .map(([, valor]) => valor),
    ) === String(ids)

  const tarjetasPintadas = async (page: Page, ids: number[]) => {
    const respuesta = await page.waitForResponse((una) => pideTarjetas(ids)(una.request()))
    await respuesta.finished()
    await page.evaluate(() => new Promise((listo) => setTimeout(listo, 200)))
  }

  async function retrasarTarjetas(page: Page, ids: number[]) {
    let soltar = () => {}
    const espera = new Promise<void>((listo) => (soltar = listo))
    const pintadas = tarjetasPintadas(page, ids)
    await page.route(SOLO_TARJETAS, async (ruta) => {
      const respuesta = await ruta.fetch()
      if (pideTarjetas(ids)(ruta.request())) await espera
      await ruta.fulfill({ response: respuesta })
    })
    return { pintadas, soltar }
  }

  const quitar = (page: Page, i: number) => page.locator('#field-fotos .icon--x').nth(i).click()

  const idsGuardados = async (draft: boolean) =>
    (await payload.findByID({ collection: 'noticias', id, draft, depth: 0 })).fotos

  async function quedanAlPublicar(page: Page, ids: number[]) {
    await expect.poll(() => idsGuardados(true), { timeout: 15_000 }).toEqual(ids)
    await page.locator('#action-save').click()
    await expect.poll(() => idsGuardados(false), { timeout: 15_000 }).toEqual(ids)
    await expect(puestas(page)).toHaveCount(ids.length)
  }

  test('la quitada durante un autoguardado no vuelve al quitar otra', async ({ page }) => {
    const { llegadas, llegar, soltarTodas } = await retenerAutoguardados(page)
    await page.locator('#field-titulo').fill('Excursión 2')
    await llegar(1)
    expect(llegadas[0].fotos).toEqual(fotos)
    const { pintadas, soltar } = await retrasarTarjetas(page, fotos)
    const alQuitar = tarjetasPintadas(page, fotos.slice(1))
    await quitar(page, 0)
    await alQuitar
    const alReponer = tarjetasPintadas(page, fotos.slice(1))
    await page.locator('#field-titulo').fill('Excursión 3')
    soltarTodas()
    await alReponer
    await expect(puestas(page)).toHaveCount(2)
    soltar()
    await pintadas
    await expect(puestas(page)).toHaveCount(2)
    await quitar(page, 1)
    await quedanAlPublicar(page, [fotos[1]])
  })

  test('al quitar varias seguidas no vuelve ninguna', async ({ page }) => {
    const { pintadas, soltar } = await retrasarTarjetas(page, fotos.slice(1))
    setTimeout(soltar, 1500)
    await quitar(page, 0)
    await quitar(page, 0)
    await pintadas
    await expect(puestas(page)).toHaveCount(1)
    await quitar(page, 0)
    await quedanAlPublicar(page, [])
  })

  test('al reordenar y quitar no vuelve la quitada', async ({ page }) => {
    const [a, b, c] = fotos
    const { pintadas, soltar } = await retrasarTarjetas(page, [b, c, a])
    const nombres = puestas(page).locator('.upload-relationship-details__filename')
    const antes = await nombres.allInnerTexts()
    const asas = page.locator('#field-fotos .upload--has-many__drag')
    await asas.nth(1).evaluate((asa) => asa.scrollIntoView({ block: 'center' }))
    const [desde, hasta] = [await asas.nth(0).boundingBox(), await asas.nth(2).boundingBox()]
    await page.mouse.move(desde!.x + 5, desde!.y + 5)
    await page.mouse.down()
    await page.mouse.move(hasta!.x + 5, hasta!.y + 5, { steps: 15 })
    await expect(page.locator('#field-fotos .upload--has-many__dragItem').nth(2)).toHaveAttribute(
      'style',
      /translate/,
    )
    await page.mouse.up()
    await expect.poll(() => nombres.allInnerTexts()).not.toEqual(antes)
    setTimeout(soltar, 1500)
    await quitar(page, 0)
    await pintadas
    await expect(puestas(page)).toHaveCount(2)
    await quitar(page, 1)
    await quedanAlPublicar(page, [c])
  })

  test('quitar una no corta la subida de otra ni cierra la ficha abierta', async ({ page }) => {
    const [, b, c] = fotos
    let soltar = () => {}
    const espera = new Promise<void>((listo) => (soltar = listo))
    await page.route(SUBIDA, async (ruta) => {
      await espera
      await ruta.continue()
    })
    await elegir(page, (await seis()).slice(3, 4))
    await expect(fila(page, 'IMG_4.jpg')).toContainText('Subiendo')
    await quitar(page, 0)
    await expect(puestas(page)).toHaveCount(2)
    await page.locator('#field-fotos .upload-relationship-details__edit').first().click()
    const alt = page.locator('.doc-drawer #field-alt')
    await alt.fill('Grupo en la playa')
    soltar()
    await expect(page.getByText('1 foto subida.')).toBeVisible()
    await expect
      .poll(() => idsGuardados(true), { timeout: 15_000 })
      .toEqual([b, c, expect.any(Number)])
    await expect(alt).toHaveValue('Grupo en la playa')
  })
})

test('al volver a lo publicado no reaparecen las fotos añadidas después', async ({ page }) => {
  const id = await nuevaNoticia(page)
  await payload.update({
    collection: 'noticias',
    id,
    data: PUBLICADA,
  })
  await page.reload()
  await elegir(page, (await seis()).slice(0, 1))
  await expect.poll(() => anchosGuardados(id), { timeout: 15_000 }).toEqual([ANCHOS[0]])
  await expect(puestas(page)).toHaveCount(1)
  await page.locator('#action-revert-to-published').click()
  await page.locator('[id^=confirm-revert] #confirm-action').click()
  await expect(puestas(page)).toHaveCount(0)
  await page.waitForTimeout(2000)
  await expect(puestas(page)).toHaveCount(0)
  expect(await anchosGuardados(id)).toEqual([])
})

test('si falla una, quedan cinco y al reintentar entran las seis', async ({ page }) => {
  const id = await nuevaNoticia(page)
  let n = 0
  await page.route(SUBIDA, (ruta) => (++n === 3 ? ruta.abort() : ruta.continue()))
  await elegir(page, await seis())
  await expect(page.getByText('5 fotos subidas. 1 foto sin subir.')).toBeVisible({
    timeout: 30_000,
  })
  await expect(fila(page, 'IMG_3.jpg')).toContainText('No se ha podido subir')
  await expect
    .poll(() => anchosGuardados(id), { timeout: 15_000 })
    .toEqual(ANCHOS.filter((_, i) => i !== 2))

  const reintentar = page.getByRole('button', { name: 'Reintentar IMG_3.jpg' })
  await reintentar.focus()
  await page.keyboard.press('Enter')
  await expect(page.getByText('6 fotos subidas.')).toBeVisible()
  await expect(reintentar).toHaveCount(0)
  await expect.poll(() => anchosGuardados(id), { timeout: 15_000 }).toEqual(ANCHOS)
})

test('una de 12 MB y una HEIC se suben, y el conversor solo se carga con la HEIC', async ({
  page,
}) => {
  test.setTimeout(90_000)
  const grande = await fotoDeDoceMegas()
  expect(grande.length).toBeGreaterThan(12_000_000)
  expect(grande.length).toBeLessThan(25_000_000)

  const conversor: string[] = []
  page.on('response', async (respuesta) => {
    if (!/^http.*\.js/.test(respuesta.url())) return
    const cuerpo = await respuesta.text().catch(() => '')
    if (cuerpo.includes('heif_context_alloc')) conversor.push(respuesta.url())
  })
  const pesos: number[] = []
  page.on('requestfinished', async (peticion) => {
    if (!SUBIDA.test(peticion.url())) return
    pesos.push(Number((await peticion.allHeaders())['content-length']))
  })

  const id = await nuevaNoticia(page)
  await elegir(page, [{ name: 'grande.jpg', mimeType: 'image/jpeg', buffer: grande }])
  await expect(page.getByText('1 foto subida.')).toBeVisible({ timeout: 60_000 })
  expect(conversor).toEqual([])

  await elegir(page, HEIC)
  await expect(fila(page, 'foto.heic')).toContainText('Subida', { timeout: 60_000 })
  expect(conversor).toHaveLength(1)
  await expect.poll(() => anchosGuardados(id), { timeout: 15_000 }).toEqual([2000, 1600])
  expect((await guardadas(id)).map((f) => f.mimeType)).toEqual(['image/webp', 'image/webp'])

  await expect.poll(() => pesos.length).toBe(2)
  for (const peso of pesos) {
    expect(peso).toBeGreaterThan(1_000)
    expect(peso).toBeLessThan(4_500_000)
  }
})

test('explica lo que no se puede subir, y no pasa de 40', async ({ page }) => {
  const id = await nuevaNoticia(page)
  await elegir(page, [
    { name: 'enorme.jpg', mimeType: 'image/jpeg', buffer: Buffer.alloc(25_000_001) },
    { name: 'carta.pdf', mimeType: 'application/pdf', buffer: Buffer.from('%PDF-1.4') },
  ])
  await expect(fila(page, 'enorme.jpg')).toContainText('Esta foto pesa demasiado (máximo 25 MB)')
  await expect(fila(page, 'carta.pdf')).toContainText('no se puede abrir como foto')
  await expect(page.getByRole('button', { name: /Reintentar/ })).toHaveCount(0)

  const [una] = await seis()
  await elegir(
    page,
    Array.from({ length: 41 }, () => una),
  )
  await expect(page.getByText('la última que elegiste no se ha añadido')).toBeVisible()
  await expect(page.locator('.subir-fotos__lista li')).toHaveCount(40)
  await expect(page.getByText('40 fotos subidas.')).toBeVisible({ timeout: 60_000 })
  await expect.poll(async () => (await guardadas(id)).length, { timeout: 15_000 }).toBe(40)
})

test('las que ya se han subido también cuentan para las 40', async ({ page }) => {
  const id = await nuevaNoticia(page)
  const previas = await Promise.all(
    Array.from({ length: 38 }, async (_, i) => {
      const data = await foto(100, 100)
      const file = { data, mimetype: 'image/jpeg', name: `${i}.jpg`, size: data.length }
      return (await payload.create({ collection: 'fotos', data: {}, file })).id
    }),
  )
  await payload.update({ collection: 'noticias', id, data: { fotos: previas }, draft: true })
  await page.reload()
  let soltar = () => {}
  const espera = new Promise<void>((listo) => (soltar = listo))
  let n = 0
  await page.route(SUBIDA, async (ruta) => {
    if (n++) await espera
    await ruta.continue()
  })
  const [una, otra, tercera] = await seis()
  await elegir(page, [una, otra])
  await expect(fila(page, 'IMG_1.jpg')).toContainText('Subida')
  await elegir(page, [tercera])
  await expect(page.getByText('la última que elegiste no se ha añadido')).toBeVisible()
  soltar()
  await expect.poll(async () => (await guardadas(id)).length, { timeout: 15_000 }).toBe(40)
})

test('avisa antes de salir o publicar con fotos a medias', async ({ page }) => {
  await nuevaNoticia(page)
  let soltar = () => {}
  const espera = new Promise<void>((listo) => (soltar = listo))
  await page.route(SUBIDA, async (ruta) => {
    await espera
    await ruta.continue()
  })
  await elegir(page, (await seis()).slice(0, 1))
  await expect(page.getByText('Espera a que terminen')).toBeVisible()

  const avisos: string[] = []
  page.on('dialog', (dialogo) => {
    avisos.push(dialogo.type())
    void dialogo.dismiss()
  })
  const url = page.url()
  await page.locator('#action-save').click()
  await page.locator('a[href="/panel"]').first().dispatchEvent('click')
  expect(avisos).toEqual(['confirm', 'confirm'])
  await page.close({ runBeforeUnload: true })
  await expect.poll(() => avisos).toEqual(['confirm', 'confirm', 'beforeunload'])
  expect(page.url()).toBe(url)

  soltar()
  await expect(page.getByText('1 foto subida.')).toBeVisible()
})

test('en Fotos se añaden varias con el teclado, y borrar avisa de que es definitivo', async ({
  page,
}) => {
  await payload.delete({ collection: 'fotos', where: { id: { exists: true } } })
  await page.goto('/panel/collections/fotos')
  const boton = page.getByRole('button', { name: 'Añadir fotos' })
  await boton.focus()
  const [selector] = await Promise.all([
    page.waitForEvent('filechooser'),
    page.keyboard.press('Enter'),
  ])
  await selector.setFiles((await seis()).slice(0, 2))
  await expect(page.getByText('2 fotos subidas.')).toBeVisible()
  await expect(page.locator('.collection-list--fotos tbody tr')).toHaveCount(2)
  await expect(page.locator('.list-create-new-doc__create-new-button')).toBeHidden()
  expect(await sinDesbordar(page)).toBe(true)

  await page.locator('.collection-list--fotos tbody a').first().click()
  await page.locator('.doc-controls__popup .popup-button').click()
  await page.locator('#action-delete').click()
  await expect(page.getByText('para siempre. No se puede recuperar')).toBeVisible()
  await page.locator('#confirm-action').click()
  await expect(page).toHaveURL(/\/fotos(\?|$)/)
  await expect.poll(async () => (await payload.count({ collection: 'fotos' })).totalDocs).toBe(1)
})

test('en la portada se sube una sola y sustituye a la anterior', async ({ page }) => {
  await page.goto('/panel/globals/portada')
  await page.locator('#field-frase').fill('Hola')
  const guardar = page.locator('#action-save')
  for (const [i, una] of (await seis()).slice(0, 2).entries()) {
    await elegir(page, [una])
    await expect(page.getByText('1 foto subida.')).toBeVisible()
    await expect(page.locator('#field-foto .upload-relationship-details')).toHaveCount(1)
    await guardar.click()
    await expect
      .poll(async () => ((await payload.findGlobal({ slug: 'portada' })).foto as Foto)?.width)
      .toBe(ANCHOS[i])
  }
})

test('el inicio enseña el espacio usado', async ({ page }) => {
  await page.goto('/panel')
  await expect(page.getByText(/^Fotos y documentos: \d+ MB de 1\.000 MB$/)).toBeVisible()
  expect(await sinDesbordar(page)).toBe(true)
})
