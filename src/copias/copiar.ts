import { isDeepStrictEqual } from 'node:util'

import { sql } from '@payloadcms/db-postgres'
import { getTableConfig } from '@payloadcms/db-postgres/drizzle/pg-core'
import { del, list, put } from '@vercel/blob'
import type { Payload } from 'payload'

import { conLimite } from '@/limite'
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

export const columnasDe = ({ db }: Payload, tabla: string): string[] =>
  getTableConfig(db.tables[tabla])
    .columns.map(({ name }) => name)
    .sort()

export async function tablaDesfasada(
  payload: Payload,
  tx: Pick<Payload['db']['drizzle'], 'execute'>,
): Promise<string | undefined> {
  const { rows } = await tx.execute<{ tabla: string; columnas: string[] }>(
    sql`select table_name as tabla, array_agg(column_name::text) as columnas
      from information_schema.columns join information_schema.tables using (table_schema, table_name)
      where table_schema = current_schema() and table_type = 'BASE TABLE' group by table_name`,
  )
  const reales = new Map(rows.map(({ tabla, columnas }) => [tabla, columnas.sort()]))
  return (
    tablasDeLaCopia(payload).find(
      (tabla) => !isDeepStrictEqual(reales.get(tabla), columnasDe(payload, tabla)),
    ) ?? [...reales.keys()].find((tabla) => !(tabla in payload.db.tables))
  )
}

const fallo = (code: string, mensaje: string) => Object.assign(new Error(mensaje), { code })

export async function crearCopia(payload: Payload): Promise<string> {
  const tablas: Record<string, Fila[]> = {}
  let migracion: string | undefined
  await payload.db.drizzle.transaction(
    async (tx) => {
      const table = await tablaDesfasada(payload, tx)
      if (table) {
        const mensaje = `La tabla «${table}» no es la de esta versión: la copia no serviría`
        throw Object.assign(fallo('BASE_DESFASADA', mensaje), { table })
      }
      const { rows: aplicadas } = await tx.execute<{ name: string }>(
        sql`select name from payload_migrations where batch > 0 order by name desc limit 1`,
      )
      migracion = aplicadas.at(0)?.name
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
  return JSON.stringify({ version: VERSION, fecha: new Date().toISOString(), migracion, tablas })
}

function claveDelAlmacen(): string {
  const token = process.env.COPIAS_BLOB_TOKEN
  // Sin `token`, el cliente usaría el del almacén público de las fotos.
  if (!token || token === process.env.BLOB_READ_WRITE_TOKEN) {
    throw fallo('FALTA_COPIAS_BLOB_TOKEN', 'Falta COPIAS_BLOB_TOKEN, la clave del almacén privado')
  }
  return token
}

const DIA = 86_400_000
const nombreDe = (fecha: Date) => `copias/naira-${diaEnCanarias(fecha)}.json`

async function nombresDeCopias(token: string): Promise<string[]> {
  const { blobs } = await list({ prefix: 'copias/naira-', token })
  return blobs.map(({ pathname }) => pathname).filter((nombre) => NOMBRE_DE_COPIA.test(nombre))
}

export async function faltaCopiaReciente(ahora: Date): Promise<boolean> {
  const limite = nombreDe(new Date(ahora.getTime() - 7 * DIA))
  return !(await nombresDeCopias(claveDelAlmacen())).some((nombre) => nombre > limite)
}

async function subirYRetirar(json: string, ahora: Date, token: string): Promise<void> {
  await put(nombreDe(ahora), json, {
    access: 'private',
    allowOverwrite: true,
    contentType: 'application/json',
    token,
  })
  const sobran = (await nombresDeCopias(token)).sort().slice(0, -COPIAS)
  if (sobran.length) await del(sobran, { token })
}

export async function guardarCopia(json: string, ahora: Date): Promise<void> {
  const token = claveDelAlmacen()
  // Si el almacén no responde, el cliente reintenta más de 15 minutos: Vercel cortaría antes, sin aviso.
  await conLimite(subirYRetirar(json, ahora, token), 60_000, 'COPIAS_SIN_RESPUESTA')
}
