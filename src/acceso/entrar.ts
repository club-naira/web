import type { Payload } from 'payload'

import type { Persona } from '@/payload-types'

import { claveCorreo } from './cuenta'

export const NOMBRE_NAIRA = 'Club Naira'

export async function resolverEntrada(
  payload: Payload,
  g: { correo: string; verificado: boolean },
): Promise<Persona | null> {
  if (g.verificado !== true) return null
  const { docs } = await payload.find({
    collection: 'personas',
    where: { claveCorreo: { equals: claveCorreo(g.correo) } },
    limit: 1,
    depth: 0,
    overrideAccess: true,
  })
  return docs[0] ?? null
}

export async function asegurarCuentaNaira(payload: Payload): Promise<void> {
  const email = process.env.PANEL_OWNER_EMAIL?.trim()
  if (!email) return
  const existe = () => resolverEntrada(payload, { correo: email, verificado: true })
  try {
    if (await existe()) return
    try {
      await payload.create({ collection: 'personas', data: { nombre: NOMBRE_NAIRA, email } })
    } catch (error) {
      // Otro servidor que arranca a la vez puede haberla creado.
      if (!(await existe())) throw error
    }
  } catch (error) {
    payload.logger.error({ err: error, msg: 'No se pudo asegurar la cuenta del Naira' })
    // Sin la causa: un fallo de arranque llega entero a la consola de Next.
    throw new Error('No se pudo asegurar la cuenta del Naira')
  }
}
