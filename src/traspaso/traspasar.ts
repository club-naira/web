import { createHash } from 'node:crypto'
import { readdir, readFile, rm } from 'node:fs/promises'
import path from 'node:path'

import { sql } from '@payloadcms/db-postgres'
import {
  APIError,
  commitTransaction,
  createLocalReq,
  initTransaction,
  killTransaction,
  type Payload,
  type PayloadRequest,
  type RequestContext,
} from 'payload'

import { carpetaDeArchivos, limpiarEnviados } from '@/fotos/archivos'
import type { Noticia } from '@/payload-types'
import { destinoAntiguo } from '@/web/redirigir'

import {
  type Copia,
  DE_ACTIVIDADES,
  DE_HORARIOS,
  DE_PAGINAS,
  diaDe,
  direccionesAntiguas,
  type Entrada,
  esArchivoSubido,
  noticiasQueEntran,
  original,
} from './copia'
import { aBloques, decodificar, type Nodo, parrafo, textoDe, titular } from './texto'

// Su mensaje no lleva datos: se puede enseñar.
export class NoEmpieza extends Error {}

const LIMITE_DE_ESCRITURAS = 1000
const FOTOS_POR_FICHA = 40

type Foto = { ruta: string; huella: string }
type Ficha = {
  coleccion: 'actividades' | 'noticias' | 'paginas'
  slug: string
  titulo: string
  fecha: string
  bloques: Nodo[]
  videos: string[]
  fotos: Foto[]
}

export type Plan = { fichas: Ficha[]; avisos: string[] }

const sinAdornos = (texto: string) =>
  texto
    .normalize('NFD')
    .replace(/[^\p{L}\p{N}]/gu, '')
    .toLowerCase()

const comoTexto = (bloques: Nodo[]): Noticia['texto'] =>
  ({
    root: { type: 'root', version: 1, direction: null, format: '', indent: 0, children: bloques },
  }) as Noticia['texto']

// Las cuotas solo están en la configuración del formulario antiguo, no en el texto de la página.
const cuotas = (html: string): string => {
  const [, lista] = html.match(/"default":("<ul>(?:[^"\\]|\\.)*")/) ?? []
  return lista ? JSON.parse(lista) : ''
}

