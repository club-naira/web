import type { CollectionConfig } from 'payload'

import { archivoPorEnlaceOConSesion, conSesion } from '@/acceso/reglas'
import {
  borrarDelAlmacen,
  carpetaDeArchivos,
  enviarPequenaAntes,
  limpiarEnviados,
  recibirFoto,
} from '@/fotos/archivos'
import { revalidarAlEditar, revalidarWeb } from '@/web/revalidar'

export const Fotos: CollectionConfig = {
  slug: 'fotos',
  labels: { singular: 'Foto', plural: 'Fotos' },
  typescript: { interface: 'Foto' },
  admin: {
    group: 'Fotos y documentos',
    defaultColumns: ['filename', 'alt', 'createdAt'],
    description:
      'Borrar una foto es definitivo: desaparece de la web y de todas las fichas donde esté puesta.',
    components: { beforeListTable: ['/fotos/SubirFotos#SubirFotosEnLista'] },
  },
  access: {
    create: conSesion,
    read: archivoPorEnlaceOConSesion,
    update: conSesion,
    delete: conSesion,
  },
  disableDuplicate: true,
  // Una foto abierta por otra persona se tiene que poder borrar.
  lockDocuments: false,
  // Al borrar, Payload saca de aquí los ficheros, aunque se pidan solo otros campos.
  forceSelect: { filename: true, sizes: { pequena: { filename: true } } },
  hooks: {
    beforeOperation: [recibirFoto],
    beforeDelete: [borrarDelAlmacen],
    afterChange: [enviarPequenaAntes, revalidarAlEditar],
    afterError: [limpiarEnviados],
    afterDelete: [revalidarWeb],
  },
  upload: {
    staticDir: carpetaDeArchivos('media'),
    mimeTypes: ['image/jpeg', 'image/png', 'image/webp'],
    resizeOptions: { width: 2000, height: 2000, fit: 'inside', withoutEnlargement: true },
    formatOptions: { format: 'webp', options: { quality: 78 } },
    imageSizes: [
      {
        name: 'pequena',
        width: 800,
        height: 800,
        fit: 'inside',
        formatOptions: { format: 'webp', options: { quality: 75 } },
      },
    ],
    adminThumbnail: 'pequena',
    bulkUpload: false,
    crop: false,
    focalPoint: false,
    hideRemoveFile: true,
    pasteURL: false,
  },
  fields: [
    {
      name: 'alt',
      type: 'text',
      label: 'Texto alternativo',
      admin: {
        description:
          'Opcional. Describe la foto para quien no puede verla, sin nombres: «Un grupo de niñas pinta un mural». Si lo dejas vacío, se usa «Foto de» y el título.',
      },
    },
  ],
}
