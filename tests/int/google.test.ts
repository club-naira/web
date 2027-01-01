import { createServer, type Server } from 'node:http'
import type { AddressInfo } from 'node:net'

import { exportJWK, generateKeyPair, SignJWT } from 'jose'
import { defaultLoggerOptions, type Payload } from 'payload'
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, test, vi } from 'vitest'

import { GET as entrar } from '@/app/acceso/google/route'
import { GET as volver } from '@/app/acceso/google/retorno/route'
import { resolverEntrada } from '@/acceso/entrar'
import { type Google, irAGoogle, verificarIdToken, volverDeGoogle } from '@/acceso/google'
import { crearCookieSesion } from '@/acceso/sesion'

import { pedirApi, prepararPayload } from './preparar'

type Claves = Awaited<ReturnType<typeof generateKeyPair>>

let payload: Payload
let servidor: Server
let google: Google
let buenas: Claves
let ajenas: Claves
let idToken: string
let peticionDeToken: URLSearchParams | undefined

beforeAll(async () => {
  payload = await prepararPayload()
  await payload.create({
    collection: 'personas',
    data: { nombre: 'Ana', email: 'ana@example.com' },
  })
  buenas = await generateKeyPair('RS256')
  ajenas = await generateKeyPair('RS256')
  const jwk = { ...(await exportJWK(buenas.publicKey)), kid: 'prueba', alg: 'RS256', use: 'sig' }
  servidor = createServer(async (peticion, respuesta) => {
    respuesta.setHeader('Content-Type', 'application/json')
    if (peticion.url === '/claves') {
      respuesta.end(JSON.stringify({ keys: [jwk] }))
      return
    }
    let cuerpo = ''
    for await (const trozo of peticion) cuerpo += trozo
    peticionDeToken = new URLSearchParams(cuerpo)
    respuesta.end(JSON.stringify({ id_token: idToken }))
  })
  await new Promise<void>((listo) => servidor.listen(0, '127.0.0.1', listo))
  const base = `http://127.0.0.1:${(servidor.address() as AddressInfo).port}`
  google = { token: `${base}/token`, claves: `${base}/claves`, emisor: [base] }
})

afterAll(() => {
  servidor.close()
})

beforeEach(() => {
  peticionDeToken = undefined
})

type Cambios = Record<string, unknown> & { claves?: Claves; caduca?: number }

const firmar = ({ claves = buenas, caduca = 60, ...datos }: Cambios = {}) =>
  new SignJWT({
    iss: google.emisor[0],
    aud: 'cliente-de-pruebas',
    nonce: 'nonce-bueno',
    email: 'ana@example.com',
    email_verified: true,
    exp: Math.floor(Date.now() / 1000) + caduca,
    ...datos,
  })
    .setProtectedHeader({ alg: 'RS256', kid: 'prueba' })
    .sign(claves.privateKey)

describe('el id_token', () => {
  test('vale si todo coincide', async () => {
    expect(await verificarIdToken(await firmar(), 'nonce-bueno', google)).toEqual({
      correo: 'ana@example.com',
      verificado: true,
    })
  })

  test.each([
    ['aud', { aud: 'otra-aplicacion' }],
    ['iss', { iss: 'https://example.com' }],
    ['nonce', { nonce: 'otro' }],
    ['nonce ausente', { nonce: undefined }],
    ['correo ausente', { email: undefined }],
    ['caducidad', { caduca: -10 }],
    ['caducidad ausente', { exp: undefined }],
  ])('se rechaza por %s', async (_, cambios) => {
    await expect(verificarIdToken(await firmar(cambios), 'nonce-bueno', google)).rejects.toThrow()
  })

  test('se rechaza con la firma de otra clave', async () => {
    await expect(
      verificarIdToken(await firmar({ claves: ajenas }), 'nonce-bueno', google),
    ).rejects.toThrow(/signature/)
  })

  test('sin GOOGLE_CLIENT_ID se rechaza todo', async () => {
    vi.stubEnv('GOOGLE_CLIENT_ID', '')
    try {
      await expect(verificarIdToken(await firmar(), 'nonce-bueno', google)).rejects.toThrow(
        'GOOGLE_CLIENT_ID',
      )
    } finally {
      vi.unstubAllEnvs()
    }
  })

  test('solo da por verificado un true exacto', async () => {
    for (const valor of ['true', 1, false, undefined]) {
      const token = await firmar({ email_verified: valor })
      expect((await verificarIdToken(token, 'nonce-bueno', google)).verificado).toBe(false)
    }
  })
})

