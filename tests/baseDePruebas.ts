import { tmpdir } from 'node:os'
import path from 'node:path'

export const BASE_DE_PRUEBAS = 'postgres://naira:naira@127.0.0.1:54329/naira_test'

export const ARCHIVOS_DE_PRUEBAS = path.join(tmpdir(), 'naira-pruebas')

export const ENTORNO_DE_PRUEBAS = {
  CARPETA_ARCHIVOS: ARCHIVOS_DE_PRUEBAS,
  DATABASE_URL: BASE_DE_PRUEBAS,
  URL_WEB: 'http://localhost:3000',
  PAYLOAD_SECRET: 'secreto-solo-para-pruebas',
  PANEL_OWNER_EMAIL: 'naira@example.com',
  PANEL_ADMIN_EMAIL: 'admin@example.com',
  GOOGLE_CLIENT_ID: 'cliente-de-pruebas',
  GOOGLE_CLIENT_SECRET: 'clave-de-pruebas',
  CLAVE_IBAN: Buffer.alloc(32, 7).toString('base64'),
  CRON_SECRET: 'secreto-del-cron-para-pruebas',
  GMAIL_APP_PASSWORD: '',
  BLOB_READ_WRITE_TOKEN: '',
  COPIAS_BLOB_TOKEN: '',
  SITIO_PUBLICO: '',
}
