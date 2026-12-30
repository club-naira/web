import { type AccessArgs, jwtSign, type Payload } from 'payload'
import { beforeAll, beforeEach, describe, expect, test, vi } from 'vitest'

import { claveCorreo, esCuentaNaira } from '@/acceso/cuenta'
import { asegurarCuentaNaira, resolverEntrada } from '@/acceso/entrar'
import { publicadoOConSesion } from '@/acceso/reglas'
import { crearCookieSesion } from '@/acceso/sesion'
import type { Persona } from '@/payload-types'

import { pedirApi, prepararPayload } from './preparar'

let payload: Payload
let naira: Persona
let ana: Persona
let berta: Persona
let cookieNaira: string
let cookieAna: string

beforeAll(async () => {
  payload = await prepararPayload()
  payload.logger.level = 'fatal'
})

beforeEach(async () => {
  await payload.db.pool.query('delete from personas')
  await asegurarCuentaNaira(payload)
  naira = (await payload.find({ collection: 'personas' })).docs[0]
  ana = await payload.create({
    collection: 'personas',
    data: { nombre: 'Ana', email: 'Ana.Ruiz@Gmail.com' },
  })
  berta = await payload.create({
    collection: 'personas',
    data: { nombre: 'Berta', email: 'berta@example.com' },
  })
  cookieNaira = await crearCookieSesion(payload, naira)
  cookieAna = await crearCookieSesion(payload, ana)
})

const buscar = (id: number) => payload.findByID({ collection: 'personas', id, disableErrors: true })

const firmar = (fieldsToSign: Record<string, unknown>, secret = payload.secret, dura = 60) =>
  jwtSign({ fieldsToSign, secret, tokenExpiration: dura }).then(
    ({ token }) => `payload-token=${token}`,
  )

describe('la clave del correo', () => {
  test('en Gmail ignora mayúsculas, puntos y sufijo', () => {
    expect(claveCorreo(' Ana.Ruiz+x@Gmail.com ')).toBe('anaruiz@gmail.com')
    expect(claveCorreo('Ana.Ruiz+x@googlemail.com')).toBe('anaruiz@googlemail.com')
  })

  test('en otros dominios solo ignora mayúsculas y espacios', () => {
    expect(claveCorreo('Ana.Ruiz@Example.com')).toBe('ana.ruiz@example.com')
    expect(claveCorreo('a.b+c@example.com')).toBe('a.b+c@example.com')
    expect(claveCorreo('na.ira@gmail.com@example.com')).toBe('na.ira@gmail.com@example.com')
  })

  test('reconoce la cuenta del Naira y nunca a nadie si no está configurada', () => {
    expect(esCuentaNaira({ email: ' NAIRA@example.com' })).toBe(true)
    expect(esCuentaNaira({ email: 'otra@example.com' })).toBe(false)
    expect(esCuentaNaira(null)).toBe(false)
    const correo = process.env.PANEL_OWNER_EMAIL
    process.env.PANEL_OWNER_EMAIL = ''
    try {
      expect(esCuentaNaira({ email: '' })).toBe(false)
      expect(esCuentaNaira({ email: 'naira@example.com' })).toBe(false)
    } finally {
      process.env.PANEL_OWNER_EMAIL = correo
    }
  })

  test('no se repite, ni escrita de otra forma', async () => {
    await expect(
      payload.create({
        collection: 'personas',
        data: { nombre: 'Otra Ana', email: 'anaruiz+2@gmail.com' },
      }),
    ).rejects.toThrow()
    await expect(
      payload.db.pool.query(
        "insert into personas (nombre, email, clave_correo) values ('A', 'a@example.com', 'anaruiz@gmail.com')",
      ),
    ).rejects.toThrow(/unique/)
  })

  test('no se puede elegir al escribir ni ver al leer', async () => {
    const { estado, cuerpo } = await pedirApi('PATCH', `/personas/${ana.id}`, {
      cookie: cookieNaira,
      datos: { nombre: 'Ana María', claveCorreo: 'intrusa@example.com' },
    })
    expect(estado).toBe(200)
    expect(cuerpo.doc).not.toHaveProperty('claveCorreo')
    expect(await resolverEntrada(payload, { correo: ana.email, verificado: true })).not.toBeNull()
    expect(
      await resolverEntrada(payload, { correo: 'intrusa@example.com', verificado: true }),
    ).toBeNull()
  })
})

