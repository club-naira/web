import type { GlobalConfig, TextField } from 'payload'

import { conSesion } from '@/acceso/reglas'
import {
  campoEdicion,
  comprobarEdicionDeGlobal,
  marcarRestaurado,
  turnoDeGlobal,
} from '@/campos/edicion'
import { revalidarWeb } from '@/web/revalidar'

const enlace = (name: string, label: string): TextField => ({
  name,
  type: 'text',
  label,
  admin: { description: 'La dirección completa, que empiece por https://' },
  validate: (valor: unknown) =>
    !valor ||
    (URL.canParse(String(valor)) && new URL(String(valor)).protocol === 'https:') ||
    'Pega la dirección completa, que empiece por https://',
})

export const DatosClub: GlobalConfig = {
  slug: 'datos-club',
  label: 'Datos del club',
  typescript: { interface: 'DatosClub' },
  admin: { group: 'Páginas y datos', description: 'Salen en la página de contacto.' },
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
    { name: 'telefono', type: 'text', label: 'Teléfono', required: true },
    { name: 'direccion', type: 'textarea', label: 'Dirección', required: true },
    { name: 'correo', type: 'email', label: 'Correo', required: true },
    enlace('mapa', 'Enlace al mapa'),
    enlace('instagram', 'Instagram'),
    enlace('facebook', 'Facebook'),
    enlace('youtube', 'YouTube'),
  ],
}
