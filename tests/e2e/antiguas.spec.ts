import config from '@payload-config'
import { type APIRequestContext, expect, test } from '@playwright/test'
import { getPayload, type Payload } from 'payload'

import { caminosAntiguos, leerCopia } from '../../src/traspaso/copia'
import antiguas from '../../src/web/antiguas.json' with { type: 'json' }
import { crearAna, entrarComo } from './entrarComo'

let payload: Payload

const estado = async (request: APIRequestContext, ruta: string) => {
  const respuesta = await request.get(ruta)
  return { estado: respuesta.status(), final: respuesta.url().replace(process.env.URL_WEB!, '') }
}

async function ponerPagina(request: APIRequestContext, slug: string, _status: string) {
  const { docs } = await payload.find({
    collection: 'paginas',
    where: { slug: { equals: slug } },
    limit: 1,
  })
  const respuesta = await request.patch(`/api/paginas/${docs[0].id}`, {
    data: { _status },
    headers: { Origin: process.env.URL_WEB! },
  })
  expect(respuesta.ok()).toBe(true)
}

test.beforeAll(async () => {
  payload = await getPayload({ config })
  await crearAna(payload)
})

test.beforeEach(({ context }) => entrarComo(payload, context, 'ana@example.com'))

// Las demás direcciones no se escriben aquí: con COPIA_ANTIGUA=<carpeta> se prueban todas.
const GENERICAS = [
  '/organizacion',
  '/familias',
  '/estudio',
  '/primaria',
  '/multimedia',
  '/hazte-socia',
]

test('cada dirección antigua lleva a una página que existe, también con barra final', async ({
  request,
}) => {
  test.setTimeout(240_000)
  const copia = process.env.COPIA_ANTIGUA
  const numeros = Object.keys(antiguas).filter((clave) => clave.startsWith('/?p='))
  const caminos = copia
    ? Object.keys(caminosAntiguos(await leerCopia(copia)))
    : [...GENERICAS, ...numeros]
  const rutas = caminos
    .filter((ruta) => ruta !== '/')
    .flatMap((ruta) =>
      ruta.includes('?') ? [ruta] : [`${ruta}/`, ...(ruta === '/hazte-socia' ? [] : [ruta])],
    )
  const fallan: string[] = []
  for (let i = 0; i < rutas.length; i += 20) {
    const resultados = await Promise.all(rutas.slice(i, i + 20).map((r) => estado(request, r)))
    resultados.forEach((r, n) => r.estado !== 200 && fallan.push(`${rutas[i + n]}: ${r.estado}`))
  }
  expect(fallan).toEqual([])
})

test('una página fija sin publicar lleva a la portada; publicada, se ve', async ({
  page,
  request,
}) => {
  await ponerPagina(page.request, 'privacidad', 'draft')
  for (const ruta of ['/politica-de-privacidad/', '/privacidad', '/?page_id=2711']) {
    expect(await estado(request, ruta), ruta).toEqual({ estado: 200, final: '/' })
  }
  const salto = await request.get('/privacidad', { maxRedirects: 0 })
  expect(salto.status()).toBe(307)
  await ponerPagina(page.request, 'privacidad', 'published')
  for (const ruta of ['/politica-de-privacidad/', '/privacidad', '/?page_id=2711']) {
    expect(await estado(request, ruta), ruta).toEqual({ estado: 200, final: '/privacidad' })
  }
  await ponerPagina(page.request, 'privacidad', 'draft')
})

test('«Hazte socia» retirada da 404, pero sus enlaces antiguos llegan a la portada', async ({
  page,
  request,
}) => {
  await ponerPagina(page.request, 'hazte-socia', 'draft')
  expect((await estado(request, '/hazte-socia')).estado).toBe(404)
  for (const ruta of ['/hazte-socia/', '/Hazte-Socia', '/?page_id=3274']) {
    expect(await estado(request, ruta), ruta).toEqual({ estado: 200, final: '/' })
  }
  const enElMenu = page.getByRole('navigation', { name: 'Principal' }).getByText('Hazte socia')
  await ponerPagina(page.request, 'hazte-socia', 'published')
  // Sin la de privacidad es como si siguiera retirada: tampoco hay un enlace que dé 404.
  expect((await estado(request, '/hazte-socia')).estado).toBe(404)
  expect(await estado(request, '/hazte-socia/')).toEqual({ estado: 200, final: '/' })
  await page.goto('/')
  await expect(enElMenu).toHaveCount(0)
  await ponerPagina(page.request, 'privacidad', 'published')
  await page.goto('/hazte-socia/')
  await expect(page.getByRole('button', { name: 'Enviar' })).toBeVisible()
  await expect(enElMenu).toBeVisible()
  await ponerPagina(page.request, 'hazte-socia', 'draft')
  await ponerPagina(page.request, 'privacidad', 'draft')
})

test('los archivos sueltos van a la portada y lo que nunca existió da 404', async ({ request }) => {
  expect(await estado(request, '/wp-content/uploads/x.jpg')).toEqual({ estado: 200, final: '/' })
  for (const ruta of ['/no-existe-de-verdad', '/no-existe-de-verdad/', '/noticias/no-existe']) {
    expect((await estado(request, ruta)).estado, ruta).toBe(404)
  }
  expect((await request.get('/%E0%A4%A')).status()).toBe(404)
  const uno = await request.get('/no-existe-1')
  const otro = await request.get('/no-existe-2')
  expect(uno.headers()['x-nextjs-cache']).toBeTruthy()
  expect(otro.headers()['x-nextjs-cache']).toBe('HIT')
})

test('el panel, la API y las rutas internas no pasan por las direcciones antiguas', async ({
  page,
  request,
}) => {
  const icono = (await (await request.get('/contacto')).text()).match(
    /<link rel="icon" href="([^"]+)"/,
  )
  expect(icono?.[1]).toBe('/simbolo.png')
  expect((await request.get(icono![1])).headers()['content-type']).toBe('image/png')
  expect((await request.get('/robots.txt')).status()).toBe(200)
  expect((await request.get('/api/no-existe/nada')).headers()['content-type']).toContain('json')
  for (const ruta of ['/panel', '/panel/', '/panel/collections/noticias']) {
    expect((await page.goto(ruta))!.status(), ruta).toBe(200)
  }
  await expect(page.getByRole('heading', { level: 1 })).toContainText('Noticias')
  await expect(page.locator('.nav__wrap')).not.toContainText('Traspaso')
})
