import type { CollectionConfig } from 'payload'

const nadie = () => false

// Lo que ya se ha traído de la web antigua: si el club lo borra o lo cambia, no vuelve.
export const Traspaso: CollectionConfig = {
  slug: 'traspaso',
  labels: { singular: 'Traspaso', plural: 'Traspaso' },
  admin: { hidden: true },
  access: { create: nadie, read: nadie, update: nadie, delete: nadie },
  disableDuplicate: true,
  lockDocuments: false,
  fields: [
    { name: 'clave', type: 'text', required: true, unique: true },
    { name: 'destino', type: 'text', required: true },
  ],
}
