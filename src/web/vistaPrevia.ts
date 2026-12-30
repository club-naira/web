import type { GeneratePreviewURL } from 'payload'

export const RUTAS_CON_VISTA_PREVIA = {
  noticias: '/noticias',
  actividades: '/actividades',
  paginas: '',
}

export const vistaPrevia =
  (coleccion: keyof typeof RUTAS_CON_VISTA_PREVIA): GeneratePreviewURL =>
  ({ id }) =>
    id ? `/vista-previa?coleccion=${coleccion}&id=${id}` : null
