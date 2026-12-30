import path from 'path'
import type { CollectionConfig } from 'payload'
import { fileURLToPath } from 'url'

import { archivoPorEnlaceOConSesion, conSesion } from '@/acceso/reglas'
import { revalidarWeb } from '@/web/revalidar'

const dirname = path.dirname(fileURLToPath(import.meta.url))

export const Fotos: CollectionConfig = {
  slug: 'fotos',
  labels: { singular: 'Foto', plural: 'Fotos' },
  typescript: { interface: 'Foto' },
  admin: { group: 'Fotos y documentos' },
  access: {
    create: conSesion,
    read: archivoPorEnlaceOConSesion,
    update: conSesion,
    delete: conSesion,
  },
  hooks: { afterChange: [revalidarWeb], afterDelete: [revalidarWeb] },
  upload: { staticDir: path.resolve(dirname, '../../media') },
  fields: [],
}
