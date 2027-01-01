import { writeFile } from 'node:fs/promises'
import { parseArgs } from 'node:util'

import config from '@payload-config'
import { getPayload } from 'payload'

import { asegurarPaginas } from '@/colecciones/Paginas'
import { carpetaDeArchivos } from '@/fotos/archivos'
import { espacioUsado } from '@/fotos/EspacioUsado'
import { direccionesAntiguas, leerCopia } from '@/traspaso/copia'
import { LimiteSuperado, planear, traspasar } from '@/traspaso/traspasar'

const salir = (mensaje: string): never => {
  console.error(mensaje)
  process.exit(1)
}

const { values } = parseArgs({
  args: process.argv.slice(2),
  strict: false,
  options: {
    copia: { type: 'string' },
    confirmar: { type: 'string' },
    direcciones: { type: 'boolean' },
  },
})
if (typeof values.copia !== 'string') {
  salir('Uso: pnpm traspaso --copia <carpeta> [--confirmar <servidor/base>] [--direcciones]')
}
const copia = await leerCopia(String(values.copia)).catch(() =>
  salir(`No se puede leer la copia de la web antigua en ${values.copia}`),
)

if (values.direcciones) {
  const direcciones = direccionesAntiguas(copia)
  await writeFile('src/web/antiguas.json', `${JSON.stringify(direcciones, null, 2)}\n`)
  console.log(`${Object.keys(direcciones).length} direcciones en src/web/antiguas.json`)
  process.exit(0)
}

const direccion = process.env.DATABASE_URL ?? ''
if (!URL.canParse(direccion)) salir('DATABASE_URL falta o no es una dirección válida')
const { host, hostname, pathname } = new URL(direccion)
const destino = host + pathname
const esLocal = ['localhost', '127.0.0.1', '[::1]'].includes(hostname)
const enAlmacen = Boolean(process.env.BLOB_READ_WRITE_TOKEN)
const plan = await planear(copia)
const cuantas = (coleccion: string) =>
  plan.fichas.filter((ficha) => ficha.coleccion === coleccion).length
console.log(`Se escribirá en: ${destino}`)
console.log(
  `Las fotos irán a: ${enAlmacen ? 'el almacén de Vercel Blob' : carpetaDeArchivos('media')}`,
)
console.log(
  `En la copia: ${cuantas('noticias')} noticias para publicar; ${cuantas('paginas')} páginas y ${cuantas('actividades')} actividades para dejar en borrador`,
)
if (esLocal === enAlmacen) {
  salir(
    `No se ha cambiado nada. Una base ${esLocal ? 'local va sin' : 'de fuera va con'} BLOB_READ_WRITE_TOKEN, para no mezclar las fotos de los dos sitios`,
  )
}
if (!esLocal && values.confirmar !== destino) {
  salir(`No se ha cambiado nada. Si es la base correcta, repítelo con: --confirmar ${destino}`)
}

const payload = await getPayload({ config, disableOnInit: true })
try {
  await asegurarPaginas(payload)
  const { nuevas, avisos } = await traspasar(payload, plan)
  console.log(
    `\nHan entrado ${nuevas.noticias} noticias, ${nuevas.paginas} páginas, ${nuevas.actividades} actividades y ${nuevas.fotos} fotos.`,
  )
  const { bytes } = await espacioUsado(payload)
  console.log(`Espacio que ocupan todas las fotos y documentos: ${(bytes / 1e6).toFixed(1)} MB`)
  console.log(
    `\nPara revisar a mano (${avisos.length}):\n${avisos.map((a) => `- ${a}`).join('\n')}`,
  )
} catch (error) {
  if (error instanceof LimiteSuperado) salir(`${error.message}. No se ha cambiado nada.`)
  payload.logger.error({ err: error })
  salir('Se ha parado. Lo que ya ha entrado se queda: al repetirlo sigue por donde iba.')
}
