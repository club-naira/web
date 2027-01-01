import { APIError, type CollectionConfig } from 'payload'

import { claveCorreo, cuentaFija, puedeAdministrar } from '@/acceso/cuenta'
import { soloQuienAdministra } from '@/acceso/reglas'
import { estrategiaNaira, renovarSesion } from '@/acceso/sesion'

export const Personas: CollectionConfig = {
  slug: 'personas',
  labels: { singular: 'Persona', plural: 'Personas' },
  admin: {
    group: 'Cuentas',
    useAsTitle: 'nombre',
    hidden: ({ user }) => !puedeAdministrar(user),
  },
  auth: {
    disableLocalStrategy: true,
    strategies: [estrategiaNaira],
    tokenExpiration: 604800,
    removeTokenFromResponses: true,
    cookies: { sameSite: 'Lax', secure: process.env.URL_WEB?.startsWith('https:') },
  },
  access: {
    create: soloQuienAdministra,
    read: ({ req: { user } }) =>
      puedeAdministrar(user) || (user ? { id: { equals: user.id } } : false),
    update: soloQuienAdministra,
    delete: soloQuienAdministra,
  },
  hooks: {
    refresh: [renovarSesion],
    beforeValidate: [
      ({ data }) => ({
        ...data,
        claveCorreo: typeof data?.email === 'string' ? claveCorreo(data.email) : undefined,
      }),
    ],
    beforeChange: [
      ({ data, originalDoc }) => {
        const fija = cuentaFija(originalDoc)
        if (fija && data.email !== originalDoc.email) {
          throw new APIError(`No se puede cambiar el correo de ${fija.cual}`, 403, null, true)
        }
        return data
      },
    ],
    beforeDelete: [
      async ({ id, req }) => {
        const persona = await req.payload.findByID({
          collection: 'personas',
          id,
          depth: 0,
          disableErrors: true,
          overrideAccess: true,
          req,
        })
        const fija = cuentaFija(persona)
        if (fija) throw new APIError(`No se puede borrar ${fija.cual}`, 403, null, true)
      },
    ],
  },
  fields: [
    { name: 'nombre', type: 'text', required: true },
    { name: 'email', type: 'email', label: 'Correo de Google', required: true },
    { name: 'claveCorreo', type: 'text', hidden: true, unique: true },
  ],
}
