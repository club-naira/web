export const GRUPOS = ['primaria', '1-2-eso', '3-eso-bachillerato', 'universitarias'] as const

const ETIQUETAS: Record<(typeof GRUPOS)[number], string> = {
  primaria: 'Primaria',
  '1-2-eso': '1.º–2.º ESO',
  '3-eso-bachillerato': '3.º ESO–Bachillerato',
  universitarias: 'Universitarias',
}

export const OPCIONES_DE_GRUPO = GRUPOS.map((value) => ({ value, label: ETIQUETAS[value] }))