test('solo entra quien está dado de alta y con el correo verificado', async () => {
  const antes = await payload.count({ collection: 'personas' })
  expect(
    await resolverEntrada(payload, { correo: 'nadie@example.com', verificado: true }),
  ).toBeNull()
  expect(await resolverEntrada(payload, { correo: ana.email, verificado: false })).toBeNull()
  expect(
    (await resolverEntrada(payload, { correo: 'ANA.RUIZ@gmail.com', verificado: true }))?.id,
  ).toBe(ana.id)
  expect(await payload.count({ collection: 'personas' })).toEqual(antes)
})

test('la cookie de sesión lleva sus protecciones y dura 7 días', () => {
  expect(cookieAna).toMatch(/^payload-token=[^;]+;/)
  expect(cookieAna).toMatch(/; HttpOnly/)
  expect(cookieAna).toMatch(/; SameSite=Lax/)
  expect(cookieAna).toMatch(/; Path=\/(;|$)/)
  expect(cookieAna).not.toMatch(/Secure/)
  const caduca = Date.parse(/Expires=([^;]+)/.exec(cookieAna)![1])
  expect(Math.abs(caduca - Date.now() - 604_800_000)).toBeLessThan(5_000)
})

test('sin sesión solo se ve lo publicado', () => {
  const con = (user: Persona | null) => publicadoOConSesion({ req: { user } } as AccessArgs)
  expect(con(null)).toEqual({ _status: { equals: 'published' } })
  expect(con(ana)).toBe(true)
})

test('con la web en https la cookie es Secure', async () => {
  vi.stubEnv('URL_WEB', 'https://example.com')
  vi.resetModules()
  try {
    const { Personas } = await import('@/colecciones/Personas')
    expect(Personas.auth).toMatchObject({ cookies: { secure: true } })
  } finally {
    vi.unstubAllEnvs()
  }
})

