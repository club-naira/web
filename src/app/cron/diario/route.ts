import { createHash, timingSafeEqual } from 'node:crypto'

import config from '@payload-config'
import { getPayload } from 'payload'

import { crearCopia, guardarCopia } from '@/copias/copiar'
import { limpiarSolicitudes } from '@/solicitudes/limpiar'
import { diaEnCanarias } from '@/web/fechas'

export const maxDuration = 120

const huella = (texto: string) => createHash('sha256').update(texto).digest()

function autorizada(request: Request): boolean {
  const secreto = process.env.CRON_SECRET
  if (!secreto) return false
  const recibida = request.headers.get('Authorization') ?? ''
  return timingSafeEqual(huella(recibida), huella(`Bearer ${secreto}`))
}

const responder = (cuerpo: object, status: number) =>
  Response.json(cuerpo, { status, headers: { 'Cache-Control': 'no-store' } })

export async function GET(request: Request) {
  if (!autorizada(request)) return responder({ error: 'No autorizado' }, 401)

  const payload = await getPayload({ config })
  const ahora = new Date()
  const intentar = async (nombre: string, tarea: () => Promise<unknown>) => {
    try {
      await tarea()
      return 'hecha'
    } catch (error) {
      payload.logger.error({ err: error, msg: `Tarea diaria: ha fallado la ${nombre}` })
      return 'fallida'
    }
  }

  const limpieza = await intentar('limpieza', () => limpiarSolicitudes(payload, ahora))
  const esDomingo = new Date(diaEnCanarias(ahora)).getUTCDay() === 0
  const copia = esDomingo
    ? await intentar('copia', async () => guardarCopia(await crearCopia(payload), ahora))
    : 'no toca'
  return responder({ limpieza, copia }, [limpieza, copia].includes('fallida') ? 500 : 200)
}
