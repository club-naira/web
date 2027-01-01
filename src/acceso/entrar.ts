import type { Payload } from 'payload'

import type { Persona } from '@/payload-types'

import { claveCorreo, CUENTAS_FIJAS } from './cuenta'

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

export async function asegurarCuentasFijas(payload: Payload): Promise<void> {
  for (const { variable, nombre, cual } of CUENTAS_FIJAS) {
    const email = process.env[variable]?.trim()
    if (!email) continue
    const existe = () => resolverEntrada(payload, { correo: email, verificado: true })
    try {
      if (await existe()) continue
      try {
        await payload.create({ collection: 'personas', data: { nombre, email } })
      } catch (error) {
        // Otro servidor que arranca a la vez puede haberla creado.
        if (!(await existe())) throw error
      }
    } catch (error) {
      const msg = `No se pudo asegurar ${cual} (${variable})`
      payload.logger.error({ err: error, msg })
      // Sin la causa: un fallo de arranque llega entero a la consola de Next.
      throw new Error(msg)
    }
  }
}
