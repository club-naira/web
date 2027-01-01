import type { CollectionConfig } from 'payload'

import { conSesion, publicadoYFueraDeLaPapelera } from '@/acceso/reglas'
import { camposDireccion, noEnBlanco, ponerDireccion } from '@/campos/direccion'
import { campoEdicion, comprobarEdicion } from '@/campos/edicion'
import { campoFotos } from '@/campos/fotos'
import { campoTexto } from '@/campos/texto'
import { diaEnCanarias } from '@/web/fechas'
import { anotarBorrador, revalidarWeb } from '@/web/revalidar'
import { vistaPrevia } from '@/web/vistaPrevia'

const esVideoDeYouTube = (valor: string): boolean => {
  if (!URL.canParse(valor)) return false
  const { protocol, hostname, pathname, searchParams } = new URL(valor)
  if (protocol !== 'https:') return false
  if (hostname === 'youtu.be') return pathname.length > 1
  if (!['youtube.com', 'www.youtube.com', 'm.youtube.com'].includes(hostname)) return false
  return (pathname === '/watch' && Boolean(searchParams.get('v'))) || /^\/shorts\/./.test(pathname)
}

const hoyEnCanarias = () => `${diaEnCanarias(new Date())}T12:00:00.000Z`

export const Noticias: CollectionConfig = {
  slug: 'noticias',
  labels: { singular: 'Noticia', plural: 'Noticias' },
  typescript: { interface: 'Noticia' },
  admin: {
    group: 'La web',
    preview: vistaPrevia('noticias'),
    useAsTitle: 'titulo',
    defaultColumns: ['titulo', 'fecha', '_status'],
    description: 'Lo que escribes se guarda solo. No se ve en la web hasta que pulses «Publicar».',
  },
  access: {
    create: conSesion,
    read: publicadoYFueraDeLaPapelera,
    readVersions: conSesion,
    update: conSesion,
    delete: conSesion,
  },
  lockDocuments: false,
  versions: { maxPerDoc: 20, drafts: { autosave: true } },
  trash: true,
  defaultSort: '-fecha',
  hooks: {
    beforeOperation: [anotarBorrador],
    beforeChange: [ponerDireccion('titulo'), comprobarEdicion],
    afterChange: [revalidarWeb],
    afterDelete: [revalidarWeb],
  },
  fields: [
    campoEdicion,
    {
      name: 'titulo',
      type: 'text',
      label: 'Título',
      required: true,
      validate: noEnBlanco('Escribe un título'),
    },
    ...camposDireccion,
    {
      name: 'fecha',
      type: 'date',
      label: 'Fecha',
      required: true,
      defaultValue: hoyEnCanarias,
      admin: { date: { pickerAppearance: 'dayOnly', displayFormat: 'dd/MM/yyyy' } },
    },
    campoTexto({ required: true }),
    campoFotos({ max: 40 }),
    {
      name: 'video',
      type: 'text',
      label: 'Vídeo de YouTube',
      admin: { description: 'Pega el enlace del vídeo.' },
      validate: (valor: unknown) =>
        !valor || esVideoDeYouTube(String(valor)) || 'Pega el enlace de un vídeo de YouTube',
    },
  ],
}