describe('por la API', () => {
  test('sin sesión no se lee ni se cambia nada', async () => {
    expect((await pedirApi('GET', '/personas')).estado).toBe(403)
    expect((await pedirApi('GET', `/personas/${ana.id}`)).estado).toBe(403)
    expect((await pedirApi('DELETE', `/personas/${ana.id}`)).estado).toBe(403)
    expect(
      (await pedirApi('POST', '/personas', { datos: { nombre: 'X', email: 'x@example.com' } }))
        .estado,
    ).toBe(403)
  })

  test('una persona normal no puede leer, crear, cambiar ni borrar otras personas', async () => {
    const lista = await pedirApi('GET', '/personas', { cookie: cookieAna })
    expect(lista.cuerpo.docs.map(({ id }: Persona) => id)).toEqual([ana.id])
    expect((await pedirApi('GET', `/personas/${berta.id}`, { cookie: cookieAna })).estado).toBe(404)

    const datos = { nombre: 'Intrusa', email: 'intrusa@example.com' }
    for (const [metodo, ruta] of [
      ['POST', '/personas'],
      ['PATCH', `/personas/${berta.id}`],
      ['PATCH', `/personas?where[id][equals]=${berta.id}`],
      ['DELETE', `/personas/${berta.id}`],
      ['DELETE', `/personas?where[id][equals]=${berta.id}`],
    ]) {
      expect((await pedirApi(metodo, ruta, { cookie: cookieAna, datos })).estado).toBe(403)
    }
    expect(await buscar(berta.id)).toMatchObject({ nombre: 'Berta', email: berta.email })
    expect((await payload.count({ collection: 'personas' })).totalDocs).toBe(3)
  })

  test('una persona normal no puede cambiar su propio correo', async () => {
    const { estado } = await pedirApi('PATCH', `/personas/${ana.id}`, {
      cookie: cookieAna,
      datos: { email: 'naira2@example.com' },
    })
    expect(estado).toBe(403)
    expect((await buscar(ana.id))?.email).toBe(ana.email)
  })

  test('la cuenta del Naira añade, ve, cambia y quita personas', async () => {
    const alta = await pedirApi('POST', '/personas', {
      cookie: cookieNaira,
      datos: { nombre: 'Carla', email: 'carla@example.com' },
    })
    expect(alta.estado).toBe(201)
    const ruta = `/personas/${alta.cuerpo.doc.id}`
    const lista = await pedirApi('GET', '/personas', { cookie: cookieNaira })
    expect(lista.cuerpo.totalDocs).toBe(4)
    const datos = { email: 'carla2@example.com' }
    expect((await pedirApi('PATCH', ruta, { cookie: cookieNaira, datos })).estado).toBe(200)
    expect((await pedirApi('DELETE', ruta, { cookie: cookieNaira })).estado).toBe(200)
  })

  test('las entradas con contraseña de Payload están cerradas', async () => {
    await payload.db.pool.query('delete from personas')
    const datos = {
      nombre: 'Intrusa',
      email: 'naira@example.com',
      password: 'una-clave',
      token: 'x',
    }
    for (const ruta of ['login', 'first-register', 'forgot-password', 'reset-password', 'unlock']) {
      const { estado, cabeceras } = await pedirApi('POST', `/personas/${ruta}`, { datos })
      expect([ruta, estado]).toEqual([ruta, 403])
      expect(cabeceras.get('Set-Cookie')).toBeNull()
    }
    expect((await pedirApi('POST', '/personas/verify/x')).estado).toBe(403)
    expect((await payload.count({ collection: 'personas' })).totalDocs).toBe(0)
  })
})

describe('la cuenta del Naira', () => {
  test('nadie borra la cuenta del Naira', async () => {
    const ruta = `/personas/${naira.id}`
    expect((await pedirApi('DELETE', ruta, { cookie: cookieNaira })).estado).toBe(403)
    expect((await pedirApi('DELETE', ruta, { cookie: cookieAna })).estado).toBe(403)
    await pedirApi('DELETE', `/personas?where[id][equals]=${naira.id}`, { cookie: cookieNaira })
    await expect(
      payload.delete({ collection: 'personas', id: naira.id, overrideAccess: true }),
    ).rejects.toThrow('no se puede borrar')
    expect(await buscar(naira.id)).toMatchObject({ email: naira.email })
  })

  test('nadie cambia el correo de la cuenta del Naira', async () => {
    const ruta = `/personas/${naira.id}`
    const datos = { email: 'otra@example.com' }
    expect((await pedirApi('PATCH', ruta, { cookie: cookieNaira, datos })).estado).toBe(403)
    expect((await pedirApi('PATCH', ruta, { cookie: cookieAna, datos })).estado).toBe(403)
    await expect(
      payload.update({ collection: 'personas', id: naira.id, data: datos, overrideAccess: true }),
    ).rejects.toThrow('no se puede cambiar')
    expect(await buscar(naira.id)).toMatchObject({ email: naira.email })
  })

  test('puede cambiarse el nombre', async () => {
    const { estado } = await pedirApi('PATCH', `/personas/${naira.id}`, {
      cookie: cookieNaira,
      datos: { nombre: 'El Naira', email: naira.email },
    })
    expect(estado).toBe(200)
  })

  test('al arrancar sin la cuenta del Naira, se crea una sola vez', async () => {
    await payload.db.pool.query('delete from personas')
    await payload.config.onInit!(payload)
    await payload.config.onInit!(payload)
    const { docs } = await payload.find({ collection: 'personas' })
    expect(docs.map(({ email }) => email)).toEqual(['naira@example.com'])
  })

  test('si dos servidores arrancan a la vez, el segundo no falla', async () => {
    const antes = await payload.count({ collection: 'personas' })
    const vacia = await payload.find({ collection: 'personas', where: { id: { equals: 0 } } })
    const buscarAntes = vi.spyOn(payload, 'find').mockResolvedValueOnce(vacia)
    await payload.config.onInit!(payload)
    expect(buscarAntes.mock.calls.filter(([a]) => a.collection === 'personas')).toHaveLength(2)
    buscarAntes.mockRestore()
    expect(await payload.count({ collection: 'personas' })).toEqual(antes)
  })
})

