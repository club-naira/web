import { access, readFile } from 'node:fs/promises'
import path from 'node:path'

import sharp from 'sharp'

import { PAGINAS } from '@/colecciones/paginasFijas'
import { diaEnCanarias } from '@/web/fechas'
import { caminoLimpio, huella } from '@/web/redirigir'

export type Entrada = {
  id: number
  slug: string
  link: string
  date_gmt: string
  title: { rendered: string }
  content: { rendered: string }
  featured_media: number
}
type Medio = { id: number; link: string; source_url: string }

export type Copia = {
  carpeta: string
  noticias: Entrada[]
  paginas: Entrada[]
  medios: Medio[]
}

const DESDE = '2025-01-01'

// Cada página nueva, con las antiguas que recoge. Con su número, las que llevan un nombre en la dirección.
export const DE_PAGINAS: Record<string, (number | string)[]> = {
  'quienes-somos': ['quienes-somos', 'organizacion'],
  'proyecto-educativo': ['proyecto-educativo', 'formacion-de-pequenas-lideres'],
  familias: ['familias', 'actividades-de-madres', 'piensa-family'],
  'formacion-cristiana': [420, 440],
  'hazte-socia': ['hazte-socia'],
  'aviso-legal': ['aviso-legal'],
  privacidad: ['politica-de-privacidad'],
  cookies: ['politica-de-cookies'],
}
export const DE_ACTIVIDADES = [
  'campamentos-de-verano',
  'voluntariado',
  'estudio',
  'proyecto-de-estudio-summa',
]
export const DE_HORARIOS = [
  'primaria',
  'next-generation-people',
  '3o-4o-de-eso-y-bachillerato',
  'universitarias',
]

// Su dirección lleva el nombre de una persona y con «?p=» habría que escribirla.
const NOTICIAS_CON_NOMBRE = [6186]

const DESTINO_DE_PAGINA = new Map<number | string, string>([
  ...Object.entries(DE_PAGINAS).flatMap(([nueva, antiguas]) =>
    antiguas.map((antigua) => [antigua, `/${nueva}`] as const),
  ),
  ...DE_ACTIVIDADES.map((slug) => [slug, '/actividades'] as const),
  ...DE_HORARIOS.map((slug) => [slug, '/horarios'] as const),
  ['hazte-socia', '/hazte-socia?antigua'],
  ['contacto-donde-estamos', '/contacto'],
  ['noticias', '/noticias'],
  ['multimedia', '/noticias'],
  ['inicio', '/'],
])

export async function leerCopia(carpeta: string): Promise<Copia> {
  const leer = async (nombre: string) =>
    JSON.parse(await readFile(path.join(carpeta, 'datos', `${nombre}.json`), 'utf8'))
  return {
    carpeta,
    noticias: await leer('posts'),
    paginas: await leer('pages'),
    medios: await leer('media'),
  }
}

// WordPress guarda la hora local con un desfase fijo que en invierno no es el de Canarias.
export const diaDe = ({ date_gmt }: Entrada) => diaEnCanarias(new Date(`${date_gmt}Z`))

export const noticiasQueEntran = ({ noticias }: Copia): Entrada[] =>
  noticias
    .filter((noticia) => diaDe(noticia) >= DESDE)
    .sort((a, b) => a.date_gmt.localeCompare(b.date_gmt))

export function caminosAntiguos(copia: Copia): Record<string, string> {
  const entran = new Set(noticiasQueEntran(copia))
  const camino = ({ link }: { link: string }) => caminoLimpio(new URL(link).pathname)
  const direcciones: Record<string, string> = {}

  for (const medio of copia.medios) {
    const [primero, segundo] = camino(medio).slice(1).split('/')
    if (!segundo) direcciones[camino(medio)] = '/'
    // Aquí la dirección antigua tiene la forma de una ficha nueva: hay que nombrarla.
    else if (['noticias', 'actividades'].includes(primero)) {
      direcciones[camino(medio)] = `/${primero}`
    }
  }
  for (const noticia of copia.noticias) {
    direcciones[camino(noticia)] = entran.has(noticia) ? `/noticias/${noticia.slug}` : '/noticias'
  }
  for (const pagina of copia.paginas) {
    const destino = DESTINO_DE_PAGINA.get(pagina.slug) ?? DESTINO_DE_PAGINA.get(pagina.id)
    if (!destino) throw new Error(`La página antigua «${pagina.slug}» no tiene destino`)
    direcciones[camino(pagina)] = destino
    direcciones[`/${pagina.slug}`] = destino
  }
  for (const nueva of [
    'noticias',
    'actividades',
    'horarios',
    'contacto',
    ...PAGINAS.map((p) => p.slug),
  ]) {
    const ruta = `/${nueva}`
    if (direcciones[ruta] && !direcciones[ruta].startsWith(`${ruta}?`)) direcciones[ruta] = ruta
  }
  for (const ficha of [...copia.noticias, ...copia.paginas]) {
    direcciones[`/?p=${ficha.id}`] = NOTICIAS_CON_NOMBRE.includes(ficha.id)
      ? '/noticias'
      : direcciones[camino(ficha)]
  }
  return direcciones
}

// Lo que se publica en `antiguas.json`.
export function direccionesAntiguas(copia: Copia): Record<string, string> {
  return Object.fromEntries(
    Object.entries(caminosAntiguos(copia))
      .map(([camino, destino]) =>
        camino.startsWith('/?p=')
          ? [camino, destino]
          : [huella(camino), destino === `/noticias${camino}` ? '/noticias/*' : destino],
      )
      .sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0)),
  )
}

export const esArchivoSubido = (url: string) => /\/wp-content\/uploads\//.test(url)

const existe = (ruta: string) =>
  access(ruta).then(
    () => true,
    () => false,
  )

// La versión más grande que haya en la copia. Las recortadas a mano («-e174…») son otra foto.
export async function original(carpeta: string, url: string): Promise<string | undefined> {
  const archivos = path.resolve(carpeta, 'archivos')
  const relativa = decodeURI(url)
    .split(/[?#]/)[0]
    .split(/\/wp-content\/uploads\//)
    .at(1)
  if (!relativa) return
  const tal = path.resolve(archivos, relativa)
  if (!tal.startsWith(archivos + path.sep)) return
  const { dir, name, ext } = path.parse(tal)
  const base = name.replace(/-\d+x\d+$/, '').replace(/-(?:scaled|rotated)$/, '')
  const candidatas = [name, base, `${base}-scaled`, `${base}-rotated`]
  let mejor: { ruta: string; puntos: number } | undefined
  for (const ruta of new Set(candidatas.map((nombre) => path.join(dir, nombre + ext)))) {
    if (!(await existe(ruta))) continue
    const { width, height } = await sharp(ruta)
      .metadata()
      .catch(() => ({ width: 0, height: 0 }))
    const puntos = width * height
    if (!mejor || puntos > mejor.puntos) mejor = { ruta, puntos }
  }
  return mejor?.ruta
}
