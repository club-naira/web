import { type NextRequest, NextResponse } from 'next/server'

import { PAGINAS } from './colecciones/paginasFijas'
import { destinoAntiguo } from './web/redirigir'

export const config = {
  matcher:
    '/((?!(?:panel|api|acceso|cron|vista-previa|estatico|_next)(?:/|$)|robots\\.txt$|simbolo\\.png$).*)',
}

const FIJAS = new Set(['/', '/horarios', '/contacto', ...PAGINAS.map(({ slug }) => `/${slug}`)])
const esDeLaWeb = (ruta: string) =>
  FIJAS.has(ruta) || /^\/(?:noticias|actividades)(?:\/[^/]+)?$/.test(ruta)

const seDescodifica = (ruta: string) => {
  try {
    return Boolean(decodeURIComponent(ruta))
  } catch {
    return false
  }
}

export function proxy({ nextUrl, url }: NextRequest) {
  const { pathname, search } = nextUrl
  // Mal codificada: Next respondería con un 500.
  if (!seDescodifica(pathname)) return new NextResponse('No encontrada', { status: 404 })
  const destino = destinoAntiguo(pathname + search)
  if (destino) return NextResponse.redirect(new URL(destino, url), 307)

  const ruta = pathname.replace(/(?<=.)\/$/, '')
  // Una sola página guardada para todo lo que no existe, en vez de una por cada dirección que prueben.
  if (!esDeLaWeb(ruta)) return NextResponse.rewrite(new URL('/no/existe', url))
  if (ruta !== pathname) return NextResponse.redirect(new URL(ruta, url), 307)
}
