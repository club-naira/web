import { diaEnCanarias } from '@/web/fechas'

import { ibanValido, normalizarIban } from './iban'

export const ETIQUETAS = {
  nombre: 'Nombre y apellidos',
  fechaNacimiento: 'Fecha de nacimiento',
  correo: 'Correo',
  direccion: 'Dirección',
  codigoPostal: 'Código postal',
  localidad: 'Localidad',
  tutorNombre: 'Nombre y apellidos',
  tutorCorreo: 'Correo',
  tutorTelefono: 'Teléfono',
  iban: 'IBAN',
} as const

export const AUTORIZACIONES = {
  privacidad: 'He leído y estoy de acuerdo con la Política de Privacidad',
  actividades:
    'Autorizo a mi hija a participar en todas las actividades de la asociación y a los desplazamientos en cualquier medio de transporte, que de ellas se deriven y que serán debidamente informados',
  usoImagenes:
    '¿Autoriza a la Asociación Club Naira a que utilice en folletos informativos, boletines, redes sociales, blogs o en la página web de la asociación, las imágenes de su hija que se tomen durante las actividades que se realicen?',
  informacion: 'Deseo recibir información de las actividades',
} as const

export type CampoSolicitud = keyof typeof ETIQUETAS | keyof typeof AUTORIZACIONES

export type DatosSolicitud = {
  nombre: string
  fechaNacimiento: string
  correo?: string
  direccion: string
  codigoPostal: string
  localidad: string
  tutorNombre: string
  tutorCorreo: string
  tutorTelefono: string
  iban: string
  usoImagenes: 'si' | 'no'
  informacion: boolean
  autorizaciones: { texto: string; fecha: string }
}

const CORREO = /^[^\s@,;:<>()"]+@[^\s@,;:<>()".]+(\.[^\s@,;:<>()".]+)+$/

function telefonoValido(valor: string): boolean {
  const cifras = valor.replace(/[\s().\-/]/g, '').replace(/^00/, '+')
  return /^(\+34)?[6-9]\d{8}$/.test(cifras) || /^\+(?!34)[1-9]\d{6,14}$/.test(cifras)
}

function fechaValida(dia: string, hoy: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(dia) || dia < '1900' || dia > hoy) return false
  const fecha = new Date(`${dia}T12:00:00.000Z`)
  return !Number.isNaN(fecha.getTime()) && fecha.toISOString().startsWith(dia)
}

export function validarSolicitud(
  form: FormData,
  ahora: Date,
): { ok: true; datos: DatosSolicitud } | { ok: false; errores: Record<string, string> } {
  const errores: Partial<Record<CampoSolicitud, string>> = {}

  const leer = (campo: CampoSolicitud) => {
    const valor = form.get(campo)
    return typeof valor === 'string' ? valor.replace(/[\s\p{Cc}]+/gu, ' ').trim() : ''
  }
  const pedir = (
    campo: CampoSolicitud,
    falta: string,
    maximo: number,
    valido: (valor: string) => boolean = () => true,
    malo = falta,
  ) => {
    const valor = leer(campo)
    if (!valor) errores[campo] = falta
    else if (valor.length > maximo) errores[campo] = `Es demasiado largo: caben ${maximo} letras`
    else if (!valido(valor)) errores[campo] = malo
    return valor
  }
  const esCorreo = (valor: string) => CORREO.test(valor)
  const correoMalo = 'Revisa el correo: tiene que ser como nombre@ejemplo.com'

  const nombre = pedir('nombre', 'Escribe el nombre y los apellidos', 150)
  const fechaNacimiento = pedir(
    'fechaNacimiento',
    'Escribe la fecha de nacimiento',
    20,
    (valor) => fechaValida(valor, diaEnCanarias(ahora)),
    'Revisa la fecha de nacimiento: no existe o todavía no ha llegado',
  )
  const correo = leer('correo') ? pedir('correo', '', 254, esCorreo, correoMalo) : undefined
  const direccion = pedir('direccion', 'Escribe la dirección', 250)
  const codigoPostal = pedir(
    'codigoPostal',
    'Escribe el código postal',
    20,
    (valor) => /^(0[1-9]|[1-4]\d|5[0-2])\d{3}$/.test(valor),
    'Revisa el código postal: son 5 cifras',
  )
  const localidad = pedir('localidad', 'Escribe la localidad', 100)
  const tutorNombre = pedir('tutorNombre', 'Escribe el nombre y los apellidos', 150)
  const tutorCorreo = pedir('tutorCorreo', 'Escribe el correo', 254, esCorreo, correoMalo)
  const tutorTelefono = pedir(
    'tutorTelefono',
    'Escribe el teléfono',
    30,
    telefonoValido,
    'Revisa el teléfono: son 9 cifras. Si es de otro país, empieza por + y su prefijo',
  )
  const iban = pedir(
    'iban',
    'Escribe el IBAN',
    50,
    ibanValido,
    'Revisa el IBAN: empieza por ES y lleva 22 cifras',
  )
  // Solo cuenta lo que manda una casilla marcada: cualquier otra cosa no es un sí.
  const marcada = (campo: CampoSolicitud) => form.get(campo) === 'on'
  if (!marcada('privacidad')) {
    errores.privacidad = 'Para apuntarse hay que aceptar la Política de Privacidad'
  }
  if (!marcada('actividades')) {
    errores.actividades = 'Para apuntarse hay que autorizar las actividades y los desplazamientos'
  }
  const usoImagenes = form.get('usoImagenes')
  const informacion = marcada('informacion')

  if (usoImagenes !== 'si' && usoImagenes !== 'no') {
    return {
      ok: false,
      errores: { ...errores, usoImagenes: 'Elige sí o no. Las dos respuestas valen' },
    }
  }
  if (Object.keys(errores).length) return { ok: false, errores }

  const respuestas = {
    privacidad: true,
    actividades: true,
    usoImagenes: usoImagenes === 'si',
    informacion,
  }
  const texto = (Object.keys(AUTORIZACIONES) as (keyof typeof AUTORIZACIONES)[])
    .map((clave) => `[${respuestas[clave] ? 'Sí' : 'No'}] ${AUTORIZACIONES[clave]}`)
    .join('\n')

  return {
    ok: true,
    datos: {
      nombre,
      fechaNacimiento: `${fechaNacimiento}T12:00:00.000Z`,
      correo,
      direccion,
      codigoPostal,
      localidad,
      tutorNombre,
      tutorCorreo,
      tutorTelefono,
      iban: normalizarIban(iban),
      usoImagenes,
      informacion,
      autorizaciones: { texto, fecha: ahora.toISOString() },
    },
  }
}
