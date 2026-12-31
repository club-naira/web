const formato = new Intl.DateTimeFormat('es-ES', { dateStyle: 'long', timeZone: 'Atlantic/Canary' })

export const fechaLarga = (iso: string): string => formato.format(new Date(iso))

const dia = new Intl.DateTimeFormat('en-CA', { timeZone: 'Atlantic/Canary' })

export const diaEnCanarias = (fecha: Date): string => dia.format(fecha)
