import { isDeepStrictEqual } from 'node:util'

import { sql } from '@payloadcms/db-postgres'
import { getTableColumns, getTableName } from '@payloadcms/db-postgres/drizzle'
import { getTableConfig } from '@payloadcms/db-postgres/drizzle/pg-core'
import type { Payload } from 'payload'

import { cuentaFija } from '@/acceso/cuenta'
import { PAGINAS } from '@/colecciones/Paginas'

import { columnasDe, type Fila, tablaDesfasada, tablasDeLaCopia, VERSION } from './copiar'

// Su mensaje no lleva datos: se puede enseñar. El de un error de la base, no.
export class CopiaRechazada extends Error {}

const esObjeto = (valor: unknown): valor is Fila =>
  typeof valor === 'object' && valor !== null && !Array.isArray(valor)

const mismasClaves = (valor: unknown, claves: string[]) =>
  esObjeto(valor) && isDeepStrictEqual(Object.keys(valor).sort(), claves.toSorted())

function leerCopia(payload: Payload, json: string): Record<string, Fila[]> {
  let copia: { version?: unknown; migracion?: unknown; tablas?: unknown } | null
  try {
    copia = JSON.parse(json)
  } catch {
    throw new CopiaRechazada('El archivo está cortado o dañado: no es una copia completa')
  }
  if (copia?.version !== VERSION) {
    throw new CopiaRechazada(`No es una copia de la versión ${VERSION}, la única que se conoce`)
  }
  // Las copias anteriores no lo llevan. Se enseña en la consola: solo si es un nombre.
  const { migracion } = copia
  const deCuando =
    typeof migracion === 'string' && /^\w+$/.test(migracion)
      ? `. La última migración de la copia es «${migracion}»: vuelve al código de entonces, como dice el README`
      : ''
  const nombres = tablasDeLaCopia(payload)
  if (!mismasClaves(copia.tablas, nombres)) {
    throw new CopiaRechazada(
      `Las tablas de la copia no son las de esta versión de la web${deCuando}`,
    )
  }
  const tablas = copia.tablas as Record<string, Fila[]>
  for (const nombre of nombres) {
    const columnas = columnasDe(payload, nombre)
    const filas: unknown = tablas[nombre]
    if (!Array.isArray(filas) || !filas.every((fila) => mismasClaves(fila, columnas))) {
      throw new CopiaRechazada(
        `Los campos de «${nombre}» no son los de esta versión de la web${deCuando}`,
      )
    }
  }
  return tablas
}

function padresAntes(payload: Payload, tablas: string[]): string[] {
  const padres = (tabla: string) =>
    getTableConfig(payload.db.tables[tabla])
      .foreignKeys.map((clave) => getTableName(clave.reference().foreignTable))
      .filter((padre) => padre !== tabla)
  const orden: string[] = []
  while (orden.length < tablas.length) {
    const siguiente = tablas.find(
      (tabla) => !orden.includes(tabla) && padres(tabla).every((padre) => orden.includes(padre)),
    )
    if (!siguiente) throw new Error('Hay tablas que no se pueden ordenar por sus relaciones')
    orden.push(siguiente)
  }
  return orden
}

const paginaSinTocar = (slug: unknown, titulo: unknown, texto: unknown, estado: unknown) =>
  texto === null &&
  estado === 'draft' &&
  PAGINAS.some((pagina) => pagina.slug === slug && pagina.titulo === titulo)

function loCreaElArranque(tabla: string, fila: Fila): boolean {
  if (tabla === 'personas') return cuentaFija(fila)?.nombre === fila.nombre
  if (tabla === 'paginas') return paginaSinTocar(fila.slug, fila.titulo, fila.texto, fila._status)
  if (tabla === '_paginas_v') {
    return paginaSinTocar(
      fila.version_slug,
      fila.version_titulo,
      fila.version_texto,
      fila.version__status,
    )
  }
  // Mirar el panel ya guarda preferencias: columnas, menús abiertos…
  return tabla.startsWith('payload_preferences')
}

const baseDesfasada = (cual: string) =>
  new CopiaRechazada(
    `En la base, ${cual} no es como en este código. Ejecuta «pnpm migrate»; si sigue igual, la base es de una versión más nueva y hace falta otra vacía`,
  )

export async function recuperarCopia(payload: Payload, json: string): Promise<void> {
  const copia = leerCopia(payload, json)
  const orden = padresAntes(payload, Object.keys(copia))
  await payload.db.drizzle.transaction(async (tx) => {
    const nombres = orden.map((tabla) => sql.identifier(tabla))
    await tx
      .execute(sql`lock table ${sql.join(nombres, sql`, `)} in exclusive mode`)
      .catch((error) => {
        const faltaUnaTabla = error.cause?.code === '42P01'
        throw faltaUnaTabla ? baseDesfasada('alguna tabla') : error
      })
    const desfasada = await tablaDesfasada(payload, tx)
    if (desfasada) throw baseDesfasada(`la tabla «${desfasada}»`)
    for (const tabla of orden) {
      const { rows } = await tx.execute<Fila>(sql`select * from ${sql.identifier(tabla)}`)
      if (!rows.every((fila) => loCreaElArranque(tabla, fila))) {
        throw new CopiaRechazada(`La base no está vacía: ya hay contenido en «${tabla}»`)
      }
    }
    for (const tabla of orden.toReversed()) {
      await tx.execute(sql`delete from ${sql.identifier(tabla)}`)
    }
    for (const tabla of orden) {
      const nombre = sql.identifier(tabla)
      await tx.execute(
        sql`insert into ${nombre} select * from json_populate_recordset(null::${nombre}, ${JSON.stringify(copia[tabla])}::json)`,
      )
      if (getTableColumns(payload.db.tables[tabla]).id.columnType === 'PgSerial') {
        await tx.execute(
          sql`select setval(pg_get_serial_sequence(${tabla}, 'id'), max(id)) from ${nombre} having max(id) is not null`,
        )
      }
    }
  })
}
