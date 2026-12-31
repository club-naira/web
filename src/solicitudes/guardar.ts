import type { Payload, Where } from 'payload'

import { cifrar } from './cifrar'
import type { DatosSolicitud } from './validar'

const POR_HORA = 20

export async function guardarSolicitud(
  payload: Payload,
  datos: DatosSolicitud,
  idEnvio: string,
): Promise<'guardada' | 'repetida' | 'limite'> {
  const hay = async (where: Where) =>
    (await payload.count({ collection: 'solicitudes', where })).totalDocs
  const repetida = () => hay({ idEnvio: { equals: idEnvio } })

  try {
    const { iban, ...resto } = datos
    const ibanCifrado = cifrar(iban)

    // shortcut: 20 por hora entre todas las familias y sin candado (dos a la vez pueden pasar por poco); si se llena de envíos falsos, limitar por origen.
    const enUnaHora = await hay({
      createdAt: { greater_than: new Date(Date.now() - 3_600_000).toISOString() },
    })
    // Después de contar: si la otra pulsación acaba de ocupar el último sitio, esta es repetida.
    if (await repetida()) return 'repetida'
    if (enUnaHora >= POR_HORA) return 'limite'

    try {
      await payload.create({
        collection: 'solicitudes',
        data: { ...resto, ibanCifrado, ibanFinal: iban.slice(-4), idEnvio, estado: 'nueva' },
        depth: 0,
      })
      return 'guardada'
    } catch (error) {
      if (await repetida()) return 'repetida'
      throw error
    }
  } catch (error) {
    payload.logger.error({ err: error, msg: 'No se pudo guardar la solicitud' })
    // Sin la causa: el error de la base lleva los datos y Next lo escribiría entero.
    throw new Error('No se pudo guardar la solicitud')
  }
}
