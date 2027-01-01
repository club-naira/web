import type { EventEmitter } from 'node:events'

import type { postgresAdapter } from '@payloadcms/db-postgres'

import { registrarError } from './registro'

type Adaptador = ReturnType<typeof postgresAdapter>

// Una conexión cortada emite «error» y, si nadie lo escucha, tira el proceso. Payload solo escucha
// la primera que abre. Su consulta falla igual: esto solo lo anota.
export const anotarCorte = (cliente: EventEmitter): void => {
  cliente.once('error', (error) =>
    registrarError(error, 'Se ha cortado una conexión con la base de datos'),
  )
  // Un mismo corte puede avisar dos veces.
  cliente.on('error', () => {})
}

// El grupo de conexiones repite el aviso de las que estaban paradas: ya lo anota `anotarCorte`.
export const resistirCortes = (adaptador: Adaptador): Adaptador => ({
  ...adaptador,
  init: (args) => {
    const db = adaptador.init(args)
    const conectar = db.connect!
    db.connect = async (opciones) => {
      await conectar.call(db, opciones)
      if (!db.pool.listenerCount('error')) db.pool.on('error', () => {})
    }
    return db
  },
})
