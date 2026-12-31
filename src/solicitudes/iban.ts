export const normalizarIban = (v: string): string => v.replace(/[\s-]/g, '').toUpperCase()

export function ibanValido(v: string): boolean {
  const partes = /^ES(\d{2})(\d{20})$/.exec(normalizarIban(v))
  if (!partes) return false
  const [, control, cuenta] = partes
  // E = 14 y S = 28, como pide la norma del IBAN.
  return BigInt(`${cuenta}1428${control}`) % 97n === 1n
}
