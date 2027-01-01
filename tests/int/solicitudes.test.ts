import { inspect } from 'node:util'

import { defaultLoggerOptions, type Payload } from 'payload'
import { afterEach, beforeAll, beforeEach, describe, expect, test, vi } from 'vitest'

import { asegurarCuentasFijas, resolverEntrada } from '@/acceso/entrar'
import { crearCookieSesion } from '@/acceso/sesion'
import type { Persona } from '@/payload-types'
import { AvisoSolicitudes, resumenSolicitudes } from '@/solicitudes/Avisos'
import { avisarSolicitud, configurarCorreo } from '@/solicitudes/avisar'
import { cifrar, descifrar } from '@/solicitudes/cifrar'
import { guardarSolicitud } from '@/solicitudes/guardar'
import { ibanValido, normalizarIban } from '@/solicitudes/iban'
import { limpiarSolicitudes, mesesAntes } from '@/solicitudes/limpiar'
import { AUTORIZACIONES, type DatosSolicitud, validarSolicitud } from '@/solicitudes/validar'

import { FINAL_DEL_IBAN, pedirApi, prepararPayload } from './preparar'

const IBAN = 'ES9121000418450200051332'
const AHORA = new Date('2026-12-30T12:00:00.000Z')
const DIA = 86_400_000

const RELLENO: Record<string, string> = {
  nombre: 'Inventada Apellidez',
  fechaNacimiento: '2014-05-06',
  correo: 'inventada@example.com',
  direccion: 'Calle Imaginaria, 7, 2.º B',
  codigoPostal: '38001',
  localidad: 'Santa Cruz de Tenerife',
  tutorNombre: 'Tutora Ficticia',
  tutorCorreo: 'tutora@example.com',
  tutorTelefono: '600 000 123',
  iban: 'es91 2100 0418 4502 0005 1332',
  privacidad: 'on',
  actividades: 'on',
  usoImagenes: 'si',
}

function validar(cambios: Record<string, string | undefined> = {}, ahora = AHORA) {
  const form = new FormData()
  for (const [campo, valor] of Object.entries({ ...RELLENO, ...cambios })) {
    if (valor !== undefined) form.append(campo, valor)
  }
  return validarSolicitud(form, ahora)
}

function datosValidos(cambios?: Record<string, string | undefined>): DatosSolicitud {
  const resultado = validar(cambios)
  if (!resultado.ok) throw new Error(JSON.stringify(resultado.errores))
  return resultado.datos
}

const erroresDe = (cambios: Record<string, string | undefined>) => {
  const resultado = validar(cambios)
  return resultado.ok ? {} : resultado.errores
}

let payload: Payload
let naira: Persona
let admin: Persona
let ana: Persona
let cookieNaira: string
let cookieAdmin: string
let cookieAna: string
let escrito: string

beforeAll(async () => {
  payload = await prepararPayload()
  await asegurarCuentasFijas(payload)
  naira = (await resolverEntrada(payload, { correo: 'naira@example.com', verificado: true }))!
  admin = (await resolverEntrada(payload, { correo: 'admin@example.com', verificado: true }))!
  ana = await payload.create({
    collection: 'personas',
    data: { nombre: 'Ana', email: 'ana@example.com' },
  })
  cookieNaira = await crearCookieSesion(payload, naira)
  cookieAdmin = await crearCookieSesion(payload, admin)
  cookieAna = await crearCookieSesion(payload, ana)
})

beforeEach(async () => {
  await payload.db.pool.query('delete from solicitudes')
  escrito = ''
  const anotar = (...textos: unknown[]) => {
    escrito += textos.map((texto) => (typeof texto === 'string' ? texto : inspect(texto))).join(' ')
    return true
  }
  vi.spyOn(defaultLoggerOptions, 'write').mockImplementation(anotar)
  for (const nivel of ['log', 'info', 'warn', 'error'] as const) {
    vi.spyOn(console, nivel).mockImplementation(anotar)
  }
})

afterEach(() => {
  vi.restoreAllMocks()
  vi.unstubAllEnvs()
})

