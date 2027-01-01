import type { GlobalConfig } from 'payload'

import { conSesion } from '@/acceso/reglas'
import {
  campoEdicion,
  comprobarEdicionDeGlobal,
  marcarRestaurado,
  turnoDeGlobal,
} from '@/campos/edicion'
import { campoFoto } from '@/campos/fotos'
import { revalidarWeb } from '@/web/revalidar'

export const Portada: GlobalConfig = {
  slug: 'portada',
  label: 'Portada',
  typescript: { interface: 'Portada' },
  admin: { group: 'La web', description: 'Lo primero que se ve al entrar en la web.' },
  access: { read: () => true, readVersions: conSesion, update: conSesion },
  lockDocuments: false,
  versions: { max: 20 },
  hooks: {
    beforeOperation: [turnoDeGlobal],
    beforeChange: [comprobarEdicionDeGlobal],
    afterChange: [marcarRestaurado, revalidarWeb],
  },
  fields: [
    campoEdicion,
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
