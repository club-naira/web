import type { GlobalConfig, TextFieldSingleValidation } from 'payload'

import { conSesion } from '@/acceso/reglas'
import {
  campoEdicion,
  comprobarEdicionDeGlobal,
  marcarRestaurado,
  turnoDeGlobal,
} from '@/campos/edicion'
import { OPCIONES_DE_GRUPO } from '@/campos/grupos'
import { revalidarWeb } from '@/web/revalidar'

const minutos = (hora: unknown): number | null => {
  const partes = /^([01]?\d|2[0-3]):([0-5]\d)$/.exec(String(hora ?? ''))
  return partes ? Number(partes[1]) * 60 + Number(partes[2]) : null
}

const hora: TextFieldSingleValidation = (valor) =>
  minutos(valor) !== null || 'Escribe la hora así: 17:30'

const horaDeFin: TextFieldSingleValidation = (valor, { siblingData }) => {
  const fin = minutos(valor)
  if (fin === null) return 'Escribe la hora así: 17:30'
  const inicio = minutos((siblingData as { inicio?: string }).inicio)
  return inicio === null || fin > inicio || 'La hora de fin tiene que ser posterior'
}

export const Horarios: GlobalConfig = {
  slug: 'horarios',
  label: 'Horarios',
  typescript: { interface: 'Horario' },
  admin: {
    group: 'La web',
    description: 'Una fila por grupo. Si un grupo no tiene horario, la web dirá «Pregúntanos».',
  },
  access: { read: () => true, readVersions: conSesion, update: conSesion },
  lockDocuments: false,
  versions: { max: 20 },
  hooks: {
    beforeOperation: [turnoDeGlobal],
    beforeChange: [comprobarEdicionDeGlobal],
    afterChange: [marcarRestaurado, revalidarWeb],
  },
  fields: [
    campoEdicion,
    {
      name: 'filas',
      type: 'array',
      label: 'Horarios',
      labels: { singular: 'horario', plural: 'horarios' },
      fields: [
        {
          name: 'grupo',
          type: 'select',
          label: 'Grupo',
          required: true,
          options: OPCIONES_DE_GRUPO,
        },
        {
          name: 'dias',
          type: 'text',
          label: 'Día o días',
          required: true,
          admin: { description: 'Por ejemplo: «lunes y miércoles».' },
        },
        {
          type: 'row',
          fields: [
            { name: 'inicio', type: 'text', label: 'Empieza', required: true, validate: hora },
            { name: 'fin', type: 'text', label: 'Termina', required: true, validate: horaDeFin },
          ],
        },
        { name: 'nota', type: 'text', label: 'Nota' },
      ],
    },
  ],
}
