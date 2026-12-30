import type { UploadField } from 'payload'

import { sinBorrados } from './sinBorrados'

const comun = {
  type: 'upload',
  relationTo: 'fotos',
  hooks: { beforeValidate: [sinBorrados] },
} satisfies Partial<UploadField>

const conSubida = {
  allowCreate: false,
  components: { beforeInput: ['/fotos/SubirFotos#SubirFotos'] },
}

export const campoFotos = ({ max }: { max: number }): UploadField => ({
  ...comun,
  name: 'fotos',
  hasMany: true,
  maxRows: max,
  label: 'Fotos',
  admin: { ...conSubida, description: `La primera es la portada. Como mucho ${max}.` },
})

export const campoFoto: UploadField = { ...comun, name: 'foto', label: 'Foto', admin: conSubida }