const sinDatos = (texto: string) => {
  for (const dato of [
    'nventada',
    'Apellidez',
    'Imaginaria',
    'Ficticia',
    'tutora@',
    '600 000 123',
    '600000123',
    IBAN,
    'v1.',
  ]) {
    expect(texto).not.toContain(dato)
  }
  expect(texto).not.toMatch(FINAL_DEL_IBAN)
}

const filas = async () =>
  (await payload.db.pool.query('select * from solicitudes order by id')).rows as Record<
    string,
    unknown
  >[]

async function sinTransacciones() {
  expect(payload.db.sessions).toEqual({})
  const { rows } = await payload.db.pool.query(
    "select 1 from pg_stat_activity where datname = current_database() and state like 'idle in transaction%'",
  )
  expect(rows).toEqual([])
}

async function crear(idEnvio = crypto.randomUUID(), cambios?: Record<string, string | undefined>) {
  expect(await guardarSolicitud(payload, datosValidos(cambios), idEnvio)).toBe('guardada')
  return (await filas()).at(-1)!.id as number
}

const poner = (id: number, columna: 'created_at' | 'tramitada_en', fecha: Date) =>
  payload.db.pool.query(`update solicitudes set ${columna} = $1 where id = $2`, [fecha, id])

describe('IBAN', () => {
  test('se comprueba el formato español y el módulo 97', () => {
    expect(ibanValido('es91 2100 0418 4502 0005 1332')).toBe(true)
    expect(ibanValido('ES91-2100-0418-4502-0005-1332')).toBe(true)
    expect(ibanValido('es91 2100 0418 4502 0005 1333')).toBe(false)
    expect(ibanValido('')).toBe(false)
    expect(ibanValido('GB82 WEST 1234 5698 7654 32')).toBe(false)
    expect(ibanValido(`${IBAN}0`)).toBe(false)
    expect(normalizarIban(' es91 2100 0418 4502 0005 1332 ')).toBe(IBAN)
  })

  test('se cifra y se descifra, cada vez distinto', () => {
    expect(descifrar(cifrar(IBAN))).toBe(IBAN)
    expect(cifrar(IBAN)).not.toBe(cifrar(IBAN))
    expect(cifrar(IBAN)).toMatch(/^v1\.[\w-]{16}\.[\w-]{22}\.[\w-]{32}$/)
  })

  test('alterar cualquier carácter da error', () => {
    const cifrado = cifrar(IBAN)
    for (let i = 0; i < cifrado.length; i++) {
      for (const letra of ['A', 'B', '.']) {
        if (letra === cifrado[i]) continue
        expect(() => descifrar(cifrado.slice(0, i) + letra + cifrado.slice(i + 1))).toThrow()
      }
    }
    const [version, iv, tag, datos] = cifrado.split('.')
    const corta = Buffer.from(tag, 'base64url').subarray(0, 4).toString('base64url')
    expect(() => descifrar([version, iv, corta, datos].join('.'))).toThrow()
    expect(() => descifrar(`${cifrado}.x`)).toThrow()
    expect(() => descifrar('')).toThrow()
  })

  test.each([
    ['sin clave', ''],
    ['clave corta', Buffer.alloc(16).toString('base64')],
    ['clave que no es base64', 'á'.repeat(44)],
  ])('%s no cifra, y la solicitud no se guarda', async (_, clave) => {
    vi.stubEnv('CLAVE_IBAN', clave)
    expect(() => cifrar(IBAN)).toThrow('CLAVE_IBAN')
    await expect(guardarSolicitud(payload, datosValidos(), 'sin-clave')).rejects.toThrow(
      /^No se pudo guardar la solicitud$/,
    )
    expect(await filas()).toHaveLength(0)
    expect(escrito).toContain('No se pudo guardar la solicitud')
    sinDatos(escrito)
  })
})

