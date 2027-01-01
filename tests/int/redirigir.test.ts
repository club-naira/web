import { readdir } from 'node:fs/promises'

import { unstable_doesMiddlewareMatch as pasaPorElProxy } from 'next/experimental/testing/server'
import { NextRequest } from 'next/server'
import { describe, expect, test } from 'vitest'

import { PAGINAS } from '@/colecciones/paginasFijas'
import { config, proxy } from '@/proxy'
import antiguas from '@/web/antiguas.json'
import { destinoAntiguo, huella } from '@/web/redirigir'

const SITIO = 'http://localhost:3000'
const pedir = (ruta: string) => proxy(new NextRequest(SITIO + ruta))

const INVENTADAS = {
  [huella('/merienda-inventada')]: '/noticias/*',
  [huella('/noticia-vieja')]: '/noticias',
  [huella('/señales')]: '/noticias',
  '/?p=101': '/noticias/merienda-inventada',
}

describe('destinoAntiguo', () => {
  test.each([
    ['/merienda-inventada', '/noticias/merienda-inventada'],
    ['/merienda-inventada/', '/noticias/merienda-inventada'],
    ['/Merienda-Inventada/', '/noticias/merienda-inventada'],
    ['/merienda-inventada/feed/', '/noticias/merienda-inventada'],
    ['/merienda-inventada/attachment/123/', '/noticias/merienda-inventada'],
    ['/Nueva/merienda-inventada/', '/noticias/merienda-inventada'],
    ['/?p=101', '/noticias/merienda-inventada'],
    ['/?p=101&fbclid=secreto', '/noticias/merienda-inventada'],
    ['/noticia-vieja/', '/noticias'],
    ['/noticia-vieja/feed/', '/noticias'],
    ['/noticias/merienda-inventada', null],
    ['/merienda-inventada-2', null],
    ['/*', null],
    [`/${huella('/merienda-inventada')}`, null],
  ])('inventadas: %s → %s', (ruta, destino) =>
    expect(destinoAntiguo(ruta, INVENTADAS)).toBe(destino),
  )

  test.each([
    ['/organizacion/', '/quienes-somos'],
    ['/quienes-somos/', '/quienes-somos'],
    ['/?page_id=271', '/quienes-somos'],
    ['/politica-de-privacidad/?utm_source=x', '/privacidad'],
    ['/primaria/', '/horarios'],
    ['/estudio', '/actividades'],
    ['/actividades/', '/actividades'],
    ['/contacto-donde-estamos/', '/contacto'],
    ['/hazte-socia/', '/hazte-socia?antigua'],
    ['/?page_id=3274', '/hazte-socia?antigua'],
    ['/category/noticias/', '/noticias'],
    ['/category/noticias/page/3/', '/noticias'],
    ['/tag/inventada/', '/noticias'],
    ['/author/quien-sea/', '/noticias'],
    ['/2022/', '/noticias'],
    ['/2022/05/', '/noticias'],
    ['/2022/05/13/', '/noticias'],
    ['/feed/', '/noticias'],
    ['/comments/feed/', '/noticias'],
    ['/page/2/', '/noticias'],
    ['/noticias/page/2/', '/noticias'],
    ['/noticias/feed/', '/noticias'],
    ['/inicio', '/'],
    ['/index.php', '/'],
    ['/wp-content/uploads/x.jpg', '/'],
    ['/wp-content/uploads/2017/03/Inventaci%C3%B3n.pdf', '/'],
    ['//wp-content/uploads/x.jpg', '/'],
    ['/Nueva/wp-content/uploads/x.jpg', '/'],
    ['/descargas/x.pdf', '/'],
  ])('%s → %s', (ruta, destino) => expect(destinoAntiguo(ruta)).toBe(destino))

  test.each([
    '/',
    '/?p=99999999',
    '/?s=algo',
    '/noticias',
    '/noticias/merienda-inventada',
    '/noticias/page',
    '/actividades/campamento',
    '/contacto',
    '/quienes-somos',
    '/quienes-somos?utm_source=x',
    '/hazte-socia',
    '/hazte-socia?antigua',
    '/privacidad',
    '/no-existe-de-verdad',
    '/no-existe-de-verdad/feed/',
    '/category',
    '/2031/',
    '/wp-admin',
    '/constructor',
    '/__proto__',
    '/%E0%A4%A',
  ])('%s no se mueve', (ruta) => expect(destinoAntiguo(ruta)).toBeNull())

  test('las direcciones con acentos llegan igual codificadas o sin codificar', () => {
    for (const ruta of ['/señales', '/se%C3%B1ales/', '/SE%C3%91ALES', '/sen%CC%83ales']) {
      expect(destinoAntiguo(ruta, INVENTADAS), ruta).toBe('/noticias')
    }
  })

  test('ningún destino necesita un segundo salto', () => {
    for (const destino of new Set(Object.values<string>(antiguas))) {
      expect(destinoAntiguo(destino), destino).toBeNull()
    }
  })
})

