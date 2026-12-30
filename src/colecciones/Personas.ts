import type { CollectionConfig } from 'payload'

export const Personas: CollectionConfig = {
  slug: 'personas',
  labels: { singular: 'Persona', plural: 'Personas' },
  admin: { useAsTitle: 'nombre' },
  auth: { disableLocalStrategy: true, strategies: [] },
  fields: [
    { name: 'nombre', type: 'text' },
    { name: 'email', type: 'email' },
  ],
}
