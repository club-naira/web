import config from '@payload-config'
import { PHASE_PRODUCTION_BUILD } from 'next/constants'
import { draftMode, headers } from 'next/headers'
import { getPayload, type Where } from 'payload'
import { cache } from 'react'

import { PAGINAS } from '@/colecciones/Paginas'
import { urlFoto } from '@/fotos/urlFoto'
import type { Actividad, Documento, Foto, Noticia, Pagina } from '@/payload-types'

export type Imagen = { src: string; grande: string; ancho: number; alto: number; alt: string }

type Referencia = number | { id: number } | null | undefined

const idDe = (referencia: Referencia) =>
  typeof referencia === 'object' ? referencia?.id : referencia

// Solo se ven borradores con el modo borrador y además una sesión del panel.
const contexto = cache(async () => {
  const payload = await getPayload({ config })
  const user = (await draftMode()).isEnabled
    ? (await payload.auth({ headers: await headers() })).user
    : null
  return { payload, acceso: { overrideAccess: false, user, draft: Boolean(user) } }
})

// Sin JavaScript, la respuesta a un formulario es la página pintada otra vez: si falla la base,
// sale con esta reserva para no perder lo escrito. Al compilar, `headers` la haría dinámica.
export const siEsUnEnvio =
  <T>(reserva: T) =>
  async (error: unknown): Promise<T> => {
    if (process.env.NEXT_PHASE === PHASE_PRODUCTION_BUILD) throw error
    const cabeceras = await headers().catch(() => null)
    if (cabeceras?.get('content-type')?.startsWith('multipart/form-data')) return reserva
    throw error
  }

export const enVistaPrevia = async () => (await contexto()).acceso.draft

// Las fotos y los documentos no se leen sin sesión: se piden aparte y solo los de una ficha ya visible.
async function porId<T extends Documento | Foto>(
  coleccion: 'documentos' | 'fotos',
  referencias: Referencia[],
): Promise<T[]> {
  const ids = referencias.map(idDe).filter((id) => id != null)
  if (!ids.length) return []
  const { payload } = await contexto()
  const { docs } = await payload.find({
    collection: coleccion,
    where: { id: { in: ids } },
    overrideAccess: true,
    depth: 0,
    pagination: false,
  })
  const encontrados = new Map(docs.map((doc) => [doc.id, doc as T]))
  return ids.flatMap((id) => encontrados.get(id) ?? [])
}

function aImagen(foto: Foto, titulo: string): Imagen {
  const medidas = foto.sizes?.pequena?.url ? foto.sizes.pequena : foto
  return {
    src: urlFoto(foto, 'pequena'),
    grande: urlFoto(foto, 'grande'),
    ancho: medidas.width!,
    alto: medidas.height!,
    alt: foto.alt?.trim() || `Foto de ${titulo}`,
  }
}

const imagenes = async (referencias: Referencia[], titulo: string) =>
  (await porId<Foto>('fotos', referencias)).map((foto) => aImagen(foto, titulo))

const documentos = async (referencias: Referencia[]) =>
  (await porId<Documento>('documentos', referencias)).map(({ titulo, url }) => ({
    titulo,
    url: url!,
  }))

async function buscar<T>(
  coleccion: 'actividades' | 'noticias' | 'paginas',
  { where, sort, limit = 0 }: { where: Where; sort: string; limit?: number },
): Promise<T[]> {
  const { payload, acceso } = await contexto()
  const { docs } = await payload.find({
    collection: coleccion,
    ...acceso,
    where,
    sort,
    limit,
    pagination: false,
    depth: 0,
  })
  return docs as T[]
}

// Dos borradores sin publicar pueden compartir dirección: gana el último que se ha tocado.
const porDireccion = async <T>(coleccion: 'actividades' | 'noticias' | 'paginas', slug: string) =>
  (
    await buscar<T>(coleccion, {
      where: { slug: { equals: slug } },
      sort: '-updatedAt',
      limit: 1,
    })
  ).at(0)

