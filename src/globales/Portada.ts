import type { GlobalConfig } from 'payload'

import { conSesion } from '@/acceso/reglas'
import { campoFoto } from '@/campos/fotos'
import { revalidarWeb } from '@/web/revalidar'

export const Portada: GlobalConfig = {
  slug: 'portada',
  label: 'Portada',
  typescript: { interface: 'Portada' },
  admin: { group: 'La web', description: 'Lo primero que se ve al entrar en la web.' },
  access: { read: () => true, update: conSesion },
  hooks: { afterChange: [revalidarWeb] },
  fields: [
    { name: 'frase', type: 'text', label: 'Frase', required: true },
    campoFoto,
    {
      name: 'actividadDestacada',
      type: 'relationship',
      relationTo: 'actividades',
      label: 'Actividad destacada',
    },
  ],
}