describe('la ida', () => {
  test('manda a Google con state, nonce y PKCE, guardados en una cookie de 10 minutos', async () => {
    const respuesta = entrar()
    const destino = new URL(respuesta.headers.get('Location')!)
    expect(destino.origin).toBe('https://accounts.google.com')
    expect(Object.fromEntries(destino.searchParams)).toMatchObject({
      client_id: 'cliente-de-pruebas',
      redirect_uri: 'http://localhost:3000/acceso/google/retorno',
      response_type: 'code',
      scope: 'openid email',
      prompt: 'select_account',
      code_challenge_method: 'S256',
    })
    const cookie = respuesta.headers.get('Set-Cookie')!
    expect(cookie).toContain(destino.searchParams.get('state')!)
    expect(cookie).toContain(destino.searchParams.get('nonce')!)
    expect(cookie).toMatch(/; HttpOnly/)
    expect(cookie).toMatch(/; SameSite=Lax/)
    expect(cookie).toMatch(/; Max-Age=600/)
  })
})

describe('el retorno', () => {
  const ida = () => {
    const respuesta = irAGoogle()
    const parametros = new URL(respuesta.headers.get('Location')!).searchParams
    return {
      cookie: respuesta.headers.get('Set-Cookie')!.split(';')[0],
      state: parametros.get('state')!,
      nonce: parametros.get('nonce')!,
      reto: parametros.get('code_challenge')!,
    }
  }
  const retorno = (parametros: Record<string, string>, cookie = '') =>
    new Request(`http://localhost:3000/acceso/google/retorno?${new URLSearchParams(parametros)}`, {
      headers: { Cookie: cookie },
    })

  test('con state distinto al de la cookie, o sin cookie, da 400', async () => {
    const { cookie, state, nonce } = ida()
    idToken = await firmar({ nonce })
    for (const peticion of [
      retorno({ code: 'x', state: 'otro' }, cookie),
      retorno({ code: 'x' }, cookie),
      retorno({ code: 'x', state }),
      retorno({ code: 'x', state: '' }, 'entrada-google=..'),
      retorno({ code: 'x', state: 'a' }, 'entrada-google=a'),
    ]) {
      const respuesta = await volverDeGoogle(payload, peticion, google)
      expect(respuesta.status).toBe(400)
      expect(respuesta.headers.get('Set-Cookie')).not.toContain('payload-token')
      expect(peticionDeToken).toBeUndefined()
    }
    expect((await volver(retorno({ code: 'x', state: 'otro' }, cookie))).status).toBe(400)
  })

  test('con todo en orden abre la sesión y va a /panel', async () => {
    const { cookie, state, nonce, reto } = ida()
    idToken = await firmar({ nonce })
    const respuesta = await volverDeGoogle(
      payload,
      retorno({ code: 'codigo', state, redirect: 'https://example.com' }, cookie),
      google,
    )
    expect(respuesta.status).toBe(302)
    expect(respuesta.headers.get('Location')).toBe('/panel')

    const verificador = peticionDeToken!.get('code_verifier')!
    const huella = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(verificador))
    expect(Buffer.from(huella).toString('base64url')).toBe(reto)
    expect(Object.fromEntries(peticionDeToken!)).toMatchObject({
      code: 'codigo',
      grant_type: 'authorization_code',
      redirect_uri: 'http://localhost:3000/acceso/google/retorno',
    })

    const [borrada, sesion] = respuesta.headers.getSetCookie()
    expect(borrada).toMatch(/^entrada-google=;.*Expires=Thu, 01 Jan 1970/)
    const { cuerpo } = await pedirApi('GET', '/personas/me', { cookie: sesion })
    expect(cuerpo.user.email).toBe('ana@example.com')
  })

  test.each([
    ['no está dado de alta', { email: 'nadie@example.com' }],
    ['no tiene el correo verificado', { email_verified: false }],
  ])('quien %s vuelve a la entrada sin sesión', async (_, cambios) => {
    const { cookie, state, nonce } = ida()
    idToken = await firmar({ nonce, ...cambios })
    const respuesta = await volverDeGoogle(payload, retorno({ code: 'x', state }, cookie), google)
    expect(respuesta.headers.get('Location')).toBe('/panel/login?error=sin-acceso')
    expect((await payload.count({ collection: 'personas' })).totalDocs).toBe(1)
  })

  const anaPersona = async () =>
    (await resolverEntrada(payload, { correo: 'ana@example.com', verificado: true }))!

  test('quien no tiene acceso cierra la sesión que hubiera abierta', async () => {
    const abierta = await crearCookieSesion(payload, await anaPersona())
    const { cookie, state, nonce } = ida()
    idToken = await firmar({ nonce, email: 'nadie@example.com' })
    const respuesta = await volverDeGoogle(
      payload,
      retorno({ code: 'x', state }, `${cookie}; ${abierta.split(';')[0]}`),
      google,
    )
    expect(respuesta.headers.get('Location')).toBe('/panel/login?error=sin-acceso')
    const [, cerrada] = respuesta.headers.getSetCookie()
    expect(cerrada).toMatch(/^payload-token=;/)
    expect(Date.parse(/Expires=([^;]+)/.exec(cerrada)![1])).toBeLessThan(Date.now())
    const donde = (galleta: string) =>
      galleta.split('; ').filter((parte) => !/^(payload-token|Expires)=/.test(parte))
    expect(donde(cerrada)).toEqual(donde(abierta))
  })

  test('sin un state válido, o si se cancela, la sesión abierta se queda', async () => {
    const abierta = (await crearCookieSesion(payload, await anaPersona())).split(';')[0]
    const { cookie, state, nonce } = ida()
    idToken = await firmar({ nonce, email: 'nadie@example.com' })
    for (const peticion of [
      retorno({ code: 'x', state: 'otro' }, `${cookie}; ${abierta}`),
      retorno({ code: 'x', state }, abierta),
      retorno({ error: 'access_denied', state }, `${cookie}; ${abierta}`),
    ]) {
      const respuesta = await volverDeGoogle(payload, peticion, google)
      expect(String(respuesta.headers.getSetCookie())).not.toContain('payload-token')
    }
    expect(peticionDeToken).toBeUndefined()
  })

  describe('si algo falla', () => {
    let registrado: string

    beforeEach(() => {
      registrado = ''
      vi.spyOn(defaultLoggerOptions, 'write').mockImplementation((texto: unknown) => {
        registrado += String(texto)
        return true
      })
    })

    afterEach(() => {
      vi.restoreAllMocks()
    })

    const comprobarFallo = async (respuesta: Response) => {
      expect(respuesta.status).toBe(400)
      expect(await respuesta.text()).toContain('No se ha podido entrar')
      expect(respuesta.headers.getSetCookie()).toEqual([
        expect.stringMatching(/^entrada-google=;.*Expires=Thu, 01 Jan 1970/),
      ])
      expect(registrado).toContain('Entrada con Google')
      expect(registrado).not.toContain('ana@example.com')
    }

    test('un id_token de otra entrada da 400, sin datos personales en el registro', async () => {
      const { cookie, state } = ida()
      idToken = await firmar({ nonce: 'de-otra-entrada' })
      await comprobarFallo(
        await volverDeGoogle(payload, retorno({ code: 'x', state }, cookie), google),
      )
    })

    test('un fallo de la base da 400, sin datos personales en el registro', async () => {
      const { cookie, state, nonce } = ida()
      idToken = await firmar({ nonce })
      vi.spyOn(payload, 'find').mockRejectedValue(
        new Error('Failed query: select 1\nparams: ana@example.com'),
      )
      await comprobarFallo(
        await volverDeGoogle(payload, retorno({ code: 'x', state }, cookie), google),
      )
    })
  })

  test('quien cancela en Google vuelve a la entrada', async () => {
    const { cookie, state } = ida()
    const respuesta = await volver(retorno({ error: 'access_denied', state }, cookie))
    expect(respuesta.headers.get('Location')).toBe('/panel/login')
    expect(peticionDeToken).toBeUndefined()
  })
})
