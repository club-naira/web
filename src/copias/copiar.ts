import { sql } from '@payloadcms/db-postgres'
import { del, list, put } from '@vercel/blob'
import type { Payload } from 'payload'

import { diaEnCanarias } from '@/web/fechas'

export const VERSION = 1
export type Fila = Record<string, unknown>

// Todo lo demás de la configuración entra solo. Fuera, los datos de las familias y lo pasajero de Payload.
const EXCLUIDAS = [
  'solicitudes',
  'payload-jobs',
  'payload-jobs-stats',
  'payload-kv',
  'payload-locked-documents',
  'payload-migrations',
]

const COPIAS = 8
const NOMBRE_DE_COPIA = /^copias\/naira-\d{4}-\d{2}-\d{2}\.json$/

export function tablasDeLaCopia({ config, db }: Payload): string[] {
  const raices = [...config.collections, ...config.globals].flatMap(({ slug }) => {
    const raiz = slug.replaceAll('-', '_')
    return [raiz, `_${raiz}_v`].map((nombre) => ({ nombre, slug }))
  })
  return Object.keys(db.tables).filter((tabla) => {
    const [duena] = raices
      .filter(({ nombre }) => tabla === nombre || tabla.startsWith(`${nombre}_`))
      .sort((a, b) => b.nombre.length - a.nombre.length)
    if (!duena) throw new Error(`No se sabe de quién es la tabla ${tabla}`)
    return !EXCLUIDAS.includes(duena.slug)
  })
}

export async function crearCopia(payload: Payload): Promise<string> {
  const tablas: Record<string, Fila[]> = {}
  await payload.db.drizzle.transaction(
    async (tx) => {
      for (const tabla of tablasDeLaCopia(payload)) {
        const { rows } = await tx.execute<{ filas: Fila[] }>(
          sql`select coalesce(json_agg(t order by t.id), '[]') as filas from ${sql.identifier(tabla)} t`,
        )
        tablas[tabla] = rows[0].filas
      }
    },
    { isolationLevel: 'repeatable read', accessMode: 'read only' },
  )

  // Las preferencias de una solicitud llevan su id en la clave.
  tablas.payload_preferences = tablas.payload_preferences.filter(
    ({ key }) => !String(key).startsWith('collection-solicitudes'),
  )
  const quedan = new Set(tablas.payload_preferences.map(({ id }) => id))
  tablas.payload_preferences_rels = tablas.payload_preferences_rels.filter(({ parent_id }) =>
    quedan.has(parent_id),
  )
  return JSON.stringify({ version: VERSION, fecha: new Date().toISOString(), tablas })
}

async function subirYRetirar(json: string, ahora: Date, token: string): Promise<void> {
  await put(`copias/naira-${diaEnCanarias(ahora)}.json`, json, {
    access: 'private',
    allowOverwrite: true,
    contentType: 'application/json',
    token,
  })
  const { blobs } = await list({ prefix: 'copias/naira-', token })
  const sobran = blobs
    .map(({ pathname }) => pathname)
    .filter((nombre) => NOMBRE_DE_COPIA.test(nombre))
    .sort()
    .slice(0, -COPIAS)
  if (sobran.length) await del(sobran, { token })
}

const fallo = (code: string, mensaje: string) => Object.assign(new Error(mensaje), { code })

export async function guardarCopia(json: string, ahora: Date): Promise<void> {
  const token = process.env.COPIAS_BLOB_TOKEN
  // Sin `token`, el cliente usaría el del almacén público de las fotos.
  if (!token || token === process.env.BLOB_READ_WRITE_TOKEN) {
    throw fallo('FALTA_COPIAS_BLOB_TOKEN', 'Falta COPIAS_BLOB_TOKEN, la clave del almacén privado')
  }
  // Si el almacén no responde, el cliente reintenta más de 15 minutos: Vercel cortaría antes, sin aviso.
  let reloj: NodeJS.Timeout | undefined
  const limite = new Promise<never>((_, rendirse) => {
    reloj = setTimeout(
      () => rendirse(fallo('COPIAS_SIN_RESPUESTA', 'El almacén de copias no responde')),
      60_000,
    )
  })
  try {
    await Promise.race([subirYRetirar(json, ahora, token), limite])
  } finally {
    clearTimeout(reloj)
  }
}
