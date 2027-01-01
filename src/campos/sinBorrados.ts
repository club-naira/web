import type { FieldHook } from 'payload'

export const comoBorrar = (lo: 'la' | 'lo') =>
  `La X solo ${lo} quita de aquí. Para borrar${lo} del todo: lápiz, tres puntos y «Eliminar».`

// Una ficha abierta puede guardar una foto o un documento que ya se ha borrado; sin esto, fallaría.
export const sinBorrados: FieldHook = async ({ field, req, value }) => {
  if (field.type !== 'upload' || typeof field.relationTo !== 'string') return value
  if (!value || (Array.isArray(value) && !value.length)) return value
  const { docs } = await req.payload.find({
    collection: field.relationTo,
    where: { id: { in: [value].flat() } },
    select: {},
    pagination: false,
    depth: 0,
    req,
  })
  const existen = new Set(docs.map(({ id }) => String(id)))
  const existe = (id: unknown) => existen.has(String(id))
  if (Array.isArray(value)) return value.filter(existe)
  return existe(value) ? value : null
}