describe('validar', () => {
  test('una solicitud correcta sale limpia, con el texto exacto y la fecha', () => {
    const { autorizaciones, ...datos } = datosValidos({ nombre: '  Inventada \n Apellidez\u0000' })
    expect(datos).toEqual({
      nombre: 'Inventada Apellidez',
      fechaNacimiento: '2014-05-06T12:00:00.000Z',
      correo: 'inventada@example.com',
      direccion: 'Calle Imaginaria, 7, 2.º B',
      codigoPostal: '38001',
      localidad: 'Santa Cruz de Tenerife',
      tutorNombre: 'Tutora Ficticia',
      tutorCorreo: 'tutora@example.com',
      tutorTelefono: '600 000 123',
      iban: IBAN,
      usoImagenes: 'si',
      informacion: false,
    })
    expect(autorizaciones.fecha).toBe(AHORA.toISOString())
    expect(autorizaciones.texto.split('\n')).toEqual([
      `[Sí] ${AUTORIZACIONES.privacidad}`,
      `[Sí] ${AUTORIZACIONES.actividades}`,
      `[Sí] ${AUTORIZACIONES.usoImagenes}`,
      `[No] ${AUTORIZACIONES.informacion}`,
    ])
  })

  test('el uso de imágenes hay que contestarlo, y vale que no', () => {
    expect(Object.keys(erroresDe({ usoImagenes: undefined }))).toEqual(['usoImagenes'])
    expect(Object.keys(erroresDe({ usoImagenes: 'quizá' }))).toEqual(['usoImagenes'])
    const datos = datosValidos({ usoImagenes: 'no' })
    expect(datos.usoImagenes).toBe('no')
    expect(datos.autorizaciones.texto).toContain(`[No] ${AUTORIZACIONES.usoImagenes}`)
  })

  test('el correo de la niña es opcional; si se escribe, tiene que ser válido', () => {
    expect(datosValidos({ correo: '' }).correo).toBeUndefined()
    expect(datosValidos({ correo: undefined }).correo).toBeUndefined()
    expect(Object.keys(erroresDe({ correo: 'inventada@example' }))).toEqual(['correo'])
  })

  test('vacío, señala todo lo obligatorio', () => {
    const vacio = validarSolicitud(new FormData(), AHORA)
    expect(vacio.ok ? [] : Object.keys(vacio.errores)).toEqual([
      'nombre',
      'fechaNacimiento',
      'direccion',
      'codigoPostal',
      'localidad',
      'tutorNombre',
      'tutorCorreo',
      'tutorTelefono',
      'iban',
      'privacidad',
      'actividades',
      'usoImagenes',
    ])
  })

  test('las autorizaciones obligatorias no se dan por marcadas', () => {
    expect(Object.keys(erroresDe({ privacidad: 'false', actividades: undefined }))).toEqual([
      'privacidad',
      'actividades',
    ])
  })

  test('la fecha de nacimiento existe y no es futura, contada en Canarias', () => {
    for (const fechaNacimiento of ['2026-12-31', '2015-02-30', '06/05/2014', '0214-05-06', 'x']) {
      expect(Object.keys(erroresDe({ fechaNacimiento }))).toEqual(['fechaNacimiento'])
    }
    const verano = new Date('2026-07-01T23:30:00.000Z')
    expect(validar({ fechaNacimiento: '2026-07-02' }, verano).ok).toBe(true)
  })

  test.each([
    '922 00 00 00',
    '+34 600-000-123',
    '0034600000123',
    '+44 (0)20 7946 0958',
    '+58 412 0000000',
  ])('admite el teléfono %s', (tutorTelefono) => {
    expect(datosValidos({ tutorTelefono }).tutorTelefono).toBe(tutorTelefono)
  })

  test('rechaza lo que no puede ser', () => {
    for (const tutorTelefono of ['12345', '600 000 12', '+34 100 000 000', 'el de casa']) {
      expect(Object.keys(erroresDe({ tutorTelefono }))).toEqual(['tutorTelefono'])
    }
    for (const codigoPostal of ['3800', '53001', '00100', 'ABCDE']) {
      expect(Object.keys(erroresDe({ codigoPostal }))).toEqual(['codigoPostal'])
    }
    for (const nombre of ['   ', 'x'.repeat(151)]) {
      expect(Object.keys(erroresDe({ nombre }))).toEqual(['nombre'])
    }
    expect(Object.keys(erroresDe({ iban: 'ES91 2100 0418 4502 0005 1333' }))).toEqual(['iban'])
  })
})

