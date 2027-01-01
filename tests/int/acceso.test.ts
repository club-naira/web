import { type AccessArgs, jwtSign, type Payload } from 'payload'
import { afterEach, beforeAll, beforeEach, describe, expect, test, vi } from 'vitest'

import { claveCorreo, puedeAdministrar } from '@/acceso/cuenta'
import { asegurarCuentasFijas, resolverEntrada } from '@/acceso/entrar'
import { publicadoOConSesion } from '@/acceso/reglas'
import { crearCookieSesion } from '@/acceso/sesion'
import type { Persona } from '@/payload-types'

import { pedirApi, prepararPayload } from './preparar'

let payload: Payload
let naira: Persona
let admin: Persona
let ana: Persona
let berta: Persona
let cookieNaira: string
let cookieAdmin: string
let cookieAna: string

beforeAll(async () => {
  payload = await prepararPayload()
  payload.logger.level = 'fatal'
})

beforeEach(async () => {
  await payload.db.pool.query('delete from personas')
  await asegurarCuentasFijas(payload)
  naira = (await entrar('naira@example.com'))!
  admin = (await entrar('admin@example.com'))!
  ana = await payload.create({
    collection: 'personas',
    data: { nombre: 'Ana', email: 'Ana.Ruiz@Gmail.com' },
  })
  berta = await payload.create({
    collection: 'personas',
    data: { nombre: 'Berta', email: 'berta@example.com' },
  })
  cookieNaira = await crearCookieSesion(payload, naira)
  cookieAdmin = await crearCookieSesion(payload, admin)
  cookieAna = await crearCookieSesion(payload, ana)
})

afterEach(() => {
  vi.unstubAllEnvs()
})

const entrar = (correo: string) => resolverEntrada(payload, { correo, verificado: true })

const buscar = (id: number) => payload.findByID({ collection: 'personas', id, disableErrors: true })