const resumenDeNoticia = ({ slug, titulo, fecha }: Noticia) => ({ slug: slug!, titulo, fecha })

export async function ultimasNoticias(limite = 0) {
  const noticias = await buscar<Noticia>('noticias', {
    where: { slug: { exists: true } },
    sort: '-fecha',
    limit: limite,
  })
  const portadas = await porId<Foto>(
    'fotos',
    noticias.map((noticia) => noticia.fotos?.[0]),
  )
  return noticias.map((noticia) => {
    const id = idDe(noticia.fotos?.[0])
    const foto = portadas.find((portada) => portada.id === id)
    return { ...resumenDeNoticia(noticia), foto: foto && aImagen(foto, noticia.titulo) }
  })
}

export const noticia = cache(async (slug: string) => {
  const ficha = await porDireccion<Noticia>('noticias', slug)
  if (!ficha) return null
  return {
    ...resumenDeNoticia(ficha),
    texto: ficha.texto,
    video: ficha.video,
    fotos: await imagenes(ficha.fotos ?? [], ficha.titulo),
  }
})

const resumenDeActividad = ({ slug, nombre, cuando, resumen }: Actividad) => ({
  slug: slug!,
  nombre,
  cuando,
  resumen,
})

// Con sesión el acceso lo deja ver todo: «Se ofrece ahora» se filtra también aquí.
const ofrecidas = async (where: Where) =>
  buscar<Actividad>('actividades', {
    where: { and: [{ seOfrece: { equals: true } }, { slug: { exists: true } }, where] },
    sort: '_order',
  })

export const actividadesOfrecidas = async () => (await ofrecidas({})).map(resumenDeActividad)

export const actividad = cache(async (slug: string) => {
  const ficha = await porDireccion<Actividad>('actividades', slug)
  if (!ficha || (!ficha.seOfrece && !(await enVistaPrevia()))) return null
  return {
    ...resumenDeActividad(ficha),
    grupos: ficha.grupos,
    texto: ficha.texto,
    fotos: await imagenes(ficha.fotos ?? [], ficha.nombre),
    documentos: await documentos([ficha.documento]),
  }
})

export const pagina = cache(async (slug: string) => {
  if (!PAGINAS.some((fija) => fija.slug === slug)) return null
  const ficha = await porDireccion<Pagina>('paginas', slug)
  if (!ficha) return null
  return {
    titulo: ficha.titulo,
    texto: ficha.texto,
    fotos: await imagenes(ficha.fotos ?? [], ficha.titulo),
    documentos: await documentos(ficha.documentos ?? []),
  }
})

export async function paginasVisibles() {
  const fichas = await buscar<Pagina>('paginas', { where: {}, sort: 'id' })
  const hayPrivacidad = fichas.some(({ slug }) => slug === 'privacidad')
  return fichas
    .filter(({ slug }) => slug !== 'hazte-socia' || hayPrivacidad)
    .map(({ slug, titulo }) => ({ slug: slug!, titulo }))
}

export const horarios = cache(async () => {
  const { payload, acceso } = await contexto()
  const { filas } = await payload.findGlobal({ slug: 'horarios', ...acceso, depth: 0 })
  return filas ?? []
})

export const datosClub = cache(async () => {
  const { payload, acceso } = await contexto()
  const datos = await payload.findGlobal({ slug: 'datos-club', ...acceso, depth: 0 })
  const { telefono, direccion, correo, mapa, instagram, facebook, youtube } = datos
  return { telefono, direccion, correo, mapa, instagram, facebook, youtube }
})

export async function portada() {
  const { payload, acceso } = await contexto()
  const { frase, foto, actividadDestacada } = await payload.findGlobal({
    slug: 'portada',
    ...acceso,
    depth: 0,
  })
  const id = idDe(actividadDestacada)
  const destacada = id ? (await ofrecidas({ id: { equals: id } })).at(0) : undefined
  return {
    frase,
    foto: (await imagenes([foto], 'la portada')).at(0),
    destacada: destacada && resumenDeActividad(destacada),
  }
}
