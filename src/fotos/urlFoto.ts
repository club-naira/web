import type { Foto } from '@/payload-types'

export const urlFoto = (foto: Foto, tamano: 'grande' | 'pequena'): string =>
  (tamano === 'pequena' && foto.sizes?.pequena?.url) || foto.url || ''
