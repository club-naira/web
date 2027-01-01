export function claveCorreo(correo: string): string {
  const limpio = correo.replace(/\s/g, '').toLowerCase()
  const gmail = /^([^@+]+)(?:\+[^@]*)?@(gmail\.com|googlemail\.com)$/.exec(limpio)
  return gmail ? `${gmail[1].replaceAll('.', '')}@${gmail[2]}` : limpio
}

export const CUENTAS_FIJAS = [
  { variable: 'PANEL_OWNER_EMAIL', nombre: 'Club Naira', cual: 'la cuenta del Naira' },
  { variable: 'PANEL_ADMIN_EMAIL', nombre: 'Administración', cual: 'la cuenta de administración' },
] as const

type Usuario = { email?: unknown } | null | undefined

export function cuentaFija(user: Usuario) {
  const clave = typeof user?.email === 'string' && claveCorreo(user.email)
  if (!clave) return undefined
  return CUENTAS_FIJAS.find(({ variable }) => claveCorreo(process.env[variable] ?? '') === clave)
}

export const puedeAdministrar = (user: Usuario): boolean => Boolean(cuentaFija(user))