describe('guardar', () => {
  test('el IBAN no está en claro en ninguna columna', async () => {
    await crear()
    const [fila] = await filas()
    const todo = JSON.stringify(fila).replace(/\s/g, '').toUpperCase()
    expect(todo).not.toContain(IBAN)
    expect(todo).not.toContain(IBAN.slice(4, 20))
    expect(fila.iban_final).toBe('1332')
    expect(descifrar(fila.iban_cifrado as string)).toBe(IBAN)
    expect(fila).toMatchObject({ estado: 'nueva', tramitada_en: null })
    const { rows } = await payload.db.pool.query(
      "select table_name from information_schema.tables where table_name like '%solicitudes%'",
    )
    expect(rows).toEqual([{ table_name: 'solicitudes' }])
  })

  test('el mismo idEnvio dos veces a la vez guarda una', async () => {
    const enviar = () => guardarSolicitud(payload, datosValidos(), 'doble-pulsacion')
    expect((await Promise.all([enviar(), enviar()])).sort()).toEqual(['guardada', 'repetida'])
    expect(await enviar()).toBe('repetida')
    expect(await filas()).toHaveLength(1)
    sinDatos(escrito)
  })

  test('aunque nadie mire antes, la base no deja repetir el idEnvio', async () => {
    await crear('unico')
    await expect(
      payload.db.pool.query(
        'insert into solicitudes select (jsonb_populate_record(s, \'{"id": 999999}\')).* from solicitudes s',
      ),
    ).rejects.toThrow(/unique/)
  })

  test('la número 21 en una hora no entra, y las de antes no cuentan', async () => {
    for (let i = 0; i < 20; i++) await crear(`envio-${i}`)
    expect(await guardarSolicitud(payload, datosValidos(), 'envio-20')).toBe('limite')
    expect(await guardarSolicitud(payload, datosValidos(), 'envio-3')).toBe('repetida')
    expect(await filas()).toHaveLength(20)
    await poner((await filas())[0].id as number, 'created_at', new Date(Date.now() - 3_601_000))
    expect(await guardarSolicitud(payload, datosValidos(), 'envio-20')).toBe('guardada')
  })

  test('el límite aguanta más envíos a la vez que conexiones hay', async () => {
    const enviar = (idEnvio: string) => guardarSolicitud(payload, datosValidos(), idEnvio)

    const respuestas = await Promise.all(
      Array.from({ length: 60 }, (_, i) => enviar(`a-la-vez-${i % 50}`)),
    )
    expect(await filas()).toHaveLength(20)
    expect(respuestas.filter((respuesta) => respuesta === 'guardada')).toHaveLength(20)

    await payload.db.pool.query(
      'delete from solicitudes where id = (select min(id) from solicitudes)',
    )
    const ultimo = await Promise.all([enviar('ultimo'), enviar('ultimo'), enviar('ultimo')])
    expect(ultimo.sort()).toEqual(['guardada', 'repetida', 'repetida'])
    await sinTransacciones()
  })

  test('un fallo a la vez que otros envíos se deshace y no los estropea', async () => {
    const mala = { ...datosValidos(), nombre: 'Inventada\u0000' }
    const respuestas = await Promise.allSettled(
      Array.from({ length: 24 }, (_, i) =>
        guardarSolicitud(payload, i % 2 ? mala : datosValidos(), `mezcla-${i}`),
      ),
    )
    respuestas.forEach((respuesta, i) =>
      expect(respuesta).toMatchObject(i % 2 ? { status: 'rejected' } : { value: 'guardada' }),
    )
    expect(await filas()).toHaveLength(12)
    await sinTransacciones()
    sinDatos(escrito)
  })

  test('si falla la base, sale un error sin datos y sin causa', async () => {
    const error = await guardarSolicitud(
      payload,
      { ...datosValidos(), nombre: 'Inventada\u0000' },
      'falla',
    ).catch((e) => e)
    expect(error).toBeInstanceOf(Error)
    expect(error.message).toBe('No se pudo guardar la solicitud')
    sinDatos(inspect(error, { depth: 9, showHidden: true }))
    sinDatos(escrito)
    expect(escrito).toContain('22021')
  })
})

