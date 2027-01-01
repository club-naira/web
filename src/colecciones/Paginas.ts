import type { CollectionConfig, Payload } from 'payload'

import { conSesion, publicadoOConSesion } from '@/acceso/reglas'
import { campoFotos } from '@/campos/fotos'
import { sinBorrados } from '@/campos/sinBorrados'
import { campoTexto } from '@/campos/texto'
import { anotarBorrador, revalidarWeb } from '@/web/revalidar'
import { vistaPrevia } from '@/web/vistaPrevia'

export const PAGINAS = [
  { slug: 'quienes-somos', titulo: 'Quiénes somos' },
  { slug: 'proyecto-educativo', titulo: 'Proyecto educativo' },
  { slug: 'familias', titulo: 'Familias' },
  { slug: 'formacion-cristiana', titulo: 'Formación cristiana' },
  { slug: 'hazte-socia', titulo: 'Hazte socia' },
  { slug: 'proteccion-de-menores', titulo: 'Protección de menores' },
  { slug: 'aviso-legal', titulo: 'Aviso legal' },
  { slug: 'privacidad', titulo: 'Privacidad' },
  { slug: 'cookies', titulo: 'Cookies' },
] as const

export const Paginas: CollectionConfig = {
  slug: 'paginas',
  labels: { singular: 'Página', plural: 'Páginas' },
  typescript: { interface: 'Pagina' },
  admin: {
    group: 'Páginas y datos',
    preview: vistaPrevia('paginas'),
    useAsTitle: 'titulo',
    defaultColumns: ['titulo', '_status', 'updatedAt'],
    description: 'Las páginas fijas de la web. Se cambian, pero no se crean ni se borran.',
  },
  access: {
    create: () => false,
    read: publicadoOConSesion,
    readVersions: conSesion,
    update: conSesion,
    delete: () => false,
  },
  versions: { maxPerDoc: 20, drafts: { autosave: true } },
  // No puede ser `id` ni `createdAt`: Payload ordena igual las versiones y tomaría la más antigua por la última.
  defaultSort: 'titulo',
  hooks: { beforeOperation: [anotarBorrador], afterChange: [revalidarWeb] },
  fields: [
    { name: 'titulo', type: 'text', label: 'Título', required: true },
    {
      name: 'slug',
      type: 'text',
      label: 'Dirección en la web',
      unique: true,
      access: { update: () => false },
      admin: { readOnly: true, position: 'sidebar' },
    },
    campoTexto(),
    campoFotos({ max: 40 }),
    {
      name: 'documentos',
      type: 'upload',
      relationTo: 'documentos',
      hasMany: true,
      label: 'Documentos PDF',
      hooks: { beforeValidate: [sinBorrados] },
      admin: { components: { Field: '/campos/CampoArchivos#CampoArchivos' } },
    },
  ],
}

export async function asegurarPaginas(payload: Payload): Promise<void> {
  const existentes = async () => {
    const { docs } = await payload.find({
      collection: 'paginas',
      select: { slug: true },
      pagination: false,
      depth: 0,
    })
    return new Set(docs.map((doc) => doc.slug))
  }
  const hay = await existentes()
  for (const { slug, titulo } of PAGINAS) {
    if (hay.has(slug)) continue
    try {
      await payload.create({
        collection: 'paginas',
        data: { slug, titulo },
        draft: true,
        context: { sinRevalidar: true },
      })
    } catch (error) {
      // Otro servidor que arranca a la vez puede haberla creado.
      if (!(await existentes()).has(slug)) throw error
    }
  }
}
