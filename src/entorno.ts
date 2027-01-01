export const CLAVE_DE_32_BYTES = /^[A-Za-z0-9+/]{43}=$/
const CORREO = /^[^\s@,<>]+@[^\s@,<>.]+(\.[^\s@,<>.]+)+$/
const ALMACEN = /^vercel_blob_rw_[a-z\d]+_[a-z\d]+$/i

type Entorno = Record<string, string | undefined>
type Regla = [nombre: string, sirve: (valor: string, entorno: Entorno) => boolean, como: string]

const direccion = (valor: string) => (URL.canParse(valor) ? new URL(valor) : undefined)
const clave = (largo: number) => (valor: string) => valor.length >= largo && !/\s/.test(valor)

const REGLAS: Regla[] = [
  [
    'DATABASE_URL',
    (valor) => /^postgres(ql)?:$/.test(direccion(valor)?.protocol ?? ''),
    'tiene que ser una dirección postgres://',
  ],
  ['PAYLOAD_SECRET', clave(32), 'tiene que tener al menos 32 caracteres, sin espacios'],
  [
    'URL_WEB',
    (valor) => valor.startsWith('https://') && direccion(valor)?.origin === valor,
    'tiene que ser https:// y el dominio, sin barra al final',
  ],
  ['PANEL_OWNER_EMAIL', (valor) => CORREO.test(valor.trim()), 'tiene que ser un correo'],
  [
    'PANEL_ADMIN_EMAIL',
    (valor) => !valor.trim() || CORREO.test(valor.trim()),
    'tiene que ser un correo, o no estar',
  ],
  [
    'GOOGLE_CLIENT_ID',
    (valor) => /^\S+\.apps\.googleusercontent\.com$/.test(valor),
    'tiene que terminar en .apps.googleusercontent.com',
  ],
  ['GOOGLE_CLIENT_SECRET', clave(1), 'falta o tiene espacios'],
  [
    'CLAVE_IBAN',
    (valor) => CLAVE_DE_32_BYTES.test(valor.trim()),
    'tiene que ser de 32 bytes en base64',
  ],
  ['CRON_SECRET', clave(16), 'tiene que tener al menos 16 caracteres, sin espacios'],
  [
    'GMAIL_APP_PASSWORD',
    (valor) => /^[a-z]{16}$/i.test(valor.replaceAll(' ', '')),
    'tiene que ser una contraseña de aplicación de Google: 16 letras',
  ],
  [
    'BLOB_READ_WRITE_TOKEN',
    (valor) => ALMACEN.test(valor),
    'tiene que empezar por vercel_blob_rw_',
  ],
  [
    'COPIAS_BLOB_TOKEN',
    (valor, { BLOB_READ_WRITE_TOKEN }) => ALMACEN.test(valor) && valor !== BLOB_READ_WRITE_TOKEN,
    'tiene que empezar por vercel_blob_rw_ y no ser la de BLOB_READ_WRITE_TOKEN',
  ],
  [
    'NEXT_SERVER_ACTIONS_ENCRYPTION_KEY',
    (valor) => CLAVE_DE_32_BYTES.test(valor),
    'tiene que ser de 32 bytes en base64',
  ],
]

// Solo nombres: lo que se escribe al construir se queda en el registro de Vercel.
export const revisarEntorno = (entorno: Entorno): string[] =>
  REGLAS.filter(([nombre, sirve]) => !sirve(entorno[nombre] ?? '', entorno)).map(
    ([nombre, , como]) => `${nombre} ${como}`,
  )
