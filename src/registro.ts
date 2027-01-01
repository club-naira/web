import { types } from 'node:util'

import { type Config, defaultLoggerOptions } from 'payload'

const CAMPOS = ['code', 'status', 'constraint', 'schema', 'table', 'column', 'claim'] as const

// Lista cerrada: el mensaje y el resto de campos pueden llevar datos personales.
function limpiarError(error: Error): Record<string, unknown> {
  const { name, message, stack = '', cause } = error
  const inicio = stack.indexOf(message)
  const traza = inicio < 0 ? '' : stack.slice(inicio + message.length)
  const limpio: Record<string, unknown> = {
    type: name === 'Error' ? error.constructor.name : name,
    stack: traza
      .split('\n')
      .filter((linea) => /^\s+at .+(:\d+:\d+|<anonymous>|native)\)?$/.test(linea))
      .join('\n'),
  }
  for (const campo of CAMPOS) {
    const valor = (error as unknown as Record<string, unknown>)[campo]
    if (typeof valor === 'string' || typeof valor === 'number') limpio[campo] = valor
  }
  if (types.isNativeError(cause)) limpio.cause = limpiarError(cause)
  return limpio
}

function limpiarValor(valor: unknown): unknown {
  if (types.isNativeError(valor)) return limpiarError(valor)
  if (typeof valor === 'string') return valor.replace(/Failed query:[\s\S]*/, 'Failed query')
  return typeof valor === 'object' ? undefined : valor
}

function limpiarArgumento(valor: unknown): unknown {
  if (types.isNativeError(valor)) return { err: limpiarError(valor) }
  if (typeof valor !== 'object' || valor === null) return limpiarValor(valor)
  return Object.fromEntries(
    Object.entries(valor).map(([clave, contenido]) => [clave, limpiarValor(contenido)]),
  )
}

// Para lo que tiene que quedar escrito aunque Payload no haya arrancado.
export const registrarError = (error: unknown, msg: string): void =>
  console.error(JSON.stringify({ msg, err: limpiarValor(error) }))

export const registro: Config['logger'] = {
  options: {
    hooks: {
      logMethod(argumentos, metodo) {
        metodo.apply(this, argumentos.map(limpiarArgumento) as typeof argumentos)
      },
    },
  },
  destination: defaultLoggerOptions,
}
