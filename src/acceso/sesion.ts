import { jwtVerify } from 'jose'
import { type AuthStrategy, type CollectionRefreshHook, jwtSign, type Payload } from 'payload'
import { generateExpiredPayloadCookie, generatePayloadCookie, parseCookies } from 'payload/shared'

import type { Persona } from '@/payload-types'

import { claveCorreo } from './cuenta'

const MAXIMO = 30 * 86_400
const segundos = () => Math.floor(Date.now() / 1000)

// `entrada`: cuándo se entró con Google. Renovar alarga la sesión, pero no cambia ese momento.
const firmar = (payload: Payload, { id, email }: Persona, entrada: number) =>
  jwtSign({
    fieldsToSign: { id, collection: 'personas', email, entrada },
    secret: payload.secret,
    tokenExpiration: Math.min(
      payload.collections.personas.config.auth.tokenExpiration,
      entrada + MAXIMO - segundos(),
    ),
  })

export const renovarSesion: CollectionRefreshHook = async ({ args: { req }, user }) => {
  const { entrada } = req.user as unknown as { entrada: number }
  const { exp, token } = await firmar(req.payload, user, entrada)
  return { exp, refreshedToken: token, setCookie: true, user }
}

export async function crearCookieSesion(payload: Payload, persona: Persona): Promise<string> {
  const { auth } = payload.collections.personas.config
  const { token } = await firmar(payload, persona, segundos())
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
    const { id, collection, email, entrada } = sesion?.payload ?? {}
    if (collection !== 'personas' || typeof id !== 'number' || typeof email !== 'string') {
      return { user: null }
    }
    if (typeof entrada !== 'number' || entrada + MAXIMO <= segundos()) return { user: null }

    const persona = await payload.findByID({
      collection: 'personas',
      id,
      depth: 0,
      disableErrors: true,
      overrideAccess: true,
    })
    // Si la ficha pasa a otro correo, la sesión de quien la tenía deja de valer.
    if (!persona || claveCorreo(persona.email) !== claveCorreo(email)) return { user: null }
    return { user: { ...persona, entrada, collection: 'personas', _strategy: 'naira' } }
  },
}
