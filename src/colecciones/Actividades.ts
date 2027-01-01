import type { Access, CollectionConfig, Where } from 'payload'

import { conSesion } from '@/acceso/reglas'
import { camposDireccion, noEnBlanco, ponerDireccion } from '@/campos/direccion'
import { campoEdicion, comprobarEdicion } from '@/campos/edicion'
import { campoFotos } from '@/campos/fotos'
import { comoBorrar, sinBorrados } from '@/campos/sinBorrados'
import { campoTexto } from '@/campos/texto'
import { OPCIONES_DE_GRUPO } from '@/campos/grupos'
import { anotarBorrador, revalidarWeb } from '@/web/revalidar'
import { vistaPrevia } from '@/web/vistaPrevia'

const publicadaYQueSeOfrece: Access = ({ req }): true | Where =>
  req.user
    ? true
    : {
        and: [
          { _status: { equals: 'published' } },
          { deletedAt: { exists: false } },
          { seOfrece: { equals: true } },
        ],
      }

export const Actividades: CollectionConfig = {
  slug: 'actividades',
  labels: { singular: 'Actividad', plural: 'Actividades' },
  typescript: { interface: 'Actividad' },
  admin: {
    group: 'La web',
    preview: vistaPrevia('actividades'),
    useAsTitle: 'nombre',
    defaultColumns: ['nombre', 'cuando', 'seOfrece', '_status'],
    description: 'Campamentos, talleres, voluntariado, hora de estudio. Arrastra para ordenarlas.',
  },
  access: {
    create: conSesion,
    read: publicadaYQueSeOfrece,
    readVersions: conSesion,
    update: conSesion,
    delete: conSesion,
  },
  lockDocuments: false,
  versions: { maxPerDoc: 20, drafts: { autosave: true } },
  trash: true,
  orderable: true,
  hooks: {
    beforeOperation: [anotarBorrador],
    beforeChange: [ponerDireccion('nombre'), comprobarEdicion],
    afterChange: [revalidarWeb],
    afterDelete: [revalidarWeb],
  },
  fields: [
    campoEdicion,
    {
      name: 'nombre',
      type: 'text',
      label: 'Nombre',
      required: true,
      validate: noEnBlanco('Escribe un nombre'),
    },
    ...camposDireccion,
    {
      name: 'grupos',
      type: 'select',
      label: 'Para quién es',
      hasMany: true,
      required: true,
      options: OPCIONES_DE_GRUPO,
    },
    {
      name: 'cuando',
      type: 'text',
      label: 'Cuándo',
      required: true,
      admin: { description: 'Por ejemplo: «sábados de 12:00 a 14:00» o «del 1 al 10 de julio».' },
    },
    { name: 'resumen', type: 'textarea', label: 'Resumen', required: true },
    campoTexto(),
    campoFotos({ max: 40 }),
    {
      name: 'documento',
      type: 'upload',
      relationTo: 'documentos',
      label: 'Documento PDF',
      hooks: { beforeValidate: [sinBorrados] },
      admin: {
        components: { Field: '/campos/CampoArchivos#CampoArchivos' },
        description: comoBorrar('lo'),
      },
    },
    {
      name: 'seOfrece',
      type: 'checkbox',
      label: 'Se ofrece ahora',
      defaultValue: true,
      admin: {
        position: 'sidebar',
        description: 'Si lo apagas deja de verse en la web, sin borrarse.',
      },
    },
  ],
}
