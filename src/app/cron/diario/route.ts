import { createHash, timingSafeEqual } from 'node:crypto'

import config from '@payload-config'
import { getPayload, type Payload } from 'payload'

import { crearCopia, faltaCopiaReciente, guardarCopia } from '@/copias/copiar'
import { conLimite } from '@/limite'
import { registrarError } from '@/registro'
import { limpiarSolicitudes } from '@/solicitudes/limpiar'
import { diaEnCanarias } from '@/web/fechas'

import { avisarFallo, type Parte } from './avisarFallo'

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

  const ahora = new Date()
  // Los cuatro límites suman menos que maxDuration: si Vercel cortase antes, no habría aviso.
  const arranque = conLimite(getPayload({ config }), 20_000, 'PAYLOAD_SIN_RESPUESTA')
  const intentar = async (
    nombre: Parte,
    limite: number,
    tarea: (payload: Payload) => Promise<unknown>,
  ) => {
    try {
      await conLimite(tarea(await arranque), limite, 'TAREA_SIN_RESPUESTA')
      return 'hecha'
    } catch (error) {
      registrarError(error, `Tarea diaria: ha fallado la ${nombre}`)
      return 'fallida'
    }
  }

  const esDomingo = new Date(diaEnCanarias(ahora)).getUTCDay() === 0
  // Se mira mientras se limpia. Si no se puede saber, se hace: repetirla no estropea nada.
  const tocaCopia =
    esDomingo ||
    conLimite(faltaCopiaReciente(ahora), 30_000, 'COPIAS_SIN_RESPUESTA').catch((error) => {
      registrarError(error, 'Tarea diaria: no se sabe de cuándo es la última copia')
      return true
    })
  const limpieza = await intentar('limpieza', 15_000, (payload) =>
    limpiarSolicitudes(payload, ahora),
  )
  const copia = (await tocaCopia)
    ? await intentar('copia', 65_000, async (payload) =>
        guardarCopia(await crearCopia(payload), ahora),
      )
    : 'no toca'

  const resultado = { limpieza, copia }
  const fallidas = (['limpieza', 'copia'] as const).filter((p) => resultado[p] === 'fallida')
  if (fallidas.length) await avisarFallo(fallidas, ahora)
  return responder(resultado, fallidas.length ? 500 : 200)
}
