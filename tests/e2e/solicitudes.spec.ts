import config from '@payload-config'
import { expect, test } from '@playwright/test'
import { getPayload, type Payload } from 'payload'

import { guardarSolicitud } from '../../src/solicitudes/guardar'
import { crearAna, entrarComo } from './entrarComo'

test.use({ viewport: { width: 375, height: 812 }, hasTouch: true })

const CIFRADO = /v1\.[\w-]{16}\./
const CON_FILTRO = ['Estado', 'Tramitada el', 'Recibida el', 'Última modificación', 'ID']
let payload: Payload
let id: number

test.beforeAll(async () => {
  payload = await getPayload({ config })
  await crearAna(payload)
  await payload.delete({ collection: 'solicitudes', where: { id: { exists: true } } })
  await guardarSolicitud(
    payload,
    {
      nombre: 'Inventada Apellidez',
      fechaNacimiento: '2014-05-06T12:00:00.000Z',
      direccion: 'Calle Imaginaria, 7',
      codigoPostal: '38001',
      localidad: 'Santa Cruz de Tenerife',
      tutorNombre: 'Tutora Ficticia',
      tutorCorreo: 'tutora@example.com',
      tutorTelefono: '600 000 123',
      iban: 'ES9121000418450200051332',
      usoImagenes: 'no',
      informacion: false,
      autorizaciones: { texto: '[No] Una pregunta', fecha: new Date().toISOString() },
    },
    crypto.randomUUID(),
  )
  id = (await payload.find({ collection: 'solicitudes' })).docs[0].id
})

test.afterAll(async () => {
  await payload.delete({ collection: 'solicitudes', where: { id: { exists: true } } })
})

test('la lista se filtra por estado y se ordena por fecha, sin buscar por datos personales', async ({
  context,
  page,
}) => {
  await entrarComo(payload, context, 'naira@example.com')
  await page.goto('/panel/collections/solicitudes')
  const fila = page.getByRole('row', { name: /Inventada Apellidez/ })
  await expect(fila).toBeVisible()
  await expect(page.locator('.search-filter input')).toBeHidden()
  await page.locator('#toggle-list-filters').click()
  await page.getByRole('button', { name: 'Añadir filtro' }).click()
  await page.locator('.condition__field .rs__control').click()
  await expect(page.getByRole('option')).toHaveText(CON_FILTRO)
  await page.getByRole('option', { name: 'Estado' }).click()
  await page.locator('.condition__value .rs__control').click()
  await page.getByRole('option', { name: 'Tramitada' }).click()
  await expect(page).toHaveURL(/estado/)
  await expect(fila).toBeHidden()

  await page.goto('/panel/collections/solicitudes')
  await page.locator('#heading-createdAt .sort-column__asc').click()
  await expect(page).toHaveURL(/sort=createdAt/)
  await expect(fila).toBeVisible()
})

test('la cuenta del Naira la encuentra, pide el IBAN y la marca como tramitada', async ({
  context,
  page,
}) => {
  await entrarComo(payload, context, 'naira@example.com')
  await page.goto('/panel')
  await page.getByRole('link', { name: 'Hay 1 solicitud nueva' }).click()
  const fila = page.getByRole('row', { name: /Inventada Apellidez/ })
  await expect(fila).toContainText('1332')
  await expect(fila).toContainText('Nueva')
  await expect(fila).toContainText('No autoriza imágenes')
  expect(await page.content()).not.toMatch(CIFRADO)

  await page.goto(`/panel/collections/solicitudes/${id}`)
  await expect(page.locator('.no-autoriza-imagenes')).toBeVisible()
  await expect(page.locator('#field-nombre')).toBeDisabled()
  const html = await page.content()
  expect(html).not.toMatch(CIFRADO)
  expect(html).not.toContain('ES91')

  await page.getByRole('button', { name: 'Ver IBAN' }).click()
  await expect(page.getByText('ES91 2100 0418 4502 0005 1332')).toBeVisible()

  await page.locator('#field-estado .rs__control').click()
  await page.getByRole('option', { name: 'Tramitada' }).click()
  await page.locator('#action-save').click()
  await expect(page.locator('.payload-toast-container')).toContainText('con éxito')
  const guardada = await payload.findByID({ collection: 'solicitudes', id })
  expect(guardada.estado).toBe('tramitada')
  expect(guardada.tramitadaEn).toBeTruthy()
  expect(guardada.nombre).toBe('Inventada Apellidez')
})

test('para el resto no existe', async ({ context, page }) => {
  await payload.update({ collection: 'solicitudes', id, data: { estado: 'nueva' } })
  await entrarComo(payload, context, 'ana@example.com')
  await page.goto('/panel')
  await expect(page.locator('.espacio-usado')).toBeVisible()
  const inicio = await page.content()
  expect(inicio).not.toContain('collections/solicitudes')
  expect(inicio).not.toContain('Hay 1 solicitud')
  for (const ruta of ['', `/${id}`]) {
    await page.goto(`/panel/collections/solicitudes${ruta}`)
    await expect(page.locator('body')).toBeVisible()
    expect(await page.content()).not.toMatch(/Apellidez|Ficticia|1332/)
  }
})
