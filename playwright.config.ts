import { defineConfig, devices } from '@playwright/test'
import 'dotenv/config'

import { BASE_DE_PRUEBAS } from './tests/baseDePruebas'

const puerto = process.env.E2E_PORT || '3100'
const url = `http://localhost:${puerto}`

export default defineConfig({
  testDir: './tests/e2e',
  forbidOnly: !!process.env.CI,
  workers: 1,
  reporter: 'list',
  use: { baseURL: url, trace: 'retain-on-failure' },
  projects: [{ name: 'chrome', use: { ...devices['Desktop Chrome'], channel: 'chrome' } }],
  webServer: {
    command: `pnpm migrate && pnpm start --port ${puerto}`,
    url,
    reuseExistingServer: false,
    env: { DATABASE_URL: BASE_DE_PRUEBAS, URL_WEB: url },
    timeout: 120_000,
  },
})
