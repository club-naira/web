import 'dotenv/config'
import tsconfigPaths from 'vite-tsconfig-paths'
import { defineConfig } from 'vitest/config'

import { ENTORNO_DE_PRUEBAS } from './tests/baseDePruebas'

export default defineConfig({
  plugins: [tsconfigPaths()],
  test: {
    environment: 'node',
    env: ENTORNO_DE_PRUEBAS,
    globalSetup: './tests/limpiarArchivos.ts',
    include: ['tests/int/**/*.{int.spec,test}.ts'],
    fileParallelism: false,
    hookTimeout: 60_000,
  },
})
