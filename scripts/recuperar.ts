import { readFile } from 'node:fs/promises'
import { parseArgs } from 'node:util'

import config from '@payload-config'
import { getPayload } from 'payload'

import { CopiaRechazada, recuperarCopia } from '@/copias/recuperar'

const salir = (mensaje: string): never => {
  console.error(mensaje)
  process.exit(1)
}

const { values, positionals } = parseArgs({
  args: process.argv.slice(2),
  allowPositionals: true,
  strict: false,
  options: { confirmar: { type: 'string' } },
})
const [archivo] = positionals
if (!archivo) salir('Uso: pnpm recuperar <copia.json> --confirmar <servidor/base>')

const direccion = process.env.DATABASE_URL ?? ''
if (!URL.canParse(direccion)) salir('DATABASE_URL falta o no es una dirección válida')
const { host, pathname } = new URL(direccion)
const destino = host + pathname
console.log(`Se escribirá en: ${destino}`)
if (values.confirmar !== destino) {
  salir(`No se ha cambiado nada. Si es la base correcta, repítelo con: --confirmar ${destino}`)
}

const json = await readFile(archivo, 'utf8').catch(() => salir(`No se puede leer ${archivo}`))
const payload = await getPayload({ config, disableOnInit: true })
try {
  await recuperarCopia(payload, json)
} catch (error) {
  if (!(error instanceof CopiaRechazada)) payload.logger.error({ err: error })
  const motivo = error instanceof CopiaRechazada ? error.message : 'Ha fallado la base de datos'
  salir(`${motivo}. No se ha cambiado nada.`)
}
console.log('Copia recuperada.')
await payload.config.onInit?.(payload)
