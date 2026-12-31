import type { Payload } from 'payload'

const TREINTA_DIAS = 30 * 86_400_000

export function mesesAntes(fecha: Date, meses: number): Date {
  const antes = new Date(fecha)
  antes.setUTCMonth(antes.getUTCMonth() - meses)
  // El 31 de agosto menos 6 meses es el último de febrero, no el 3 de marzo.
  if (antes.getUTCDate() !== fecha.getUTCDate()) antes.setUTCDate(0)
  return antes
}

export async function limpiarSolicitudes(payload: Payload, ahora: Date): Promise<number> {
  const { docs, errors } = await payload
    .delete({
      collection: 'solicitudes',
      where: {
        or: [
          {
            tramitadaEn: {
              less_than_equal: new Date(ahora.getTime() - TREINTA_DIAS).toISOString(),
            },
          },
          {
            and: [
              { tramitadaEn: { exists: false } },
              { createdAt: { less_than_equal: mesesAntes(ahora, 6).toISOString() } },
            ],
          },
        ],
      },
      select: {},
      depth: 0,
    })
    .catch((error) => {
      payload.logger.error({ err: error, msg: 'Falló el borrado de solicitudes caducadas' })
      return { docs: [], errors: [error] }
    })
  const ids = errors.flatMap(({ id }) => id ?? []).join(' ')
  if (ids) payload.logger.error({ msg: 'No se pudieron borrar estas solicitudes', ids })
  // Sin la causa, que puede llevar datos.
  if (errors.length) throw new Error('No se pudieron borrar las solicitudes caducadas')
  return docs.length
}