test('antiguas.json está ordenado y solo lleva huellas, números y destinos', () => {
  const claves = Object.keys(antiguas)
  expect(claves).toEqual(claves.toSorted())
  const nuevas = ['', 'noticias', 'actividades', 'horarios', 'contacto', 'hazte-socia?antigua']
  const conocidas = [...nuevas, ...PAGINAS.map(({ slug }) => slug)].map((ruta) => `/${ruta}`)
  for (const [clave, destino] of Object.entries<string>(antiguas)) {
    expect(clave).toMatch(/^(?:[0-9a-f]{16}|\/\?p=\d+)$/)
    if (/^\/noticias\/[a-z0-9-]+$/.test(destino)) expect(clave).toMatch(/^\/\?p=/)
    else if (destino !== '/noticias/*') expect(conocidas).toContain(destino)
  }
  expect(claves.filter((clave) => clave.startsWith('/?p='))).toHaveLength(229 + 25)
  expect(Object.values(antiguas).filter((destino) => destino === '/noticias/*')).toHaveLength(25)
})

describe('el proxy', () => {
  test('manda lo antiguo a su sitio con un 307 y sin arrastrar la consulta', () => {
    const respuesta = pedir('/organizacion/?fbclid=secreto&email=ana@example.com')
    expect(respuesta?.status).toBe(307)
    expect(respuesta?.headers.get('location')).toBe(`${SITIO}/quienes-somos`)
  })

  test('quita la barra final a las direcciones nuevas', () => {
    for (const ruta of ['/horarios', '/noticias/una-nueva', '/formacion-cristiana']) {
      const respuesta = pedir(`${ruta}/`)
      expect(respuesta?.status).toBe(307)
      expect(respuesta?.headers.get('location')).toBe(SITIO + ruta)
    }
  })

  test('todo lo que no existe comparte una sola página, sea cual sea la dirección', () => {
    const paginas = ['/no-existe', '/no-existe/', '/wp-login.php', '/a/b/c', '//example.com/'].map(
      (ruta) => pedir(ruta)?.headers.get('x-middleware-rewrite'),
    )
    expect(new Set(paginas).size).toBe(1)
    expect(paginas[0]).toMatch(SITIO)
  })

  test('deja pasar cada página de la web', async () => {
    const carpetas = await readdir('src/app/(web)', { withFileTypes: true })
    const fijas = carpetas.filter((d) => d.isDirectory() && !d.name.startsWith('['))
    expect(fijas.length).toBeGreaterThan(4)
    const rutas = [...fijas.map(({ name }) => name), ...PAGINAS.map(({ slug }) => slug), '']
    for (const ruta of rutas) expect(pedir(`/${ruta}`), ruta).toBeUndefined()
    for (const ruta of ['/noticias/una', '/actividades/una']) expect(pedir(ruta)).toBeUndefined()
  })

  test.each([
    ['/', true],
    ['/merienda-inventada/', true],
    ['/panel-de-madera', true],
    ['/panel', false],
    ['/panel/collections/noticias', false],
    ['/panel/', false],
    ['/api/fotos/file/x.webp', false],
    ['/acceso/google/retorno', false],
    ['/cron/diario', false],
    ['/vista-previa', false],
    ['/_next/static/x.js', false],
    ['/simbolo.png', false],
    ['/estatico/letra.woff2', false],
    ['/estatico/fotos/grupo.webp', false],
    ['/estatico-inventado', true],
    ['/robots.txt', false],
  ])('%s → pasa por él: %s', (url, pasa) =>
    expect(pasaPorElProxy({ config, url, nextConfig: {} })).toBe(pasa),
  )
})
