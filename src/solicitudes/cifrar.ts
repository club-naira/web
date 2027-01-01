import { createCipheriv, createDecipheriv, randomBytes } from 'node:crypto'

import { CLAVE_DE_32_BYTES } from '@/entorno'

const ALGORITMO = 'aes-256-gcm'

function clave(): Buffer {
  const texto = process.env.CLAVE_IBAN?.trim() ?? ''
  if (!CLAVE_DE_32_BYTES.test(texto)) {
    throw new Error('CLAVE_IBAN tiene que ser de 32 bytes en base64')
  }
  return Buffer.from(texto, 'base64')
}

export function cifrar(texto: string): string {
  const iv = randomBytes(12)
  const cifrador = createCipheriv(ALGORITMO, clave(), iv)
  const datos = Buffer.concat([cifrador.update(texto, 'utf8'), cifrador.final()])
  return ['v1', ...[iv, cifrador.getAuthTag(), datos].map((b) => b.toString('base64url'))].join('.')
}

export function descifrar(texto: string): string {
  const [version, ...trozos] = texto.split('.')
  const partes = trozos.map((trozo) => Buffer.from(trozo, 'base64url'))
  // Node ignora los caracteres que sobran: sin comparar, un texto alterado podría pasar.
  const intacto = partes.every((parte, i) => parte.toString('base64url') === trozos[i])
  const [iv, tag, datos] = partes
  if (version !== 'v1' || partes.length !== 3 || !intacto || iv.length !== 12) {
    throw new Error('El dato cifrado no tiene el formato esperado')
  }
  const descifrador = createDecipheriv(ALGORITMO, clave(), iv, { authTagLength: 16 })
  descifrador.setAuthTag(tag)
  return Buffer.concat([descifrador.update(datos), descifrador.final()]).toString('utf8')
}