describe('la sesión', () => {
  const yo = async (cookie: string) =>
    (await pedirApi('GET', '/personas/me', { cookie })).cuerpo.user

  test('reconoce a cada una sin devolver el token', async () => {
    const { cuerpo } = await pedirApi('GET', '/personas/me', { cookie: cookieAna })
    expect(cuerpo.user.id).toBe(ana.id)
    expect(cuerpo).not.toHaveProperty('token')
  })

  test('una persona borrada pierde el acceso con su cookie vigente', async () => {
    await pedirApi('DELETE', `/personas/${ana.id}`, { cookie: cookieNaira })
    expect(await yo(cookieAna)).toBeNull()
    expect((await pedirApi('GET', '/personas', { cookie: cookieAna })).estado).toBe(403)
    expect((await pedirApi('POST', '/personas/refresh-token', { cookie: cookieAna })).estado).toBe(
      403,
    )
    expect(await buscar(ana.id)).toBeNull()
    expect((await payload.count({ collection: 'personas' })).totalDocs).toBe(2)
  })

  test('si se cambia el correo de una ficha, la cookie anterior deja de valer', async () => {
    await payload.update({
      collection: 'personas',
      id: ana.id,
      data: { email: 'sustituta@example.com' },
    })
    expect(await yo(cookieAna)).toBeNull()
  })

  test('rechaza cookies falsas, caducadas o de otra colección', async () => {
    const ficha = { id: ana.id, email: ana.email, collection: 'personas' }
    expect((await yo(await firmar(ficha)))?.id).toBe(ana.id)
    expect(await yo(await firmar(ficha, 'otro-secreto'))).toBeNull()
    expect(await yo(await firmar(ficha, payload.secret, -10))).toBeNull()
    expect(await yo(await firmar({ ...ficha, collection: 'otras' }))).toBeNull()
    expect(await yo(await firmar({ ...ficha, id: { not_equals: 0 } }))).toBeNull()
    const codificar = (valor: object) => Buffer.from(JSON.stringify(valor)).toString('base64url')
    const sinFirma = `${codificar({ alg: 'none' })}.${codificar({ ...ficha, exp: 9999999999 })}.`
    expect(await yo(`payload-token=${sinFirma}`)).toBeNull()
  })

  test('renovar y salir funcionan con esta cookie', async () => {
    const renovada = await pedirApi('POST', '/personas/refresh-token', { cookie: cookieAna })
    expect(renovada.estado).toBe(200)
    expect(renovada.cuerpo).not.toHaveProperty('refreshedToken')
    const cookie = renovada.cabeceras.get('Set-Cookie')!
    expect((await yo(cookie))?.id).toBe(ana.id)

    const salida = await pedirApi('POST', '/personas/logout', { cookie })
    expect(salida.estado).toBe(200)
    const vacia = salida.cabeceras.get('Set-Cookie')!
    expect(vacia).toMatch(/^payload-token=;/)
    expect(Date.parse(/Expires=([^;]+)/.exec(vacia)![1])).toBeLessThan(Date.now())
  })

  test('otra web no puede hacer cambios con la cookie', async () => {
    const datos = { nombre: 'Intrusa', email: 'intrusa@example.com' }
    for (const origen of ['https://example.com', 'null', null]) {
      const peticion = { cookie: cookieNaira, datos, origen }
      expect((await pedirApi('POST', '/personas', peticion)).estado).toBe(403)
      expect((await pedirApi('DELETE', `/personas/${ana.id}`, peticion)).estado).toBe(403)
    }
    expect((await payload.count({ collection: 'personas' })).totalDocs).toBe(3)
  })
})
