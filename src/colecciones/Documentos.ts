import type { CollectionConfig } from 'payload'

import { archivoPorEnlaceOConSesion, conSesion } from '@/acceso/reglas'
import { noEnBlanco } from '@/campos/direccion'
import {
  borrarDelAlmacen,
  carpetaDeArchivos,
  enviarPequenaAntes,
  limpiarEnviados,
  recibirPdf,
} from '@/fotos/archivos'
import { revalidarWeb } from '@/web/revalidar'

export const Documentos: CollectionConfig = {
  slug: 'documentos',
  labels: { singular: 'Documento', plural: 'Documentos' },
  typescript: { interface: 'Documento' },
  admin: {
    group: 'Fotos y documentos',
    useAsTitle: 'titulo',
    defaultColumns: ['titulo', 'filename', 'createdAt'],
    description: 'Solo PDF, hasta 4 MB. Borrar un documento es definitivo.',
  },
  access: {
    create: conSesion,
    read: archivoPorEnlaceOConSesion,
    update: conSesion,
    delete: conSesion,
  },
  disableDuplicate: true,
  lockDocuments: false,
  forceSelect: { filename: true },
  hooks: {
    beforeOperation: [recibirPdf],
    beforeDelete: [borrarDelAlmacen],
    afterChange: [enviarPequenaAntes, revalidarWeb],
    afterError: [limpiarEnviados],
    afterDelete: [revalidarWeb],
  },
  upload: {
    staticDir: carpetaDeArchivos('documentos'),
    mimeTypes: ['application/pdf'],
    crop: false,
    focalPoint: false,
    pasteURL: false,
  },
  fields: [
    {
      name: 'titulo',
      type: 'text',
      label: 'Título',
      required: true,
      validate: noEnBlanco('Escribe un título'),
      admin: { description: 'Lo que se lee en la web para abrirlo.' },
    },
  ],
}
