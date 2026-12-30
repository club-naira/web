import { rm } from 'node:fs/promises'

import { ARCHIVOS_DE_PRUEBAS } from './baseDePruebas'

const limpiar = () => rm(ARCHIVOS_DE_PRUEBAS, { recursive: true, force: true })

export default async function limpiarArchivos() {
  await limpiar()
  return limpiar
}
