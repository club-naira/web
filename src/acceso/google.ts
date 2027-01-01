import { createHash, randomBytes } from 'node:crypto'

import { createRemoteJWKSet, jwtVerify } from 'jose'
import type { Payload } from 'payload'
import { generateCookie, parseCookies } from 'payload/shared'

import { resolverEntrada } from './entrar'
import { cookieSesionCerrada, crearCookieSesion } from './sesion'

export type Google = { token: string; claves: string; emisor: string[] }

const GOOGLE: Google = {
  token: 'https://oauth2.googleapis.com/token',
  claves: 'https://www.googleapis.com/oauth2/v3/certs',
  emisor: ['https://accounts.google.com', 'accounts.google.com'],
}

const COOKIE = 'entrada-google'

function exigir(nombre: string): string {
  const valor = process.env[nombre]
  if (!valor) throw Object.assign(new Error(`Falta ${nombre}`), { code: nombre })
  return valor
}

const direccionRetorno = () => `${exigir('URL_WEB')}/acceso/google/retorno`

const cookieEntrada = (value: string, duracion: { maxAge: number } | { expires: Date }) =>
  generateCookie({
    name: COOKIE,
    value,
    ...duracion,
    httpOnly: true,
    path: '/acceso/google',
    sameSite: 'Lax',
    secure: exigir('URL_WEB').startsWith('https:'),
    returnCookieAsObject: false,
  }) as string

const redirigir = (destino: string, ...cookies: string[]) => {
  const headers = new Headers({ Location: destino })
  for (const cookie of cookies) headers.append('Set-Cookie', cookie)
  return new Response(null, { status: 302, headers })
}

export function irAGoogle(): Response {
  const [state, nonce, verificador] = Array.from({ length: 3 }, () =>
    randomBytes(32).toString('base64url'),
  )
  const parametros = new URLSearchParams({
    client_id: exigir('GOOGLE_CLIENT_ID'),
    redirect_uri: direccionRetorno(),
    response_type: 'code',
    scope: 'openid email',
    prompt: 'select_account',
    state,
    nonce,
    code_challenge: createHash('sha256').update(verificador).digest('base64url'),
    code_challenge_method: 'S256',
  })
  return redirigir(
    `https://accounts.google.com/o/oauth2/v2/auth?${parametros}`,
    cookieEntrada([state, nonce, verificador].join('.'), { maxAge: 600 }),
  )
}

async function canjearCodigo(code: string, verificador: string, google: Google): Promise<string> {
  const respuesta = await fetch(google.token, {
    method: 'POST',
    body: new URLSearchParams({
      grant_type: 'authorization_code',
      code,
      code_verifier: verificador,
      client_id: exigir('GOOGLE_CLIENT_ID'),
      client_secret: exigir('GOOGLE_CLIENT_SECRET'),
      redirect_uri: direccionRetorno(),
    }),
    signal: AbortSignal.timeout(10_000),
  })
  if (!respuesta.ok) {
    throw Object.assign(new Error('Google no canjeó el código'), { status: respuesta.status })
  }
  return (await respuesta.json()).id_token
}

export async function verificarIdToken(
  idToken: string,
  nonce: string,
  google: Google = GOOGLE,
): Promise<{ correo: string; verificado: boolean }> {
  const { payload } = await jwtVerify(idToken, createRemoteJWKSet(new URL(google.claves)), {
    algorithms: ['RS256'],
    audience: exigir('GOOGLE_CLIENT_ID'),
    issuer: google.emisor,
    requiredClaims: ['exp', 'nonce'],
  })
  if (payload.nonce !== nonce) throw new Error('El nonce no coincide')
  if (typeof payload.email !== 'string') throw new Error('Falta el correo')
  return { correo: payload.email, verificado: payload.email_verified === true }
}

export async function volverDeGoogle(
  payload: Payload,
  request: Request,
  google: Google = GOOGLE,
): Promise<Response> {
  const borrada = cookieEntrada('', { expires: new Date(0) })
  const fallo = () =>
    new Response('No se ha podido entrar. Vuelve a /panel e inténtalo otra vez.', {
      status: 400,
      headers: { 'Content-Type': 'text/plain; charset=utf-8', 'Set-Cookie': borrada },
    })

  const { searchParams } = new URL(request.url)
  const guardado = parseCookies(request.headers).get(COOKIE) ?? ''
  const [state, nonce, verificador] = guardado.split('.')
  if (!state || !nonce || !verificador || searchParams.get('state') !== state) return fallo()
  if (searchParams.has('error')) return redirigir('/panel/login', borrada)

  try {
    const idToken = await canjearCodigo(searchParams.get('code') ?? '', verificador, google)
    const persona = await resolverEntrada(payload, await verificarIdToken(idToken, nonce, google))
    if (!persona) {
      // Con otra sesión abierta, Payload iría derecho al panel y no se leería el aviso.
      return redirigir('/panel/login?error=sin-acceso', borrada, cookieSesionCerrada(payload))
    }
    return redirigir('/panel', borrada, await crearCookieSesion(payload, persona))
  } catch (error) {
    payload.logger.error({ err: error, msg: 'Entrada con Google fallida' })
    return fallo()
  }
}