describe('por la API', () => {
  let id: number

  beforeEach(async () => {
    id = await crear()
  })

  const rutas = (): [string, string, unknown?][] => [
    ['GET', '/solicitudes'],
    ['GET', '/solicitudes?where[nombre][like]=Inventada'],
    ['GET', '/solicitudes/count'],
    ['GET', '/solicitudes/count?where[nombre][like]=Inventada'],
    ['GET', `/solicitudes/${id}`],
    ['GET', `/solicitudes/${id}/iban`],
    ['GET', '/solicitudes/999999/iban'],
    ['POST', '/solicitudes/access'],
    ['POST', `/solicitudes/access/${id}`, {}],
    ['POST', '/solicitudes/access/999999', {}],
    ['PATCH', `/solicitudes/${id}`, { estado: 'tramitada' }],
    ['PATCH', '/solicitudes?where[id][exists]=true', { estado: 'tramitada' }],
    ['DELETE', `/solicitudes/${id}`],
    ['DELETE', '/solicitudes?where[id][exists]=true'],
  ]

  test.each<[string, () => string | undefined]>([
    ['una persona normal', () => cookieAna],
    ['alguien sin sesión', () => undefined],
    ['quien administraba y sigue dentro', () => cookieAdmin],
  ])('%s no lista, lee, cuenta, cambia, borra ni ve el IBAN', async (_, cookieDe) => {
    const cookie = cookieDe()
    if (cookie === cookieAdmin) vi.stubEnv('PANEL_ADMIN_EMAIL', 'nueva@example.com')
    for (const [metodo, ruta, datos] of rutas()) {
      const { estado, cuerpo } = await pedirApi(metodo, ruta, { cookie, datos })
      expect([metodo, ruta, estado]).toEqual([metodo, ruta, 403])
      sinDatos(JSON.stringify(cuerpo))
    }
    expect(await filas()).toMatchObject([{ estado: 'nueva' }])
  })

  const ADMINISTRAN: [string, () => string][] = [
    ['la cuenta del Naira', () => cookieNaira],
    ['la cuenta de administración', () => cookieAdmin],
  ]

  test.each(ADMINISTRAN)('%s recibe sus permisos, como los da Payload', async (_, cookie) => {
    const pedir = (ruta: string) =>
      pedirApi('POST', `/solicitudes/access${ruta}`, { cookie: cookie(), datos: {} })
    for (const ruta of ['', `/${id}`]) {
      const { estado, cuerpo } = await pedir(ruta)
      expect(estado).toBe(200)
      expect(cuerpo).toMatchObject({
        read: true,
        update: true,
        delete: true,
        fields: { estado: { read: true, update: true }, nombre: { read: true } },
      })
      expect(cuerpo).not.toHaveProperty('create')
      expect(cuerpo.fields.nombre).not.toHaveProperty('update')
      sinDatos(JSON.stringify(cuerpo))
    }
    expect((await pedir('/999999')).estado).toBe(404)
  })

  test('nadie crea por la API, ni quien administra', async () => {
    const { nombre, estado } = (await payload.findByID({ collection: 'solicitudes', id }))!
    for (const cookie of [undefined, cookieAna, cookieNaira, cookieAdmin]) {
      for (const ruta of ['/solicitudes', `/solicitudes/${id}/duplicate`]) {
        const respuesta = await pedirApi('POST', ruta, { cookie, datos: { nombre, estado } })
        expect(respuesta.estado).toBeGreaterThanOrEqual(400)
        if (ruta === '/solicitudes') expect(respuesta.estado).toBe(403)
      }
    }
    expect(await filas()).toHaveLength(1)
  })

  test('no se llega a ellas por bloqueos, preferencias ni relaciones', async () => {
    const rel = await payload.db.pool.query(
      "select table_name from information_schema.columns where column_name = 'solicitudes_id'",
    )
    expect(rel.rows).toEqual([])
    const bloqueo = await pedirApi('POST', '/payload-locked-documents?depth=2', {
      cookie: cookieAna,
      datos: {
        document: { relationTo: 'solicitudes', value: id },
        user: { relationTo: 'personas', value: ana.id },
      },
    })
    const bloqueos = await pedirApi('GET', '/payload-locked-documents?depth=2', {
      cookie: cookieAna,
    })
    expect(bloqueo.cuerpo.doc).not.toHaveProperty('document')
    sinDatos(JSON.stringify([bloqueo.cuerpo, bloqueos.cuerpo]))
    await pedirApi('POST', `/payload-preferences/collection-solicitudes-${id}`, {
      cookie: cookieNaira,
      datos: { value: { abierta: true } },
    })
    const preferencias = await pedirApi('GET', '/payload-preferences', { cookie: cookieAna })
    expect(JSON.stringify(preferencias.cuerpo)).not.toContain('solicitudes')
  })

  test.each(ADMINISTRAN)('%s ve la solicitud, y el IBAN solo al pedirlo', async (_, cookieDe) => {
    const cookie = cookieDe()
    const lista = await pedirApi('GET', '/solicitudes', { cookie })
    const una = await pedirApi('GET', `/solicitudes/${id}?showHiddenFields=true`, {
      cookie,
    })
    expect(una.cuerpo).toMatchObject({ nombre: 'Inventada Apellidez', ibanFinal: '1332' })
    for (const { estado, cuerpo } of [lista, una]) {
      expect(estado).toBe(200)
      expect(JSON.stringify(cuerpo)).not.toMatch(/ibanCifrado|idEnvio|v1\.|ES912100/)
    }
    const cifrado = await pedirApi('GET', '/solicitudes?where[ibanCifrado][like]=v1', {
      cookie,
    })
    expect(cifrado.estado).toBeGreaterThanOrEqual(400)

    const iban = await pedirApi('GET', `/solicitudes/${id}/iban`, { cookie })
    expect(iban).toMatchObject({ estado: 200, cuerpo: { iban: IBAN } })
    expect(iban.cabeceras.get('Cache-Control')).toBe('no-store')
    sinDatos(escrito)
  })

  test('si la clave no vale o el dato está alterado, error claro y registro limpio', async () => {
    const pedir = () => pedirApi('GET', `/solicitudes/${id}/iban`, { cookie: cookieNaira })
    const comprobar = async () => {
      const { estado, cuerpo, cabeceras } = await pedir()
      expect(estado).toBe(500)
      expect(cuerpo.errors[0].message).toMatch(/^No se ha podido leer el IBAN/)
      expect(cabeceras.get('Cache-Control')).toBe('no-store')
      expect(escrito).toContain('No se pudo descifrar un IBAN')
      sinDatos(JSON.stringify(cuerpo))
      sinDatos(escrito)
      escrito = ''
    }
    vi.stubEnv('CLAVE_IBAN', Buffer.alloc(32, 8).toString('base64'))
    await comprobar()
    vi.stubEnv('CLAVE_IBAN', '')
    await comprobar()
    vi.unstubAllEnvs()
    expect((await pedir()).estado).toBe(200)
    await payload.db.pool.query(
      "update solicitudes set iban_cifrado = overlay(iban_cifrado placing 'zz' from 45)",
    )
    await comprobar()
  })

  test('pedir el IBAN de una que no existe da 404', async () => {
    const { estado } = await pedirApi('GET', '/solicitudes/999999/iban', { cookie: cookieNaira })
    expect(estado).toBe(404)
  })

  test.each(ADMINISTRAN)(
    '%s solo cambia el estado; la fecha la pone el servidor',
    async (_, cookie) => {
      const [antes] = await filas()
      const cambiar = (datos: unknown) =>
        pedirApi('PATCH', `/solicitudes/${id}`, { cookie: cookie(), datos })

      const { estado, cuerpo } = await cambiar({
        id: 777,
        estado: 'tramitada',
        nombre: 'Otra',
        fechaNacimiento: '2000-01-01',
        iban: 'x',
        ibanFinal: '0000',
        ibanCifrado: 'x',
        idEnvio: 'x',
        usoImagenes: 'no',
        informacion: true,
        autorizaciones: { texto: 'x', fecha: '2000-01-01' },
        tramitadaEn: '2099-01-01T00:00:00.000Z',
        createdAt: '2099-01-01T00:00:00.000Z',
        updatedAt: '2099-01-01T00:00:00.000Z',
      })
      expect(estado).toBe(200)
      expect(JSON.stringify(cuerpo)).not.toMatch(/ibanCifrado|v1\./)
      const [tramitada] = await filas()
      const { tramitada_en, updated_at } = tramitada as { tramitada_en: Date; updated_at: Date }
      expect(tramitada).toEqual({ ...antes, estado: 'tramitada', tramitada_en, updated_at })
      expect(Math.abs(Date.now() - new Date(tramitada_en).getTime())).toBeLessThan(5_000)
      expect(Math.abs(Date.now() - new Date(updated_at).getTime())).toBeLessThan(5_000)

      await cambiar({ estado: 'tramitada' })
      expect((await filas())[0].tramitada_en).toEqual(tramitada_en)
      expect((await cambiar({ estado: 'otra' })).estado).toBe(400)

      await cambiar({ estado: 'nueva' })
      expect((await filas())[0]).toMatchObject({ estado: 'nueva', tramitada_en: null })
    },
  )

  test.each(ADMINISTRAN)('%s la borra para siempre', async (_, cookie) => {
    expect((await pedirApi('DELETE', `/solicitudes/${id}`, { cookie: cookie() })).estado).toBe(200)
    expect(await filas()).toEqual([])
  })
})