export async function planear(copia: Copia): Promise<Plan> {
  const avisos: string[] = []
  const direcciones = direccionesAntiguas(copia)
  const urlDeMedio = new Map(copia.medios.map((medio) => [medio.id, medio.source_url]))

  const enlazar = (url: string): string | null => {
    if (!URL.canParse(url, 'https://clubnaira.es')) return null
    const { protocol, hostname, pathname, search, href } = new URL(url, 'https://clubnaira.es')
    if (protocol === 'mailto:' || protocol === 'tel:') return href
    if (protocol !== 'https:' && protocol !== 'http:') return null
    if (!/^(?:www\.)?clubnaira\.es$/.test(hostname)) return href
    if (esArchivoSubido(pathname) || pathname.includes('/descargas/')) return null
    // Con la barra final, una dirección que no ha cambiado también se reconoce.
    return destinoAntiguo(`${pathname}/${search}`, direcciones)?.split('?')[0] ?? null
  }

  async function fotosDe(slug: string, urls: string[]): Promise<Foto[]> {
    const fotos = new Map<string, Foto>()
    for (const url of urls) {
      const ruta = await original(copia.carpeta, url)
      if (!ruta) {
        avisos.push(`${slug}: la foto no está en la copia: ${url.split('/').at(-1)}`)
        continue
      }
      const huella = createHash('sha256')
        .update(await readFile(ruta))
        .digest('hex')
      if (!fotos.has(huella)) fotos.set(huella, { ruta, huella })
    }
    const todas = [...fotos.values()]
    if (todas.length > FOTOS_POR_FICHA) {
      avisos.push(`${slug}: solo entran ${FOTOS_POR_FICHA} de sus ${todas.length} fotos`)
    }
    return todas.slice(0, FOTOS_POR_FICHA)
  }

  function convertir({ slug, content, title }: Entrada) {
    let html = content.rendered
    if (slug === 'organizacion') {
      const nombres = html.indexOf('[icon_list]')
      html = html.slice(0, Math.max(0, nombres))
      avisos.push(`${slug}: no se copia la lista de nombres${nombres < 0 ? ', ni nada más' : ''}`)
    }
    if (slug === 'hazte-socia') html += cuotas(html)
    const { bloques, imagenes, videos, quitado } = aBloques(html, enlazar)
    if (quitado.length) avisos.push(`${slug}: quitado ${quitado.join(', ')}`)
    const titulo = decodificar(title.rendered).trim()
    const repiteElTitulo = bloques[0] && sinAdornos(textoDe(bloques[0])) === sinAdornos(titulo)
    return { titulo, bloques: repiteElTitulo ? bloques.slice(1) : bloques, imagenes, videos }
  }

  const fichas: Ficha[] = []
  for (const noticia of noticiasQueEntran(copia)) {
    const { slug, featured_media } = noticia
    const { imagenes, ...resto } = convertir(noticia)
    const portada = urlDeMedio.get(featured_media)
    fichas.push({
      ...resto,
      coleccion: 'noticias',
      slug,
      fecha: `${diaDe(noticia)}T12:00:00.000Z`,
      fotos: await fotosDe(slug, portada ? [portada, ...imagenes] : imagenes),
    })
  }

  const antigua = new Map(
    copia.paginas.flatMap((pagina) => [
      [pagina.slug as number | string, pagina],
      [pagina.id, pagina],
    ]),
  )
  const fija = async (
    coleccion: 'actividades' | 'paginas',
    slug: string,
    origenes: (number | string)[],
  ): Promise<void> => {
    const partes = origenes.flatMap((origen) => antigua.get(origen) ?? []).map(convertir)
    if (!partes.length) return
    fichas.push({
      coleccion,
      slug,
      titulo: partes[0].titulo,
      fecha: '',
      bloques: partes.flatMap(({ titulo, bloques }, i) =>
        i && bloques.length ? [titular(titulo), ...bloques] : bloques,
      ),
      videos: partes.flatMap(({ videos }) => videos),
      fotos: await fotosDe(
        slug,
        partes.flatMap(({ imagenes }) => imagenes),
      ),
    })
  }
  for (const [slug, origenes] of Object.entries(DE_PAGINAS)) await fija('paginas', slug, origenes)
  for (const slug of DE_ACTIVIDADES) await fija('actividades', slug, [slug])

  for (const slug of DE_HORARIOS) {
    const pagina = antigua.get(slug)
    if (!pagina) continue
    const texto = convertir(pagina).bloques.map(textoDe).join(' · ')
    avisos.push(`${slug}: sin traspasar, se escribe a mano en Horarios. Decía: «${texto}»`)
  }
  const contacto = antigua.get('contacto-donde-estamos')?.content.rendered ?? ''
  for (const [, url] of contacto.matchAll(/href=["']([^"']+)["']/g)) {
    if (!esArchivoSubido(url)) continue
    avisos.push(`proteccion-de-menores: falta ${url.split('/').at(-1)}; solo se admiten PDF`)
  }
  return { fichas, avisos }
}

// `afterError` solo se ejecuta en peticiones HTTP: aquí los ficheros sin ficha se borran a mano.
async function borrarSueltos(req: PayloadRequest) {
  const { config } = req.payload.collections.fotos
  await limpiarEnviados({ collection: config, context: req.context, req } as Parameters<
    typeof limpiarEnviados
  >[0])
  if (!req.file || process.env.BLOB_READ_WRITE_TOKEN) return
  const uuid = path.parse(req.file.name).name
  const { totalDocs } = await req.payload.count({
    collection: 'fotos',
    where: { filename: { like: uuid } },
  })
  if (totalDocs) return
  const carpeta = carpetaDeArchivos('media')
  for (const nombre of await readdir(carpeta).catch(() => [])) {
    if (nombre.startsWith(uuid)) await rm(path.join(carpeta, nombre))
  }
}

