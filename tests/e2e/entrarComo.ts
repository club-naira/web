import type { BrowserContext } from '@playwright/test'
import type { Payload } from 'payload'

import { resolverEntrada } from '../../src/acceso/entrar'
import { crearCookieSesion } from '../../src/acceso/sesion'

export async function crearAna(payload: Payload) {
  await payload.delete({ collection: 'personas', where: { email: { equals: 'ana@example.com' } } })
  await payload.create({
    collection: 'personas',
    data: { nombre: 'Ana', email: 'ana@example.com' },
  })
}

export async function entrarComo(payload: Payload, context: BrowserContext, correo: string) {
  const persona = await resolverEntrada(payload, { correo, verificado: true })
  const [nombre, valor] = (await crearCookieSesion(payload, persona!)).split(';')[0].split('=')
  await context.addCookies([
    { name: nombre, value: valor, url: process.env.URL_WEB!, httpOnly: true, sameSite: 'Lax' },
  ])
}
