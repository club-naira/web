import { nodemailerAdapter } from '@payloadcms/email-nodemailer'
import type { EmailAdapter, Payload } from 'payload'

export function configurarCorreo(): EmailAdapter | Promise<EmailAdapter> {
  const user = process.env.PANEL_OWNER_EMAIL?.trim() ?? ''
  const pass = process.env.GMAIL_APP_PASSWORD
  const remitente = { defaultFromAddress: user, defaultFromName: 'Web del Club Naira' }
  if (!pass) {
    return ({ payload }) => ({
      ...remitente,
      name: 'sin-correo',
      sendEmail: async () => {
        payload.logger.warn('Falta GMAIL_APP_PASSWORD: no se ha enviado el correo')
      },
    })
  }
  return nodemailerAdapter({
    ...remitente,
    skipVerify: true,
    transportOptions: {
      host: 'smtp.gmail.com',
      port: 465,
      secure: true,
      auth: { user, pass },
      dnsTimeout: 5_000,
      connectionTimeout: 5_000,
      greetingTimeout: 5_000,
      socketTimeout: 10_000,
    },
  })
}

export async function avisarSolicitud(payload: Payload): Promise<void> {
  try {
    const { serverURL, routes } = payload.config
    await payload.sendEmail({
      to: process.env.PANEL_OWNER_EMAIL,
      subject: 'Hay una solicitud nueva en la web',
      text: `Hay una solicitud nueva en la web.\n\nPara verla, entra en el panel:\n${serverURL}${routes.admin}/collections/solicitudes\n`,
    })
  } catch (error) {
    payload.logger.error({ err: error, msg: 'No se pudo avisar de una solicitud nueva' })
  }
}
