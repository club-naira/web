import type { Payload } from 'payload'

import { conLimite } from '@/limite'
import { registrarError } from '@/registro'
import { configurarCorreo } from '@/solicitudes/avisar'

const QUE = {
  limpieza: 'el borrado de solicitudes antiguas',
  copia: 'la copia de seguridad',
}

export type Parte = keyof typeof QUE

const FECHA = new Intl.DateTimeFormat('es', {
  dateStyle: 'full',
  timeStyle: 'short',
  timeZone: 'Atlantic/Canary',
})

export async function avisarFallo(partes: Parte[], ahora: Date): Promise<void> {
  const que = partes.map((parte) => QUE[parte]).join(' y ')
  try {
    // Payload puede no haber arrancado; los adaptadores solo usan de él el registro.
    const correo = (await configurarCorreo())({
      payload: { logger: console } as unknown as Payload,
    })
    await conLimite(
      correo.sendEmail({
        to: process.env.PANEL_ADMIN_EMAIL?.trim() || process.env.PANEL_OWNER_EMAIL,
        subject: 'Ha fallado la tarea diaria de la web del Naira',
        text: `${partes.length > 1 ? 'Han' : 'Ha'} fallado ${que}.\n\nFecha: ${FECHA.format(ahora)} (hora de Canarias).\n\nPara saber qué ha pasado, hay que mirar los registros de Vercel: en el proyecto de la web, entra en «Logs» y busca /cron/diario.\n`,
      }),
      15_000,
      'CORREO_SIN_RESPUESTA',
    )
  } catch (error) {
    registrarError(error, 'Tarea diaria: no se pudo avisar del fallo')
  }
}
