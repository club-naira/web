import { defineConfig, devices } from '@playwright/test'
import 'dotenv/config'

import { ENTORNO_DE_PRUEBAS } from './tests/baseDePruebas'

const puerto = process.env.E2E_PORT || '3100'
const url = `http://localhost:${puerto}`
const entorno = { ...ENTORNO_DE_PRUEBAS, URL_WEB: url }
Object.assign(process.env, entorno)

export default defineConfig({
  testDir: './tests/e2e',
  globalTeardown: './tests/limpiarArchivos.ts',
  forbidOnly: !!process.env.CI,
  workers: 1,
  // Con el equipo ocupado, Chrome tarda hasta siete segundos en preparar una foto.
  expect: { timeout: 15_000 },
  reporter: 'list',
  use: { baseURL: url, trace: 'retain-on-failure' },
  projects: [{ name: 'chrome', use: { ...devices['Desktop Chrome'], channel: 'chrome' } }],
  webServer: {
    command: `pnpm migrate && pnpm start --port ${puerto}`,
    url,
    reuseExistingServer: false,
    env: entorno,
    timeout: 120_000,
  },
})
