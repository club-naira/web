import { createHash } from 'node:crypto'

import antiguas from './antiguas.json' with { type: 'json' }

const ARCHIVOS = /^\/(?:wp-content\/uploads|descargas)\//
const LISTADOS =
  /^\/(?:(?:category|tag|author)\/[^/]|20(?:09|1\d|2[0-6])(?:\/|$)|(?:comments\/)?feed$|page\/\d+$)/
const FICHA_NUEVA = /^\/(?:noticias|actividades)\/(?!feed$)[^/]+$/

export const caminoLimpio = (camino: string): string =>
  decodeURIComponent(camino)
    .normalize('NFC')
    .toLowerCase()
    .replace(/\/+/g, '/')
    .replace(/^\/nueva(?=\/|$)/, '')
    .replace(/\/$/, '') || '/'

// El repositorio es público y hay direcciones antiguas con nombres de personas: solo se guarda su huella.
export const huella = (camino: string): string =>
  createHash('sha256').update(camino).digest('hex').slice(0, 16)

function buscar(ruta: string, direcciones: Record<string, string | undefined>) {
  const { pathname, searchParams } = new URL(ruta.replace(/^\/+/, '/'), 'http://antigua')
  const camino = caminoLimpio(pathname)
  if (camino === '/' || camino === '/index.php') {
    const id = searchParams.get('p') ?? searchParams.get('page_id')
    return direcciones[`/?p=${id}`] ?? '/'
  }
  if (ARCHIVOS.test(camino)) return '/'
  if (LISTADOS.test(camino)) return '/noticias'
  // «*» es la propia dirección que se visita.
  const destinoDe = (antigua: string) =>
    direcciones[huella(antigua)]?.replace('*', () => antigua.slice(1))
  const destino = destinoDe(camino)
  if (destino) return destino
  // Lo que cuelga de una dirección antigua: sus fotos, su «feed», sus comentarios.
  return FICHA_NUEVA.test(camino) ? undefined : destinoDe(`/${camino.split('/')[1]}`)
}

export function destinoAntiguo(
  ruta: string,
  direcciones: Record<string, string | undefined> = antiguas,
): string | null {
  try {
    const destino = buscar(ruta, direcciones)
    return destino && destino.split('?')[0] !== ruta.split('?')[0] ? destino : null
  } catch {
    return null
  }
}
