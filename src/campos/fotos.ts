import type { UploadField } from 'payload'

export const campoFotos = ({ max }: { max: number }): UploadField => ({
  name: 'fotos',
  type: 'upload',
  relationTo: 'fotos',
  hasMany: true,
  maxRows: max,
  label: 'Fotos',
  admin: { description: `La primera es la portada. Como mucho ${max}.` },
})