describe('limpiar', () => {
  test('se borra a los 30 días de tramitar y no a los 29', async () => {
    const a = await crear()
    const b = await crear()
    await payload.update({
      collection: 'solicitudes',
      where: { id: { in: [a, b] } },
      data: { estado: 'tramitada' },
    })
    await poner(a, 'tramitada_en', new Date(AHORA.getTime() - 30 * DIA))
    await poner(b, 'tramitada_en', new Date(AHORA.getTime() - 29 * DIA))
    expect(await limpiarSolicitudes(payload, AHORA)).toBe(1)
    expect((await filas()).map(({ id }) => id)).toEqual([b])
    expect(await limpiarSolicitudes(payload, new Date(AHORA.getTime() + DIA))).toBe(1)
    expect(await filas()).toEqual([])
    sinDatos(escrito)
  })

  test('la nueva se borra a los 6 meses', async () => {
    const id = await crear()
    await poner(id, 'created_at', new Date('2026-06-30T12:00:01.000Z'))
    expect(await limpiarSolicitudes(payload, AHORA)).toBe(0)
    expect(await limpiarSolicitudes(payload, new Date('2026-12-30T12:00:01.000Z'))).toBe(1)
    expect(await filas()).toEqual([])
  })

  test('una tramitada hace poco no se borra por ser antigua', async () => {
    const id = await crear()
    await poner(id, 'created_at', new Date('2026-01-01T12:00:00.000Z'))
    await payload.update({ collection: 'solicitudes', id, data: { estado: 'tramitada' } })
    await poner(id, 'tramitada_en', new Date(AHORA.getTime() - DIA))
    expect(await limpiarSolicitudes(payload, AHORA)).toBe(0)
  })

  test('los meses son de calendario, también a fin de mes', () => {
    const hace6 = (fecha: string) => mesesAntes(new Date(`${fecha}T04:00:00.000Z`), 6)
    expect(hace6('2026-12-30').toISOString()).toBe('2026-06-30T04:00:00.000Z')
    expect(hace6('2026-08-31').toISOString()).toBe('2026-02-28T04:00:00.000Z')
    expect(hace6('2026-03-15').toISOString()).toBe('2025-09-15T04:00:00.000Z')
  })

  test('si no se puede borrar, avisa con un error sin datos', async () => {
    const id = await crear()
    await poner(id, 'created_at', new Date('2026-01-01T12:00:00.000Z'))
    vi.spyOn(payload.db, 'deleteOne').mockRejectedValue(
      new Error('Failed query: delete params: Inventada Apellidez'),
    )
    const error = await limpiarSolicitudes(payload, AHORA).catch((e) => e)
    expect(error.message).toBe('No se pudieron borrar las solicitudes caducadas')
    expect(escrito).toContain(`"ids":"${id}"`)
    sinDatos(inspect(error, { depth: 9, showHidden: true }))
    sinDatos(escrito)
    expect(await filas()).toHaveLength(1)
  })
})

