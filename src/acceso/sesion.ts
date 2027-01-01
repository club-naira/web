import { jwtVerify } from 'jose'
import { type AuthStrategy, jwtSign, type Payload } from 'payload'
import { generateExpiredPayloadCookie, generatePayloadCookie, parseCookies } from 'payload/shared'

import type { Persona } from '@/payload-types'

import { claveCorreo } from './cuenta'

export async function crearCookieSesion(payload: Payload, persona: Persona): Promise<string> {
  const { auth } = payload.collections.personas.config
  const { token } = await jwtSign({
    fieldsToSign: { id: persona.id, collection: 'personas', email: persona.email },
    secret: payload.secret,
    tokenExpiration: auth.tokenExpiration,
  })
  return generatePayloadCookie({
    collectionAuthConfig: auth,
    cookiePrefix: payload.config.cookiePrefix,
    token,
  }) as string
}

export const cookieSesionCerrada = (payload: Payload): string =>
  generateExpiredPayloadCookie({
    collectionAuthConfig: payload.collections.personas.config.auth,
    cookiePrefix: payload.config.cookiePrefix,
  }) as string

// El navegador siempre manda Origin al escribir; si falta, solo se admite leer.
function origenPermitido(headers: Headers, payload: Payload, metodo?: string): boolean {
  const origen = headers.get('Origin')
  if (origen) return payload.config.csrf.includes(origen)
  return !metodo || metodo === 'GET' || metodo === 'HEAD'
}

export const estrategiaNaira: AuthStrategy = {
  name: 'naira',
  authenticate: async ({ headers, payload, req }) => {
    const token = parseCookies(headers).get(`${payload.config.cookiePrefix}-token`)
    if (!token || !origenPermitido(headers, payload, req?.method)) return { user: null }

    const sesion = await jwtVerify(token, new TextEncoder().encode(payload.secret), {
      algorithms: ['HS256'],
      requiredClaims: ['exp'],
    }).catch(() => null)
    const { id, collection, email } = sesion?.payload ?? {}
    if (collection !== 'personas' || typeof id !== 'number' || typeof email !== 'string') {
      return { user: null }
    }

    const persona = await payload.findByID({
      collection: 'personas',
      id,
      depth: 0,
      disableErrors: true,
      overrideAccess: true,
    })
    // Si la ficha pasa a otro correo, la sesión de quien la tenía deja de valer.
    if (!persona || claveCorreo(persona.email) !== claveCorreo(email)) return { user: null }
    return { user: { ...persona, collection: 'personas', _strategy: 'naira' } }
  },
}
