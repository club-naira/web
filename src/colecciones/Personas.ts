import { APIError, type CollectionConfig } from 'payload'

import { claveCorreo, esCuentaNaira } from '@/acceso/cuenta'
import { soloNaira } from '@/acceso/reglas'
import { estrategiaNaira } from '@/acceso/sesion'

export const Personas: CollectionConfig = {
  slug: 'personas',
  labels: { singular: 'Persona', plural: 'Personas' },
  admin: {
    group: 'Cuentas',
    useAsTitle: 'nombre',
    hidden: ({ user }) => !esCuentaNaira(user),
  },
  auth: {
    disableLocalStrategy: true,
    strategies: [estrategiaNaira],
    tokenExpiration: 604800,
    removeTokenFromResponses: true,
    cookies: { sameSite: 'Lax', secure: process.env.URL_WEB?.startsWith('https:') },
  },
  access: {
    create: soloNaira,
    read: ({ req: { user } }) =>
      esCuentaNaira(user) || (user ? { id: { equals: user.id } } : false),
    update: soloNaira,
    delete: soloNaira,
  },
  hooks: {
    beforeValidate: [
      ({ data }) => ({
        ...data,
        claveCorreo: typeof data?.email === 'string' ? claveCorreo(data.email) : undefined,
      }),
    ],
    beforeChange: [
      ({ data, originalDoc }) => {
        if (esCuentaNaira(originalDoc) && data.email !== originalDoc.email) {
          throw new APIError(
            'El correo de la cuenta del Naira no se puede cambiar',
            403,
            null,
            true,
          )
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
        if (esCuentaNaira(persona)) {
          throw new APIError('La cuenta del Naira no se puede borrar', 403, null, true)
        }
      },
    ],
  },
  fields: [
    { name: 'nombre', type: 'text', required: true },
    { name: 'email', type: 'email', label: 'Correo de Google', required: true },
    { name: 'claveCorreo', type: 'text', hidden: true, unique: true },
  ],
}
