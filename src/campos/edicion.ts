import { randomUUID } from 'node:crypto'

import { sql } from '@payloadcms/db-postgres'
import {
  APIError,
  type CollectionBeforeChangeHook,
  type GlobalAfterChangeHook,
  type GlobalBeforeChangeHook,
  type GlobalBeforeOperationHook,
  type PayloadRequest,
  type TextField,
  getLatestCollectionVersion,
} from 'payload'

import { ejecutar, esperarTurno } from './direccion'

// Cada guardado deja una marca. Una ficha abierta manda «la que leyó/…/la suya» (AvisoDeChoque.tsx):
// si la última guardada no está en esa lista, otra persona u otra pestaña la ha cambiado.
// Una marca sola no reclama nada: una versión restaurada, un script o una copia se guardan sin más.
export const campoEdicion: TextField = {
  name: 'edicion',
  type: 'text',
  label: 'Edición',
  access: { read: ({ req }) => Boolean(req.user) },
  admin: {
    disableBulkEdit: true,
    disableGroupBy: true,
    disableListColumn: true,
    disableListFilter: true,
    components: {
      Field: '/campos/AvisoDeChoque#AvisoDeChoque',
      Diff: '/campos/SinDiferencias#SinDiferencias',
    },
  },
}

const leer = (enviada: unknown) => {
  const aceptadas = String(enviada ?? '').split('/')
  const propia = aceptadas.length > 1 && aceptadas.at(-1)
  return { aceptadas, propia }
}

function marcaNueva(req: PayloadRequest, enviada: unknown, actual: unknown): string {
  const { aceptadas, propia } = leer(enviada)
  if (!propia) return randomUUID()
  if (aceptadas.includes(String(actual ?? ''))) return propia
  const message =
    'No se ha guardado: esto ha cambiado en otro sitio después de que lo abrieras. Copia lo que has escrito y vuelve a cargar la página.'
  // Al autoguardar lo explica el aviso de la ficha; este mensaje saldría otra vez con cada letra.
  const repetido = String(req.query?.autosave) === 'true'
  throw new APIError(repetido ? '' : message, 409, { errors: [{ path: 'edicion', message }] }, true)
}

// Va después de `ponerDireccion`: quien publica varias a la vez toma los turnos en ese orden.
export const comprobarEdicion: CollectionBeforeChangeHook = async ({
  collection,
  data,
  operation,
  originalDoc,
  req,
}) => {
  if (operation === 'create') {
    return { ...data, edicion: leer(data.edicion).propia || randomUUID() }
  }
  const { id } = originalDoc
  await ejecutar(
    req,
    sql`select 1 from ${sql.identifier(collection.slug)} where id = ${id} for no key update`,
  )
  // `originalDoc` se leyó antes del turno.
  const actual = (await getLatestCollectionVersion({
    id,
    config: collection,
    payload: req.payload,
    query: { collection: collection.slug, where: { id: { equals: id } } },
    req,
  })) as { edicion?: string | null } | undefined
  // «Despublicar» no cambia lo escrito: quien lo pulsa puede seguir sin volver a cargar.
  const soloEstado = Object.keys(req.data ?? {}).join() === '_status'
  return {
    ...data,
    edicion: soloEstado
      ? `${actual?.edicion ?? ''}!`
      : marcaNueva(req, data.edicion, actual?.edicion),
  }
}

export const turnoDeGlobal: GlobalBeforeOperationHook = async ({
  args,
  global,
  operation,
  req,
}) => {
  if (operation === 'update' || operation === 'restoreVersion') {
    await esperarTurno(req, `edicion:${global.slug}`)
  }
  return args
}

export const comprobarEdicionDeGlobal: GlobalBeforeChangeHook = ({ data, originalDoc, req }) => ({
  ...data,
  edicion: marcaNueva(req, data.edicion, originalDoc?.edicion),
})

// Payload no llama a `beforeChange` al restaurar, y la versión trae su marca de entonces.
export const marcarRestaurado: GlobalAfterChangeHook = async ({ context, doc, global, req }) => {
  if (!context.isRestoringVersion) return doc
  const edicion = randomUUID()
  await req.payload.db.updateGlobal({ slug: global.slug, data: { edicion }, req })
  return { ...doc, edicion }
}