// Un candado de sesión no vale con la dirección «-pooler» de Neon; uno de transacción, sí, y se
// suelta solo si el proceso muere.
async function reservar(payload: Payload) {
  const cliente = await payload.db.pool.connect()
  // Sin esto, perder la conexión tiraría el proceso; así falla la siguiente comprobación.
  cliente.on('error', () => {})
  const soltar = async () => {
    await cliente.query('rollback').catch(() => {})
    cliente.release(true)
  }
  try {
    await cliente.query('begin')
    const { rows } = await cliente.query(
      "select pg_try_advisory_xact_lock(hashtext('traspaso')) as libre",
    )
    if (!rows[0].libre) {
      throw new NoEmpieza('Ya hay otro traspaso en marcha: espera a que termine y repítelo')
    }
  } catch (error) {
    await soltar()
    throw error
  }
  // Además, mantiene viva la transacción: Neon corta las que pasan cinco minutos paradas.
  return { comprobar: () => cliente.query('select 1'), soltar }
}

// Hasta el final de la transacción, quien guarde esa página espera; y si ya la estaba guardando, se
// le espera: cada versión nueva bloquea la fila de su página.
async function reservarPagina(req: PayloadRequest, id: number) {
  const { sessions } = req.payload.db as unknown as {
    sessions: Record<string, { db: { execute: (consulta: unknown) => Promise<unknown> } }>
  }
  await sessions[String(await req.transactionID)].db.execute(
    sql`select 1 from paginas where id = ${id} for update`,
  )
}

// La ficha y su apunte se guardan juntos: si se corta o no hay ficha, no queda ninguno de los dos.
async function apuntando(
  payload: Payload,
  clave: string,
  coleccion: string,
  context: RequestContext,
  crear: (req: PayloadRequest) => Promise<{ id: number } | undefined>,
): Promise<number | undefined> {
  const req = await createLocalReq({ context: { ...context, sinRevalidar: true } }, payload)
  await initTransaction(req)
  let guardada = false
  try {
    const ficha = await crear(req)
    if (!ficha) return
    await payload.create({
      collection: 'traspaso',
      data: { clave, destino: `${coleccion}/${ficha.id}` },
      req,
    })
    await commitTransaction(req)
    guardada = true
    return ficha.id
  } finally {
    if (!guardada) {
      await killTransaction(req)
      await borrarSueltos(req)
    }
  }
}

const esRechazo = (error: unknown) => error instanceof APIError && error.status === 400

const claveDe = ({ coleccion, slug }: Ficha) => `${coleccion}:${slug}`
const claveDeFoto = ({ huella }: Foto) => `fotos:${huella}`

type Opciones = { limite?: number; contar?: (texto: string) => void }

export async function traspasar(payload: Payload, plan: Plan, opciones: Opciones = {}) {
  const reserva = await reservar(payload)
  try {
    return await traerlo(payload, plan, opciones, reserva.comprobar)
  } finally {
    await reserva.soltar()
  }
}

