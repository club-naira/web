import { sql } from '@payloadcms/db-postgres'
import type { CollectionBeforeChangeHook, CollectionSlug, Field, PayloadRequest } from 'payload'

export const camposDireccion: Field[] = [
  {
    name: 'slug',
    type: 'text',
    label: 'Dirección en la web',
    unique: true,
    admin: {
      readOnly: true,
      position: 'sidebar',
      description: 'Se crea sola con el título. No cambia después de publicar.',
    },
  },
  { name: 'publicada', type: 'checkbox', hidden: true },
]

const aDireccion = (texto: string) =>
  texto
    .normalize('NFD')
    .replace(/\p{Diacritic}/gu, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '')

type Consulta = ReturnType<typeof sql>

export async function ejecutar(req: PayloadRequest, consulta: Consulta) {
  const id = await req.transactionID
  if (!id) return
  const db = req.payload.db as unknown as {
    sessions: Record<string, { db: { execute: (consulta: Consulta) => Promise<unknown> } }>
  }
  await db.sessions[id]?.db.execute(consulta)
}

// Hasta el final de la transacción: quien llegue a la vez espera y ve lo que se ha escrito.
export const esperarTurno = (req: PayloadRequest, clave: string) =>
  ejecutar(req, sql`select pg_advisory_xact_lock(hashtext(${clave}))`)

async function direccionLibre(
  req: PayloadRequest,
  coleccion: CollectionSlug,
  titulo: string,
  id?: number | string,
) {
  const base = aDireccion(titulo) || coleccion
  const { docs } = await req.payload.find({
    collection: coleccion,
    where: { slug: { like: base } },
    select: { slug: true },
    pagination: false,
    depth: 0,
    trash: true,
    req,
  })
  // Al publicar varias a la vez comparten petición y aún no están escritas.
  const reservadas = (req.context.direcciones ??= new Map()) as Map<string, unknown>
  const ocupadas = new Set(
    docs.filter((doc) => doc.id !== id).map((doc) => (doc as { slug?: string }).slug),
  )
  const ocupada = (slug: string) => {
    const dueno = reservadas.get(`${coleccion}/${slug}`)
    return ocupadas.has(slug) || (dueno !== undefined && dueno !== (id ?? titulo))
  }
  let slug = base
  for (let n = 2; ocupada(slug); n++) slug = `${base}-${n}`
  reservadas.set(`${coleccion}/${slug}`, id ?? titulo)
  return slug
}

export const noEnBlanco = (mensaje: string) => (valor: unknown) =>
  Boolean(String(valor ?? '').trim()) || mensaje

export const ponerDireccion =
  (fuente: 'titulo' | 'nombre'): CollectionBeforeChangeHook =>
  async ({ collection, data, operation, originalDoc, req }) => {
    const anterior = operation === 'update' ? originalDoc : undefined
    if (anterior?.publicada) return { ...data, slug: anterior.slug, publicada: true }
    const coleccion = collection.slug as CollectionSlug
    await esperarTurno(req, `direccion:${coleccion}`)
    if (anterior) {
      // `originalDoc` se leyó antes del turno: pueden haberlo publicado mientras tanto.
      const actual = (await req.payload.db.findOne({
        collection: coleccion,
        where: { id: { equals: anterior.id } },
        req,
      })) as { slug?: string; publicada?: boolean } | null
      if (actual?.publicada) return { ...data, slug: actual.slug, publicada: true }
    }
    // El traspaso conserva la dirección que ya tenía la noticia.
    const titulo = (req.context.direccion ?? data[fuente] ?? anterior?.[fuente]) as
      string | undefined
    return {
      ...data,
      slug: titulo?.trim() ? await direccionLibre(req, coleccion, titulo, anterior?.id) : null,
      publicada: data._status === 'published',
    }
  }
