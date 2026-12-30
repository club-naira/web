export function claveCorreo(correo: string): string {
  const limpio = correo.replace(/\s/g, '').toLowerCase()
  const gmail = /^([^@+]+)(?:\+[^@]*)?@(gmail\.com|googlemail\.com)$/.exec(limpio)
  return gmail ? `${gmail[1].replaceAll('.', '')}@${gmail[2]}` : limpio
}

export function esCuentaNaira(user: { email?: string | null } | null | undefined): boolean {
  const naira = process.env.PANEL_OWNER_EMAIL
  if (!naira || !user?.email) return false
  return claveCorreo(user.email) === claveCorreo(naira)
}