async function traerlo(
  payload: Payload,
  { fichas, avisos: previos }: Plan,
  { limite = LIMITE_DE_ESCRITURAS, contar = console.log }: Opciones,
  comprobarReserva: () => Promise<unknown>,
) {
  const avisos: string[] = []
  const avisar = (aviso: string) => {
    avisos.push(aviso)
    contar(`Aviso: ${aviso}`)
  }
  const nuevas = { noticias: 0, paginas: 0, actividades: 0, fotos: 0 }

  const { docs } = await payload.find({ collection: 'traspaso', pagination: false })
  const apuntado = new Map(docs.map(({ clave, destino }) => [clave, destino]))
  const pendientes = fichas.filter((ficha) => !apuntado.has(claveDe(ficha)))
  const fotosPendientes = new Set(
    pendientes
      .flatMap(({ fotos }) => fotos.map(claveDeFoto))
      .filter((clave) => !apuntado.has(clave)),
  )
  const escrituras = fotosPendientes.size * 2
  contar(
    `Quedan ${pendientes.length} de ${fichas.length} fichas y ${fotosPendientes.size} fotos: ${escrituras} escrituras en el almacén, como mucho (límite: ${limite})`,
  )
  if (escrituras > limite) {
    throw new NoEmpieza(`Harían falta ${escrituras} escrituras y el límite es ${limite}`)
  }
  previos.forEach(avisar)

  async function traerFoto(foto: Foto, slug: string): Promise<number | undefined> {
    const clave = claveDeFoto(foto)
    const destino = apuntado.get(clave)
    // Si el club la ha borrado, el propio campo de fotos la quita.
    if (destino) return Number(destino.split('/')[1])
    await comprobarReserva()
    const data = await readFile(foto.ruta)
    const id = await apuntando(payload, clave, 'fotos', {}, async (req) => {
      try {
        return await payload.create({
          collection: 'fotos',
          data: {},
          file: { data, mimetype: 'image/jpeg', name: 'foto', size: data.length },
          req,
        })
      } catch (error) {
        if (!esRechazo(error)) throw error
      }
    })
    if (!id) {
      avisar(`${slug}: la foto no se ha podido convertir: ${path.basename(foto.ruta)}`)
      return
    }
    apuntado.set(clave, `fotos/${id}`)
    nuevas.fotos++
    return id
  }

  async function paginaSinTocar(slug: string, req?: PayloadRequest): Promise<number | undefined> {
    const donde = { collection: 'paginas', where: { slug: { equals: slug } } } as const
    const [pagina] = (await payload.find({ ...donde, limit: 1, depth: 0, req })).docs
    if (!pagina) throw new Error(`Falta la página fija «${slug}»`)
    const { totalDocs } = await payload.countVersions({
      collection: 'paginas',
      where: { parent: { equals: pagina.id } },
      req,
    })
    return totalDocs > 1 || pagina._status === 'published' ? undefined : pagina.id
  }

  for (const ficha of pendientes) {
    const { coleccion, slug, titulo, fecha, videos } = ficha
    const idDePagina = coleccion === 'paginas' ? await paginaSinTocar(slug) : undefined
    const noSeToca = () => avisar(`${slug}: ya la ha cambiado alguien, no se toca`)
    if (coleccion === 'paginas' && !idDePagina) {
      noSeToca()
      continue
    }

    const fotos: number[] = []
    for (const foto of ficha.fotos) {
      const id = await traerFoto(foto, slug)
      if (id) fotos.push(id)
    }
    const unVideo = coleccion === 'noticias' && videos.length === 1
    const texto = comoTexto([
      ...ficha.bloques,
      ...(unVideo ? [] : videos).map((url) =>
        parrafo([{ texto: 'Ver el vídeo en YouTube', negrita: false, url }]),
      ),
    ])

    const context = coleccion === 'noticias' ? { direccion: slug } : {}
    await comprobarReserva()
    const id = await apuntando(payload, claveDe(ficha), coleccion, context, async (req) => {
      if (coleccion === 'paginas') {
        await reservarPagina(req, idDePagina!)
        // Pueden haberla cambiado mientras subían sus fotos.
        if (!(await paginaSinTocar(slug, req))) return
        const data = { texto, fotos }
        return payload.update({ collection: 'paginas', id: idDePagina!, data, draft: true, req })
      }
      if (coleccion === 'actividades') {
        const data = { nombre: titulo, texto, fotos }
        return payload.create({ collection: 'actividades', data, draft: true, req })
      }
      const video = unVideo ? videos[0] : undefined
      const noticia = await payload.create({
        collection: 'noticias',
        data: { titulo, fecha, texto, fotos, video, _status: 'published' },
        req,
      })
      if (noticia.slug !== slug) {
        avisar(`${slug}: esa dirección ya estaba cogida, entra como ${noticia.slug}`)
      }
      return noticia
    })
    if (!id) {
      noSeToca()
      continue
    }
    nuevas[coleccion]++
    contar(`${coleccion}: ${slug} (${fotos.length} fotos)`)
  }
  return { nuevas, avisos }
}
