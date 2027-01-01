import {
  addDataAndFileToRequest,
  type CollectionConfig,
  docAccessOperation,
  type Field,
  Forbidden,
  type PayloadHandler,
  type TextField,
} from 'payload'

import { puedeAdministrar } from '@/acceso/cuenta'
import { soloQuienAdministra } from '@/acceso/reglas'
import { descifrar } from '@/solicitudes/cifrar'
import { ETIQUETAS } from '@/solicitudes/validar'

const nadie = () => false
// Los filtros van en la dirección de la página, que acaba en los registros de acceso.
const sinFiltro = { disableListFilter: true }
const fijo = { access: { update: nadie } }
const soloDia = { pickerAppearance: 'dayOnly', displayFormat: 'dd/MM/yyyy' } as const
const conHora = { pickerAppearance: 'dayAndTime', displayFormat: 'dd/MM/yyyy HH:mm' } as const

const texto = (name: keyof typeof ETIQUETAS, required = true): TextField => ({
  name,
  type: 'text',
  label: ETIQUETAS[name],
  required,
  ...fijo,
  admin: sinFiltro,
})

const secreto = (
  name: string,
): Pick<TextField, 'name' | 'type' | 'required' | 'hidden' | 'access'> => ({
  name,
  type: 'text',
  required: true,
  hidden: true,
  access: { read: nadie, update: nadie },
})

const bloque = (label: string, fields: Field[]): Field => ({ type: 'collapsible', label, fields })

const verIban: PayloadHandler = async ({ payload, routeParams, user }) => {
  const responder = (cuerpo: object, status = 200) =>
    Response.json(cuerpo, { status, headers: { 'Cache-Control': 'no-store' } })
  const fallo = (message: string, status: number) => responder({ errors: [{ message }] }, status)

  if (!puedeAdministrar(user)) return fallo('No tienes permiso para ver el IBAN.', 403)
  try {
    const { docs } = await payload.find({
      collection: 'solicitudes',
      where: { id: { equals: routeParams?.id } },
      select: { ibanCifrado: true },
      showHiddenFields: true,
      limit: 1,
      depth: 0,
    })
    if (!docs.length) return fallo('Esta solicitud ya no existe.', 404)
    return responder({ iban: descifrar(docs[0].ibanCifrado) })
  } catch (error) {
    payload.logger.error({ err: error, msg: 'No se pudo descifrar un IBAN' })
    return fallo('No se ha podido leer el IBAN. Avisa a quien lleve la web.', 500)
  }
}

// El de Payload no mira el permiso de lectura: responde 200 o 404 según exista la solicitud.
const permisos: PayloadHandler = async (req) => {
  if (!puedeAdministrar(req.user)) throw new Forbidden(req.t)
  await addDataAndFileToRequest(req)
  const { id } = req.routeParams ?? {}
  return Response.json(
    await docAccessOperation({
      id: id ? Number(id) : undefined,
      collection: req.payload.collections.solicitudes,
      data: req.data,
      req,
    }),
  )
}

export const Solicitudes: CollectionConfig = {
  slug: 'solicitudes',
  labels: { singular: 'Solicitud', plural: 'Solicitudes' },
  typescript: { interface: 'Solicitud' },
  admin: {
    group: 'Socias',
    useAsTitle: 'nombre',
    hidden: ({ user }) => !puedeAdministrar(user),
    defaultColumns: ['nombre', 'createdAt', 'estado', 'ibanFinal', 'usoImagenes'],
    description:
      'Altas enviadas desde la web. Se borran solas 30 días después de marcarlas como tramitadas, o a los 6 meses si nadie las tramita. Antes, pasa los datos a donde el club lleve a sus socias.',
  },
  access: {
    create: nadie,
    read: soloQuienAdministra,
    update: soloQuienAdministra,
    delete: soloQuienAdministra,
  },
  disableDuplicate: true,
  // Los bloqueos los puede leer cualquiera que entre en el panel.
  lockDocuments: false,
  defaultSort: '-createdAt',
  endpoints: [
    { path: '/:id/iban', method: 'get', handler: verIban },
    { path: '/access/:id?', method: 'post', handler: permisos },
  ],
  fields: [
    {
      name: 'sinImagenes',
      type: 'ui',
      admin: {
        condition: ({ usoImagenes }) => usoImagenes === 'no',
        disableListColumn: true,
        components: { Field: '/solicitudes/Avisos#NoAutorizaImagenes' },
      },
    },
    {
      name: 'estado',
      type: 'select',
      label: 'Estado',
      required: true,
      defaultValue: 'nueva',
      options: [
        { label: 'Nueva', value: 'nueva' },
        { label: 'Tramitada', value: 'tramitada' },
      ],
      admin: {
        isClearable: false,
        description:
          'Al guardarla como tramitada, se borra sola 30 días después. Si devuelves a «Nueva» una de hace más de 6 meses, se borra esa misma noche.',
      },
    },
    {
      name: 'tramitadaEn',
      type: 'date',
      label: 'Tramitada el',
      index: true,
      ...fijo,
      admin: { date: conHora, condition: ({ estado }) => estado === 'tramitada' },
      hooks: {
        beforeChange: [
          ({ previousValue, siblingData }) =>
            siblingData.estado === 'tramitada' ? (previousValue ?? new Date().toISOString()) : null,
        ],
      },
    },
    {
      name: 'createdAt',
      type: 'date',
      label: 'Recibida el',
      index: true,
      ...fijo,
      admin: { date: conHora },
    },
    bloque('Socia', [
      texto('nombre'),
      {
        name: 'fechaNacimiento',
        type: 'date',
        label: ETIQUETAS.fechaNacimiento,
        required: true,
        ...fijo,
        admin: { date: soloDia, ...sinFiltro },
      },
      texto('correo', false),
      texto('direccion'),
      texto('codigoPostal'),
      texto('localidad'),
    ]),
    bloque('Padre, madre o tutor', [
      texto('tutorNombre'),
      texto('tutorCorreo'),
      texto('tutorTelefono'),
    ]),
    bloque('Cuota', [
      {
        name: 'ibanFinal',
        type: 'text',
        label: 'Últimas cifras del IBAN',
        required: true,
        ...fijo,
        admin: sinFiltro,
      },
      {
        name: 'verIban',
        type: 'ui',
        admin: {
          disableListColumn: true,
          components: { Field: '/solicitudes/VerIban#VerIban' },
        },
      },
    ]),
    bloque('Autorizaciones', [
      {
        name: 'usoImagenes',
        type: 'select',
        label: 'Uso de imágenes',
        required: true,
        options: [
          { label: 'Sí', value: 'si' },
          { label: 'No autoriza imágenes', value: 'no' },
        ],
        ...fijo,
        admin: { components: { Cell: '/solicitudes/Avisos#CeldaImagenes' }, ...sinFiltro },
      },
      {
        name: 'informacion',
        type: 'checkbox',
        label: 'Quiere recibir información',
        ...fijo,
        admin: sinFiltro,
      },
      {
        name: 'autorizaciones',
        type: 'group',
        label: 'Lo que aceptó la familia',
        ...fijo,
        fields: [
          {
            name: 'texto',
            type: 'textarea',
            label: 'Texto exacto',
            required: true,
            ...fijo,
            admin: sinFiltro,
          },
          {
            name: 'fecha',
            type: 'date',
            label: 'Fecha',
            required: true,
            ...fijo,
            admin: { date: conHora, ...sinFiltro },
          },
        ],
      },
    ]),
    secreto('ibanCifrado'),
    { ...secreto('idEnvio'), unique: true, maxLength: 100 } as TextField,
  ],
}
