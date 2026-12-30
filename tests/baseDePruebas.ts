export const BASE_DE_PRUEBAS = 'postgres://naira:naira@127.0.0.1:54329/naira_test'

export const ENTORNO_DE_PRUEBAS = {
  DATABASE_URL: BASE_DE_PRUEBAS,
  URL_WEB: 'http://localhost:3000',
  PAYLOAD_SECRET: 'secreto-solo-para-pruebas',
  PANEL_OWNER_EMAIL: 'naira@example.com',
  GOOGLE_CLIENT_ID: 'cliente-de-pruebas',
  GOOGLE_CLIENT_SECRET: 'clave-de-pruebas',
  GMAIL_APP_PASSWORD: '',
  BLOB_READ_WRITE_TOKEN: '',
  COPIAS_BLOB_TOKEN: '',
}
