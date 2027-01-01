import config from '@payload-config'
import { expect, type Locator, type Page, type Route, test } from '@playwright/test'
import path from 'node:path'
import { getPayload, type Payload } from 'payload'

import type { Foto } from '../../src/payload-types'
import { foto, fotoDeDoceMegas, pdf } from '../fixtures/imagenes'
import { crearAna, entrarComo } from './entrarComo'

const MOVIL = { width: 375, height: 812 }
test.use({ viewport: MOVIL, hasTouch: true })

const HEIC = path.join(import.meta.dirname, '../fixtures/foto.heic')
const SUBIDA = /\/api\/fotos\?depth=0$/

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

const ACTIVIDAD = {
  nombre: 'Campamento',
  grupos: ['primaria' as const],
  cuando: 'en julio',
  resumen: 'Una semana en el monte',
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
  await page.route(/\/api\/[a-z]+\/\d+\?.*autosave=true/, async (ruta) => {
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
const quitar = (page: Page, i: number) => page.locator('#field-fotos .icon--x').nth(i).click()

const asentar = (page: Page) =>
  page.evaluate(() => new Promise<void>((listo) => setTimeout(listo, 200)))

function cerrojo() {
  let abrir = () => {}
  const abierto = new Promise<void>((listo) => (abrir = listo))
  return { abrir, abierto }
}

// Las tarjetas se pintan con una consulta aparte. Retiene la primera que pida justo esos archivos.
async function retenerTarjetas(page: Page, ids: number[], coleccion = 'fotos') {
  const [pedida, suelta, entregada] = [cerrojo(), cerrojo(), cerrojo()]
  let pendiente = true
  await page.route(new RegExp(`/api/${coleccion}$`), async (ruta) => {
    const pide = [...new URLSearchParams(ruta.request().postData() ?? '')]
      .filter(([clave]) => clave.includes('[in]'))
      .map(([, valor]) => valor)
    if (!pendiente || String(pide) !== String(ids)) return ruta.fallback()
    pendiente = false
    const respuesta = await ruta.fetch()
    pedida.abrir()
    await suelta.abierto
    await ruta.fulfill({ response: respuesta })
    entregada.abrir()
  })
  return {
    pedida: pedida.abierto,
    soltar: suelta.abrir,
    pintada: () => entregada.abierto.then(() => asentar(page)),
  }
}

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

  const idsGuardados = async (draft: boolean) =>
    (await payload.findByID({ collection: 'noticias', id, draft, depth: 0 })).fotos

  async function quedanAlPublicar(page: Page, ids: unknown[]) {
    await expect(puestas(page)).toHaveCount(ids.length)
    await expect.poll(() => idsGuardados(true), { timeout: 15_000 }).toEqual(ids)
    await page.locator('#action-save').click()
    await expect.poll(() => idsGuardados(false), { timeout: 15_000 }).toEqual(ids)
    await expect(puestas(page)).toHaveCount(ids.length)
  }

  const abrirFicha = async (page: Page, i: number) => {
    await page.locator('#field-fotos .upload-relationship-details__edit').nth(i).click()
    return page.locator('.doc-drawer #field-alt')
  }
  const cerrarFicha = async (page: Page) => {
    await page.locator('.doc-drawer__header-close').click()
    await expect(page.locator('.doc-drawer')).toHaveCount(0)
  }

  test('la quitada durante un autoguardado no vuelve al quitar otra', async ({ page }) => {
    const { llegadas, llegar, soltarTodas } = await retenerAutoguardados(page)
    await page.locator('#field-titulo').fill('Excursión 2')
    await llegar(1)
    expect(llegadas[0].fotos).toEqual(fotos)
    const { soltar } = await retenerTarjetas(page, fotos)
    await quitar(page, 0)
    await expect(puestas(page)).toHaveCount(2)
    await page.locator('#field-titulo').fill('Excursión 3')
    soltarTodas()
    // El segundo no sale hasta que el formulario ha recibido la respuesta del primero.
    await llegar(2)
    await asentar(page)
    soltar()
    await asentar(page)
    await expect(puestas(page)).toHaveCount(2)
    await quitar(page, 1)
    await quedanAlPublicar(page, [fotos[1]])
  })

  test('al quitar varias seguidas no vuelve ninguna', async ({ page }) => {
    const { pintada, soltar } = await retenerTarjetas(page, fotos.slice(1))
    setTimeout(soltar, 1500)
    await quitar(page, 0)
    await quitar(page, 0)
    await pintada()
    await expect(puestas(page)).toHaveCount(1)
    await quitar(page, 0)
    await quedanAlPublicar(page, [])
  })

  test('al reordenar y quitar no vuelve la quitada', async ({ page }) => {
    const [a, b, c] = fotos
    const { pintada, soltar } = await retenerTarjetas(page, [b, c, a])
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
    await pintada()
    await expect(puestas(page)).toHaveCount(2)
    await quitar(page, 1)
    await quedanAlPublicar(page, [c])
  })

  test('las quitadas no vuelven al guardar tarde el texto de otra', async ({ page }) => {
    const [, b, c] = fotos
    const { llegar, soltarTodas } = await retenerAutoguardados(page)
    await page.locator('#field-titulo').fill('Excursión 2')
    await llegar(1)
    await quitar(page, 0)
    await expect(puestas(page)).toHaveCount(2)
    await asentar(page)
    const { pedida, pintada, soltar } = await retenerTarjetas(page, [c])
    await (await abrirFicha(page, 1)).fill('Grupo en la playa')
    await page.locator('.doc-drawer #action-save').click()
    await pedida
    await cerrarFicha(page)
    // Si le llega otra cosa antes, React aplaza la respuesta tardía y el fallo solo sale a veces.
    await retenerTarjetas(page, fotos)
    await page.locator('#field-titulo').fill('Excursión 3')
    soltarTodas()
    await llegar(2)
    await expect.poll(() => idsGuardados(true), { timeout: 15_000 }).toEqual([b, c])
    await quitar(page, 0)
    await expect(puestas(page)).toHaveCount(1)
    soltar()
    await pintada()
    await quedanAlPublicar(page, [c])
    expect((await payload.findByID({ collection: 'fotos', id: c })).alt).toBe('Grupo en la playa')
  })

  const elegirExistente = async (page: Page, { conTeclado = false } = {}) => {
    const data = await foto(700, 600)
    const file = { data, mimetype: 'image/jpeg', name: 'otra.jpg', size: data.length }
    const existente = (await payload.create({ collection: 'fotos', data: {}, file })).id
    const selector = page.locator('#field-fotos .upload__listToggler')
    await (conTeclado ? selector.press('Enter') : selector.click())
    const primera = page.locator('.list-drawer tbody tr').first().locator('button, a').first()
    await expect(primera).toBeVisible()
    return { existente, primera }
  }

  test('la quitada no vuelve si llega tarde una elegida de las existentes', async ({ page }) => {
    const { existente, primera } = await elegirExistente(page)
    const { pedida, pintada, soltar } = await retenerTarjetas(page, [existente])
    await primera.click()
    await pedida
    await page.locator('.list-drawer__header-close').click()
    await expect(page.locator('.list-drawer')).toHaveCount(0)
    await quitar(page, 0)
    await expect(puestas(page)).toHaveCount(2)
    soltar()
    await pintada()
    await quedanAlPublicar(page, fotos.slice(1))
  })

  test('si se elige una existente mientras entra otra subida, quedan las dos', async ({ page }) => {
    const { abrir, abierto } = cerrojo()
    await page.route(SUBIDA, async (ruta) => {
      await abierto
      await ruta.continue()
    })
    await elegir(page, (await seis()).slice(3, 4))
    const { existente, primera } = await elegirExistente(page)
    abrir()
    await expect(page.getByText('1 foto subida.')).toBeVisible()
    await primera.click()
    await expect(page.locator('.list-drawer')).toHaveCount(0)
    await quedanAlPublicar(page, [...fotos, expect.any(Number), existente])
  })

  test('quitar una antes de que se vea la recién subida no pierde la nueva', async ({ page }) => {
    let nueva = 0
    page.on('response', async (respuesta) => {
      if (SUBIDA.test(respuesta.url())) nueva = (await respuesta.json()).doc.id
    })
    const pedida = cerrojo()
    await page.route(/\/api\/fotos$/, async (ruta) => {
      const respuesta = await ruta.fetch()
      if ((ruta.request().postData() ?? '').includes('limit=4')) {
        pedida.abrir()
        await new Promise((listo) => setTimeout(listo, 1500))
      }
      await ruta.fulfill({ response: respuesta })
    })
    await elegir(page, (await seis()).slice(3, 4))
    await pedida.abierto
    await quitar(page, 0)
    await expect.poll(() => idsGuardados(true), { timeout: 15_000 }).not.toEqual(fotos)
    await quedanAlPublicar(page, [fotos[1], fotos[2], nueva])
  })

  for (const cambio of ['quitar', 'añadir'] as const) {
    test(`la ficha abierta sobrevive a un autoguardado de antes de ${cambio}`, async ({ page }) => {
      const { llegar, soltarTodas } = await retenerAutoguardados(page)
      await page.locator('#field-titulo').fill('Excursión 2')
      await llegar(1)
      if (cambio === 'quitar') await quitar(page, 0)
      else await elegir(page, (await seis()).slice(3, 4))
      const quedan = cambio === 'quitar' ? fotos.slice(1) : [...fotos, expect.any(Number)]
      await expect(puestas(page)).toHaveCount(quedan.length)
      await page.locator('#field-titulo').fill('Excursión 3')
      const alt = await abrirFicha(page, 0)
      await alt.fill('Grupo en la playa')
      soltarTodas()
      await llegar(2)
      await asentar(page)
      await expect(alt).toHaveValue('Grupo en la playa')
      await page.locator('.doc-drawer #action-save').click()
      const editada = cambio === 'quitar' ? fotos[1] : fotos[0]
      await expect
        .poll(async () => (await payload.findByID({ collection: 'fotos', id: editada })).alt)
        .toBe('Grupo en la playa')
      await cerrarFicha(page)
      await quedanAlPublicar(page, quedan)
    })
  }

  test('una foto que entra con la ficha de otra abierta no la cierra', async ({ page }) => {
    const { abrir, abierto } = cerrojo()
    await page.route(SUBIDA, async (ruta) => {
      await abierto
      await ruta.continue()
    })
    await elegir(page, (await seis()).slice(3, 4))
    await expect(fila(page, 'IMG_4.jpg')).toContainText('Subiendo')
    await quitar(page, 0)
    await expect(puestas(page)).toHaveCount(2)
    const alt = await abrirFicha(page, 0)
    await alt.fill('Grupo en la playa')
    abrir()
    await expect
      .poll(() => idsGuardados(true), { timeout: 15_000 })
      .toEqual([fotos[1], fotos[2], expect.any(Number)])
    await expect(alt).toHaveValue('Grupo en la playa')
    await page.locator('.doc-drawer__header-close').click()
    await page.getByRole('button', { name: 'Salir de todos modos' }).click()
    await expect(page.locator('.doc-drawer')).toHaveCount(0)
    await quedanAlPublicar(page, [fotos[1], fotos[2], expect.any(Number)])
  })

  // Al cambiar la lista se cambia el campo entero, y con él desaparece el botón que tenía el foco.
  const elFocoSigueEnFotos = async (page: Page) => {
    await asentar(page)
    const foco = await page.evaluate(() => {
      const [activo, campo] = [document.activeElement!, document.querySelector('#field-fotos')!]
      if (activo === document.body) return 'body'
      return activo.contains(campo) || campo.contains(activo) ? 'campo' : activo.outerHTML
    })
    expect(foco).toBe('campo')
    await page.keyboard.press('Tab')
    await expect(page.locator('#field-fotos :focus')).toHaveCount(1)
  }

  test('al elegir con el teclado, el foco se queda en el campo', async ({ page }) => {
    const { existente, primera } = await elegirExistente(page, { conTeclado: true })
    await primera.focus()
    await page.keyboard.press('Enter')
    await expect(page.locator('.list-drawer')).toHaveCount(0)
    await expect(puestas(page)).toHaveCount(4)
    await elFocoSigueEnFotos(page)
    await quedanAlPublicar(page, [...fotos, existente])
  })

  test('al quitar con el teclado, el foco se queda en el campo', async ({ page }) => {
    await page.locator('#field-fotos button:has(.icon--x)').first().focus()
    await page.keyboard.press('Enter')
    await expect(puestas(page)).toHaveCount(2)
    await elFocoSigueEnFotos(page)
    await quedanAlPublicar(page, fotos.slice(1))
  })

  test('si fallan las tarjetas, vuelven al escribir en otro campo', async ({ page }) => {
    let falladas = 0
    await page.route(/\/api\/fotos$/, (ruta) => (falladas++ ? ruta.fallback() : ruta.abort()))
    await quitar(page, 0)
    await expect.poll(() => falladas).toBe(1)
    await asentar(page)
    await expect(puestas(page)).toHaveCount(0)
    await page.locator('#field-titulo').fill('Excursión 2')
    await expect(puestas(page)).toHaveCount(2, { timeout: 15_000 })
    await quedanAlPublicar(page, fotos.slice(1))
  })

  test('dentro del cajón de otra ficha también se quitan', async ({ page }) => {
    const actividad = await payload.create({
      collection: 'actividades',
      data: { ...ACTIVIDAD, fotos },
    })
    await payload.updateGlobal({
      slug: 'portada',
      data: { frase: 'Hola', actividadDestacada: actividad.id },
    })
    await page.goto('/panel/globals/portada')
    await page
      .locator('#field-actividadDestacada .relationship--single-value__drawer-toggler')
      .click()
    await expect(puestas(page)).toHaveCount(3)
    await quitar(page, 0)
    await expect(puestas(page)).toHaveCount(2)
    await quitar(page, 0)
    await expect(puestas(page)).toHaveCount(1)
    await expect
      .poll(
        async () =>
          (
            await payload.findByID({
              collection: 'actividades',
              id: actividad.id,
              draft: true,
              depth: 0,
            })
          ).fotos,
        { timeout: 15_000 },
      )
      .toEqual([fotos[2]])
    await payload.updateGlobal({ slug: 'portada', data: { actividadDestacada: null } })
    await payload.delete({ collection: 'actividades', id: actividad.id })
  })
})

test.describe('con documentos PDF', () => {
  let docs: number[]
  test.beforeEach(async () => {
    docs = await Promise.all(
      ['Autorización', 'Programa', 'Normas'].map(async (titulo) => {
        const file = { data: pdf(), mimetype: 'application/pdf', name: 'a.pdf', size: pdf().length }
        return (await payload.create({ collection: 'documentos', data: { titulo }, file })).id
      }),
    )
  })
  test.afterEach(() =>
    payload.delete({ collection: 'documentos', where: { id: { exists: true } } }),
  )

  async function abrirPagina(page: Page) {
    const { docs: paginas } = await payload.find({
      collection: 'paginas',
      where: { slug: { equals: 'cookies' } },
    })
    const { id } = paginas[0]
    const data = { titulo: 'Cookies', documentos: docs, _status: 'published' as const }
    await payload.update({ collection: 'paginas', id, data })
    await page.goto(`/panel/collections/paginas/${id}`)
    const equis = page.locator('#field-documentos .icon--x')
    await expect(equis).toHaveCount(3)
    const guardados = async (draft: boolean) =>
      (await payload.findByID({ collection: 'paginas', id, draft, depth: 0 })).documentos
    return { equis, guardados }
  }

  // Quita durante un autoguardado retenido, escribe en otro campo y suelta la respuesta.
  async function quitarConAutoguardadoLento(page: Page, texto: Locator, equis: Locator) {
    const { llegar, soltarTodas } = await retenerAutoguardados(page)
    await texto.fill('Uno')
    await llegar(1)
    const habia = await equis.count()
    await equis.first().click()
    await expect(equis).toHaveCount(habia - 1)
    await texto.fill('Dos')
    soltarTodas()
    await llegar(2)
    await asentar(page)
    await expect(equis).toHaveCount(habia - 1)
  }

  test('en Páginas, el quitado durante un autoguardado no vuelve', async ({ page }) => {
    const { equis, guardados } = await abrirPagina(page)
    await quitarConAutoguardadoLento(page, page.locator('#field-titulo'), equis)
    await expect.poll(() => guardados(true), { timeout: 15_000 }).toEqual(docs.slice(1))
    await page.locator('#action-save').click()
    await expect.poll(() => guardados(false), { timeout: 15_000 }).toEqual(docs.slice(1))
    await expect(equis).toHaveCount(2)
  })

  test('en Páginas, al quitar varios seguidos no vuelve ninguno', async ({ page }) => {
    const { equis, guardados } = await abrirPagina(page)
    const { pintada, soltar } = await retenerTarjetas(page, docs.slice(1), 'documentos')
    setTimeout(soltar, 1500)
    await equis.first().click()
    await equis.first().click()
    await pintada()
    await expect(equis).toHaveCount(1)
    await expect.poll(() => guardados(true), { timeout: 15_000 }).toEqual([docs[2]])
  })

  test('en Actividades, el quitado durante un autoguardado no vuelve', async ({ page }) => {
    const { id } = await payload.create({
      collection: 'actividades',
      data: { ...ACTIVIDAD, documento: docs[0] },
    })
    await page.goto(`/panel/collections/actividades/${id}`)
    const equis = page.locator('#field-documento .icon--x')
    await expect(equis).toHaveCount(1)
    await quitarConAutoguardadoLento(page, page.locator('#field-nombre'), equis)
    const guardada = () =>
      payload.findByID({ collection: 'actividades', id, draft: true, depth: 0 })
    await expect.poll(async () => (await guardada()).nombre, { timeout: 15_000 }).toBe('Dos')
    expect((await guardada()).documento).toBeNull()
    await payload.delete({ collection: 'actividades', id })
  })

  test('desde Páginas se puede subir un PDF nuevo', async ({ page }) => {
    const { equis, guardados } = await abrirPagina(page)
    await page.locator('#field-documentos .upload__createNewToggler').click()
    await page
      .locator('.bulk-upload--add-files input[type=file]')
      .setInputFiles({ name: 'nuevo.pdf', mimeType: 'application/pdf', buffer: pdf() })
    await page.locator('.bulk-upload--file-manager #field-titulo').fill('Nuevo')
    await page
      .locator('.bulk-upload--file-manager')
      .getByRole('button', { name: 'Guardar' })
      .click()
    await expect(equis).toHaveCount(4)
    await expect
      .poll(() => guardados(true), { timeout: 15_000 })
      .toEqual([...docs, expect.any(Number)])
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

test.describe('si no se sube, dice por qué', () => {
  const RECHAZO = 'Motivo inventado que da el servidor.'
  const casos: [string, Parameters<Route['fulfill']>[0] | undefined, RegExp, boolean][] = [
    [
      'el servidor la rechaza',
      { status: 400, json: { errors: [{ message: RECHAZO }] } },
      /^Motivo inventado que da el servidor\.$/,
      false,
    ],
    ['pesa demasiado', { status: 413, body: 'Payload Too Large' }, /pesa demasiado/, false],
    [
      'falla la web',
      { status: 500, json: { errors: [{ message: 'x' }] } },
      /La web ha fallado/,
      true,
    ],
    ['falla el servidor de Vercel', { status: 504, body: 'Gateway' }, /La web ha fallado/, true],
    ['falla la conexión', undefined, /Comprueba la conexión/, true],
  ]
  for (const [nombre, respuesta, mensaje, seReintenta] of casos) {
    test(nombre, async ({ page }) => {
      await nuevaNoticia(page)
      await page.route(SUBIDA, (ruta) => (respuesta ? ruta.fulfill(respuesta) : ruta.abort()))
      await elegir(page, (await seis()).slice(0, 1))
      const estado = fila(page, 'IMG_1.jpg').locator('span').nth(1)
      await expect(estado).toHaveText(mensaje)
      await expect(page.getByRole('button', { name: /Reintentar/ })).toHaveCount(
        seReintenta ? 1 : 0,
      )
      if (!respuesta) return
      await expect(estado).not.toContainText('conexión y')
      expect(await sinDesbordar(page)).toBe(true)
    })
  }
})

test.describe('en una ficha de solo lectura no se puede subir nada', () => {
  const anadir = (page: Page) => page.getByRole('button', { name: 'Añadir fotos' })
  const publicada = async () =>
    (await payload.create({ collection: 'noticias', data: PUBLICADA })).id
  const ocupar = async (id: number) => {
    const [eva] = (
      await payload.find({
        collection: 'personas',
        where: { email: { equals: 'naira@example.com' } },
      })
    ).docs
    await payload.delete({
      collection: 'payload-locked-documents',
      where: { id: { exists: true } },
    })
    await payload.create({
      collection: 'payload-locked-documents',
      data: {
        document: { relationTo: 'noticias', value: id },
        user: { relationTo: 'personas', value: eva.id },
      },
    })
  }

  test('en la papelera', async ({ page }) => {
    const id = await publicada()
    await payload.update({
      collection: 'noticias',
      id,
      data: { deletedAt: new Date().toISOString() },
    })
    await page.goto(`/panel/collections/noticias/trash/${id}`)
    await expect(page.locator('#field-titulo')).toBeDisabled()
    await expect(page.locator('#field-fotos')).toBeVisible()
    await expect(anadir(page)).toHaveCount(0)
  })

  test('si la tiene abierta otra persona, hasta tomar el control', async ({ page }) => {
    const id = await publicada()
    await ocupar(id)
    await page.goto(`/panel/collections/noticias/${id}`)
    await page.getByRole('button', { name: 'Ver solo lectura' }).click()
    await expect(page.locator('#field-titulo')).toBeDisabled()
    await expect(anadir(page)).toHaveCount(0)

    await page.reload()
    await page.getByRole('button', { name: 'Tomar el control' }).click()
    await expect(anadir(page)).toBeEnabled()
    await elegir(page, (await seis()).slice(0, 1))
    await expect.poll(() => anchosGuardados(id), { timeout: 15_000 }).toEqual([ANCHOS[0]])
  })

  test('si otra persona toma el control mientras la tengo abierta', async ({ page }) => {
    const id = await publicada()
    await page.goto(`/panel/collections/noticias/${id}`)
    await expect(anadir(page)).toBeEnabled()
    await page.locator('#field-titulo').fill('Una')
    await expect
      .poll(async () => (await payload.count({ collection: 'payload-locked-documents' })).totalDocs)
      .toBeGreaterThan(0)
    await ocupar(id)
    await page.locator('#field-titulo').fill('Dos')
    await page.getByRole('button', { name: 'Ver solo lectura' }).click()
    await expect(page.locator('#field-titulo')).toBeDisabled()
    await expect(page.locator('#field-fotos')).toBeVisible()
    await expect(page.locator('.subir-fotos')).toHaveCount(0)
  })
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
  // El botón llega pintado del servidor: hasta que React lo toma, la tecla no hace nada.
  await expect
    .poll(() =>
      boton.evaluate((nodo) => Object.keys(nodo).some((k) => k.startsWith('__reactProps'))),
    )
    .toBe(true)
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

test('cada campo dice cómo borrar del todo una foto o un PDF, y ese camino los borra', async ({
  page,
}) => {
  const subir = async (collection: 'documentos' | 'fotos') => {
    const data = collection === 'fotos' ? await foto(900, 700) : pdf()
    const mimetype = collection === 'fotos' ? 'image/jpeg' : 'application/pdf'
    const file = { name: 'x', data, mimetype, size: data.length }
    return (await payload.create({ collection, data: { titulo: 'Bases' } as never, file })).id
  }
  const sinRevalidar = { context: { sinRevalidar: true } }
  const actividad = await payload.create({
    collection: 'actividades',
    data: {
      ...ACTIVIDAD,
      _status: 'draft',
      fotos: [await subir('fotos')],
      documento: await subir('documentos'),
    },
    draft: true,
    ...sinRevalidar,
  })
  await payload.updateGlobal({
    slug: 'portada',
    data: { frase: 'Una frase', foto: await subir('fotos') },
    ...sinRevalidar,
  })
  const { docs } = await payload.update({
    collection: 'paginas',
    where: { slug: { equals: 'cookies' } },
    data: { documentos: [await subir('documentos')] },
    draft: true,
    ...sinRevalidar,
  })
  const casos = [
    [`collections/actividades/${actividad.id}`, 'fotos', 'fotos'],
    [`collections/actividades/${actividad.id}`, 'documento', 'documentos'],
    ['globals/portada', 'foto', 'fotos'],
    [`collections/paginas/${docs[0].id}`, 'documentos', 'documentos'],
  ] as const
  for (const [ruta, campo, coleccion] of casos) {
    await page.goto(`/panel/${ruta}`)
    const caja = page.locator(`#field-${campo}`)
    const lo = coleccion === 'fotos' ? 'la' : 'lo'
    await expect(caja).toContainText(
      `La X solo ${lo} quita de aquí. Para borrar${lo} del todo: lápiz, tres puntos y «Eliminar».`,
    )
    expect(await sinDesbordar(page)).toBe(true)
    const habia = (await payload.count({ collection: coleccion })).totalDocs
    await caja.locator('.upload-relationship-details__edit').click()
    const cajon = page.locator('.drawer--is-open')
    await cajon.locator('.doc-controls__popup button').first().click()
    await page.locator('#action-delete').filter({ hasText: 'Eliminar', visible: true }).click()
    await page.locator('#confirm-action').click()
    await expect
      .poll(async () => (await payload.count({ collection: coleccion })).totalDocs)
      .toBe(habia - 1)
  }
  await payload.delete({ collection: 'actividades', id: actividad.id, ...sinRevalidar })
})
