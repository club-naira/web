import type { UploadField } from 'payload'

import { sinBorrados } from './sinBorrados'

const comun = {
  type: 'upload',
  relationTo: 'fotos',
  hooks: { beforeValidate: [sinBorrados] },
} satisfies Partial<UploadField>

export const campoFotos = ({ max }: { max: number }): UploadField => ({
  ...comun,
  name: 'fotos',
  hasMany: true,
  maxRows: max,
  label: 'Fotos',
  admin: {
    allowCreate: false,
    components: { Field: '/fotos/CampoFotos#CampoFotos' },
    description: `La primera es la portada. Como mucho ${max}.`,
  },
})

export const campoFoto: UploadField = {
  ...comun,
  name: 'foto',
  label: 'Foto',
  admin: { allowCreate: false, components: { beforeInput: ['/fotos/SubirFotos#SubirFotos'] } },
}