// Cada una puede con lo suyo: su propio id se iguala para comparar.
const permisos = async (cookie: string, { id }: Persona) => {
  const { cuerpo } = await pedirApi('GET', '/access', { cookie })
  return JSON.parse(JSON.stringify(cuerpo.collections).replaceAll(`"equals":${id}}`, '"equals":0}'))
}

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

  test('administran la cuenta del Naira y la de administración, y nadie más', () => {
    expect(puedeAdministrar({ email: ' NAIRA@example.com' })).toBe(true)
    expect(puedeAdministrar({ email: ' ADMIN@example.com' })).toBe(true)
    expect(puedeAdministrar({ email: 'otra@example.com' })).toBe(false)
    expect(puedeAdministrar({ email: null })).toBe(false)
    expect(puedeAdministrar(null)).toBe(false)
  })

  test.each(['PANEL_OWNER_EMAIL', 'PANEL_ADMIN_EMAIL'])(
    '%s se compara como los correos de Gmail',
    (variable) => {
      vi.stubEnv(variable, ' Inventada.Prueba@Gmail.com ')
      expect(puedeAdministrar({ email: 'inventadaprueba+x@gmail.com' })).toBe(true)
      expect(puedeAdministrar({ email: 'inventada.prueba@example.com' })).toBe(false)
    },
  )

  test.each([undefined, '', '  '])('sin configurar (%j), no administra nadie', (valor) => {
    vi.stubEnv('PANEL_ADMIN_EMAIL', valor)
    expect(puedeAdministrar({ email: 'admin@example.com' })).toBe(false)
    expect(puedeAdministrar({ email: 'naira@example.com' })).toBe(true)
    vi.stubEnv('PANEL_OWNER_EMAIL', valor)
    for (const email of ['naira@example.com', '', '  ', 'undefined']) {
      expect(puedeAdministrar({ email })).toBe(false)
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
    expect((await payload.count({ collection: 'personas' })).totalDocs).toBe(4)
  })

  test('una persona normal no puede cambiar su propio correo', async () => {
    const { estado } = await pedirApi('PATCH', `/personas/${ana.id}`, {
      cookie: cookieAna,
      datos: { email: 'naira2@example.com' },
    })
    expect(estado).toBe(403)
    expect((await buscar(ana.id))?.email).toBe(ana.email)
  })

  test.each(['naira@example.com', 'admin@example.com'])(
    '%s añade, ve, cambia y quita personas',
    async (correo) => {
      const cookie = await crearCookieSesion(payload, (await entrar(correo))!)
      const alta = await pedirApi('POST', '/personas', {
        cookie,
        datos: { nombre: 'Carla', email: 'carla@example.com' },
      })
      expect(alta.estado).toBe(201)
      const ruta = `/personas/${alta.cuerpo.doc.id}`
      const lista = await pedirApi('GET', '/personas', { cookie })
      expect(lista.cuerpo.totalDocs).toBe(5)
      const datos = { email: 'carla2@example.com' }
      expect((await pedirApi('PATCH', ruta, { cookie, datos })).estado).toBe(200)
      expect((await pedirApi('DELETE', ruta, { cookie })).estado).toBe(200)
    },
  )

  test('la cuenta de administración tiene los mismos permisos que la del Naira', async () => {
    const deNaira = await permisos(cookieNaira, naira)
    expect(deNaira.personas).toMatchObject({ create: true, delete: true })
    expect(deNaira.solicitudes).toMatchObject({ read: true, delete: true })
    expect(await permisos(cookieAdmin, admin)).toEqual(deNaira)

    const deAna = await permisos(cookieAna, ana)
    expect(deAna.personas).not.toHaveProperty('create')
    expect(deAna).not.toHaveProperty('solicitudes')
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

describe.each([
  ['la cuenta del Naira', 'naira@example.com'],
  ['la cuenta de administración', 'admin@example.com'],
])('%s', (cual, correo) => {
  let fija: Persona

  beforeEach(async () => {
    fija = (await entrar(correo))!
  })

  const varias = () => `/personas?where[id][in]=${fija.id},${berta.id}`

  test('nadie la borra', async () => {
    for (const cookie of [cookieNaira, cookieAdmin]) {
      const { estado, cuerpo } = await pedirApi('DELETE', `/personas/${fija.id}`, { cookie })
      expect(estado).toBe(403)
      expect(cuerpo.errors[0].message).toBe(`No se puede borrar ${cual}`)
    }
    expect((await pedirApi('DELETE', `/personas/${fija.id}`, { cookie: cookieAna })).estado).toBe(
      403,
    )
    await expect(
      payload.delete({ collection: 'personas', id: fija.id, overrideAccess: true }),
    ).rejects.toThrow('No se puede borrar')
    expect(await buscar(fija.id)).toMatchObject({ email: fija.email })
  })

  test('tampoco al borrar varias a la vez', async () => {
    for (const cookie of [cookieNaira, cookieAdmin]) {
      const { cuerpo } = await pedirApi('DELETE', varias(), { cookie })
      expect(JSON.stringify(cuerpo.errors)).toContain(`No se puede borrar ${cual}`)
      expect(await buscar(fija.id)).toMatchObject({ email: fija.email })
    }
    expect(await buscar(berta.id)).toBeNull()
  })

  test('nadie cambia su correo, ni cambiando varias a la vez', async () => {
    const ruta = `/personas/${fija.id}`
    const datos = { email: 'otra@example.com' }
    for (const cookie of [cookieNaira, cookieAdmin]) {
      const { estado, cuerpo } = await pedirApi('PATCH', ruta, { cookie, datos })
      expect(estado).toBe(403)
      expect(cuerpo.errors[0].message).toBe(`No se puede cambiar el correo de ${cual}`)
      await pedirApi('PATCH', `/personas?where[id][equals]=${fija.id}`, { cookie, datos })
      await pedirApi('PATCH', varias(), { cookie, datos })
      expect(await buscar(fija.id)).toMatchObject({ email: fija.email })
    }
    expect((await pedirApi('PATCH', ruta, { cookie: cookieAna, datos })).estado).toBe(403)
    await expect(
      payload.update({ collection: 'personas', id: fija.id, data: datos, overrideAccess: true }),
    ).rejects.toThrow('No se puede cambiar el correo')
    expect(await buscar(fija.id)).toMatchObject({ email: fija.email })
  })

  test('puede cambiarse el nombre', async () => {
    const { estado } = await pedirApi('PATCH', `/personas/${fija.id}`, {
      cookie: await crearCookieSesion(payload, fija),
      datos: { nombre: 'Otro nombre', email: fija.email },
    })
    expect(estado).toBe(200)
  })

  test('si dos servidores la crean a la vez, el segundo no falla', async () => {
    const antes = await payload.count({ collection: 'personas' })
    const vacia = await payload.find({ collection: 'personas', where: { id: { equals: 0 } } })
    const buscarDeVerdad = payload.find
    let veces = 0
    const buscarAntes = vi.spyOn(payload, 'find').mockImplementation(((opciones: never) => {
      const esta = JSON.stringify(opciones).includes(correo) && ++veces === 1
      return esta ? Promise.resolve(vacia) : buscarDeVerdad.call(payload, opciones)
    }) as never)
    try {
      await payload.config.onInit!(payload)
    } finally {
      buscarAntes.mockRestore()
    }
    expect(veces).toBe(2)
    expect(await payload.count({ collection: 'personas' })).toEqual(antes)
  })
})

describe('al arrancar', () => {
  const arrancar = async () => {
    await payload.config.onInit!(payload)
    await payload.config.onInit!(payload)
    const { docs } = await payload.find({ collection: 'personas', sort: 'id' })
    return docs.map(({ nombre, email }) => [nombre, email])
  }

  test('las dos cuentas se crean una sola vez, cada una con su nombre', async () => {
    await payload.db.pool.query('delete from personas')
    expect(await arrancar()).toEqual([
      ['Club Naira', 'naira@example.com'],
      ['Administración', 'admin@example.com'],
    ])
  })

  test.each([undefined, '', '  ', 'naira@example.com', ' NAIRA@example.com'])(
    'con PANEL_ADMIN_EMAIL %j no se crea una de más',
    async (valor) => {
      vi.stubEnv('PANEL_ADMIN_EMAIL', valor)
      await payload.db.pool.query('delete from personas')
      expect(await arrancar()).toEqual([['Club Naira', 'naira@example.com']])
    },
  )

  test('si ya era una persona normal, conserva su ficha y pasa a administrar', async () => {
    const cookie = await crearCookieSesion(payload, berta)
    expect((await pedirApi('GET', '/personas', { cookie })).cuerpo.totalDocs).toBe(1)
    vi.stubEnv('PANEL_ADMIN_EMAIL', 'BERTA@example.com')
    await arrancar()
    expect(await entrar('berta@example.com')).toMatchObject({ id: berta.id, nombre: 'Berta' })
    expect((await pedirApi('GET', '/personas', { cookie })).cuerpo.totalDocs).toBe(4)
  })
})

describe.each([
  ['cambia', 'nueva@example.com'],
  ['se vacía', ''],
  ['se quita', undefined],
])('si PANEL_ADMIN_EMAIL %s', (_, valor) => {
  beforeEach(() => {
    vi.stubEnv('PANEL_ADMIN_EMAIL', valor)
  })

  test('quien administraba queda como una persona normal, con la sesión abierta', async () => {
    const cookie = cookieAdmin
    const lista = await pedirApi('GET', '/personas', { cookie })
    expect(lista.cuerpo.docs.map(({ id }: Persona) => id)).toEqual([admin.id])
    const datos = { nombre: 'Intrusa', email: 'intrusa@example.com' }
    for (const [metodo, ruta] of [
      ['POST', '/personas'],
      ['PATCH', `/personas/${admin.id}`],
      ['PATCH', `/personas?where[id][equals]=${berta.id}`],
      ['DELETE', `/personas/${berta.id}`],
      ['DELETE', `/personas?where[id][equals]=${berta.id}`],
    ]) {
      expect((await pedirApi(metodo, ruta, { cookie, datos })).estado).toBe(403)
    }
    expect(await permisos(cookie, admin)).toEqual(await permisos(cookieAna, ana))
  })

  test('la cuenta del Naira ya la puede borrar', async () => {
    const ruta = `/personas/${admin.id}`
    expect((await pedirApi('DELETE', ruta, { cookie: cookieNaira })).estado).toBe(200)
    expect(await buscar(admin.id)).toBeNull()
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
    expect((await payload.count({ collection: 'personas' })).totalDocs).toBe(3)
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
    const entrada = Math.floor(Date.now() / 1000)
    const ficha = { id: ana.id, email: ana.email, collection: 'personas', entrada }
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

  describe('dura como mucho 30 días desde que se entra con Google', () => {
    const DIA = 86_400
    const INICIO = Date.parse('2027-02-01T10:00:00Z') / 1000
    const irA = (segundos: number) =>
      vi.useFakeTimers({ toFake: ['Date'], now: (INICIO + segundos) * 1000 })
    const leer = (cookie: string) =>
      JSON.parse(Buffer.from(cookie.split(';')[0].split('.')[1], 'base64url').toString())
    const renovar = (cookie: string, ruta = '/personas/refresh-token', datos?: object) =>
      pedirApi('POST', ruta, { cookie, datos })

    afterEach(() => void vi.useRealTimers())

    test('renovándola sin parar, acaba el día 30', async () => {
      irA(0)
      let cookie = await crearCookieSesion(payload, ana)
      expect(leer(cookie)).toMatchObject({ entrada: INICIO, exp: INICIO + 7 * DIA })
      for (let dia = 5; dia < 30; dia += 5) {
        irA(dia * DIA)
        const { estado, cabeceras, cuerpo } = await renovar(cookie)
        expect(estado, `día ${dia}`).toBe(200)
        cookie = cabeceras.get('Set-Cookie')!
        const exp = INICIO + Math.min(dia + 7, 30) * DIA
        expect(leer(cookie)).toMatchObject({ id: ana.id, entrada: INICIO, exp })
        expect(cuerpo.exp).toBe(exp)
      }
      irA(30 * DIA - 60)
      expect((await yo(cookie))?.id).toBe(ana.id)
      cookie = (await renovar(cookie)).cabeceras.get('Set-Cookie')!
      expect(leer(cookie).exp).toBe(INICIO + 30 * DIA)
      irA(30 * DIA + 1)
      expect(await yo(cookie)).toBeNull()
      expect((await renovar(cookie)).estado).toBe(403)
      // Entrar otra vez empieza de nuevo.
      expect((await yo(await crearCookieSesion(payload, ana)))?.id).toBe(ana.id)
    })

    test('sin el momento de la entrada, o si ya pasó, no vale aunque la firma sea buena', async () => {
      irA(0)
      const ficha = { id: ana.id, email: ana.email, collection: 'personas' }
      expect(await yo(await firmar(ficha))).toBeNull()
      expect(await yo(await firmar({ ...ficha, entrada: String(INICIO) }))).toBeNull()
      expect(await yo(await firmar({ ...ficha, entrada: INICIO - 30 * DIA }))).toBeNull()
      expect((await yo(await firmar({ ...ficha, entrada: INICIO - 29 * DIA })))?.id).toBe(ana.id)
    })

    test('ninguna dirección de Payload la cambia ni da otra sesión', async () => {
      irA(0)
      const cookie = await crearCookieSesion(payload, naira)
      irA(DIA)
      const datos = {
        entrada: INICIO + DIA,
        email: naira.email,
        password: 'inventada',
        token: 'inventado',
        nombre: 'Club Naira',
      }
      const cambio = await pedirApi('PATCH', `/personas/${naira.id}`, { cookie, datos })
      expect(cambio.estado).toBe(200)
      const cuerpo = await renovar(cookie, '/personas/refresh-token?entrada=9999999999', datos)
      expect(leer(cuerpo.cabeceras.get('Set-Cookie')!).entrada).toBe(INICIO)
      for (const ruta of ['login', 'first-register', 'forgot-password', 'reset-password', 'unlock'])
        expect(
          (await renovar(cookie, `/personas/${ruta}`, datos)).cabeceras.get('Set-Cookie'),
        ).toBe(null)
      const mia = await pedirApi('GET', '/personas/me', { cookie })
      expect(mia.cabeceras.get('Set-Cookie')).toBeNull()
    })
  })

  test('otra web no puede hacer cambios con la cookie', async () => {
    const datos = { nombre: 'Intrusa', email: 'intrusa@example.com' }
    for (const origen of ['https://example.com', 'null', null]) {
      const peticion = { cookie: cookieNaira, datos, origen }
      expect((await pedirApi('POST', '/personas', peticion)).estado).toBe(403)
      expect((await pedirApi('DELETE', `/personas/${ana.id}`, peticion)).estado).toBe(403)
    }
    expect((await payload.count({ collection: 'personas' })).totalDocs).toBe(4)
  })
})
