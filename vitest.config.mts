import 'dotenv/config'
import tsconfigPaths from 'vite-tsconfig-paths'
import { defineConfig } from 'vitest/config'

import { BASE_DE_PRUEBAS } from './tests/baseDePruebas'

export default defineConfig({
  plugins: [tsconfigPaths()],
  test: {
    environment: 'node',
    env: { DATABASE_URL: BASE_DE_PRUEBAS },
    include: ['tests/int/**/*.int.spec.ts'],
    fileParallelism: false,
    hookTimeout: 60_000,
  },
})