describe('avisos', () => {
  test('el correo solo dice que hay una solicitud, con el enlace al panel', async () => {
    const enviar = vi.spyOn(payload, 'sendEmail').mockResolvedValue(undefined)
    await crear()
    await avisarSolicitud(payload)
    expect(enviar).toHaveBeenCalledTimes(1)
    const [mensaje] = enviar.mock.calls[0]
    expect(mensaje).toMatchObject({
      to: 'naira@example.com',
      subject: 'Hay una solicitud nueva en la web',
    })
    expect(mensaje.text).toContain('http://localhost:3000/panel/collections/solicitudes')
    expect(JSON.stringify(mensaje)).not.toContain('admin@')
    sinDatos(JSON.stringify(mensaje))
  })

  test('si el correo falla, la solicitud sigue guardada y el registro no lleva datos', async () => {
    vi.spyOn(payload, 'sendEmail').mockRejectedValue(
      Object.assign(new Error(`Falla con Inventada Apellidez, 600000123, ${IBAN}`), {
        code: 'EAUTH',
      }),
    )
    await crear()
    await expect(avisarSolicitud(payload)).resolves.toBeUndefined()
    expect(await filas()).toHaveLength(1)
    expect(escrito).toContain('EAUTH')
    sinDatos(escrito)
  })

  test('sin contraseña no se envía nada y queda un aviso sin destinatario', async () => {
    await avisarSolicitud(payload)
    expect(payload.email.name).toBe('sin-correo')
    expect(escrito).toContain('Falta GMAIL_APP_PASSWORD')
    expect(escrito).not.toContain('@example.com')
  })

  test('con contraseña, el correo sale de la cuenta del Naira', async () => {
    vi.stubEnv('GMAIL_APP_PASSWORD', 'clave-inventada')
    const adaptador = (await configurarCorreo())({ payload })
    expect(adaptador).toMatchObject({
      name: 'nodemailer',
      defaultFromAddress: 'naira@example.com',
    })
  })

  test('el inicio cuenta las nuevas y las que caducan antes de un mes, solo para quien administra', async () => {
    const [vieja, reciente, tramitada] = [await crear(), await crear(), await crear()]
    await poner(vieja, 'created_at', new Date('2026-07-30T11:00:00.000Z'))
    await poner(reciente, 'created_at', new Date('2026-07-30T13:00:00.000Z'))
    await poner(tramitada, 'created_at', new Date('2026-07-01T12:00:00.000Z'))
    await payload.update({
      collection: 'solicitudes',
      id: tramitada,
      data: { estado: 'tramitada' },
    })
    expect(await resumenSolicitudes(payload, AHORA)).toEqual({ nuevas: 2, porBorrar: 1 })
    expect(await AvisoSolicitudes({ payload, user: naira })).not.toBeNull()
    expect(await AvisoSolicitudes({ payload, user: admin })).not.toBeNull()
    expect(await AvisoSolicitudes({ payload, user: ana })).toBeNull()
    expect(await AvisoSolicitudes({ payload, user: null })).toBeNull()
  })
})
