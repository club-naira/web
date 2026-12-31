import {
  commitTransaction,
  createLocalReq,
  initTransaction,
  killTransaction,
  type Payload,
  type Where,
} from 'payload'

import { esperarTurno } from '@/campos/direccion'

import { cifrar } from './cifrar'
import type { DatosSolicitud } from './validar'

const POR_HORA = 20

export async function guardarSolicitud(
  payload: Payload,
  datos: DatosSolicitud,
  idEnvio: string,
): Promise<'guardada' | 'repetida' | 'limite'> {
  try {
    const { iban, ...resto } = datos
    const ibanCifrado = cifrar(iban)

    const req = await createLocalReq({}, payload)
    const hay = async (where: Where) =>
      (await payload.count({ collection: 'solicitudes', where, req })).totalDocs

    await initTransaction(req)
    try {
      await esperarTurno(req, 'solicitudes')
      if (await hay({ idEnvio: { equals: idEnvio } })) return 'repetida'
      // shortcut: 20 por hora entre todas las familias, sin mirar quién envía; si se llena de envíos falsos, limitar por origen.
      const haceUnaHora = new Date(Date.now() - 3_600_000).toISOString()
      if ((await hay({ createdAt: { greater_than: haceUnaHora } })) >= POR_HORA) return 'limite'

      await payload.create({
        collection: 'solicitudes',
        data: { ...resto, ibanCifrado, ibanFinal: iban.slice(-4), idEnvio, estado: 'nueva' },
        depth: 0,
        req,
      })
      await commitTransaction(req)
      return 'guardada'
    } finally {
      // Si ya se ha confirmado, no hace nada.
      await killTransaction(req)
    }
  } catch (error) {
    payload.logger.error({ err: error, msg: 'No se pudo guardar la solicitud' })
    // Sin la causa: el error de la base lleva los datos y Next lo escribiría entero.
    throw new Error('No se pudo guardar la solicitud')
  }
}
