import { postgresAdapter } from '@payloadcms/db-postgres'
import { lexicalEditor } from '@payloadcms/richtext-lexical'
import { vercelBlobStorage } from '@payloadcms/storage-vercel-blob'
import { es } from '@payloadcms/translations/languages/es'
import path from 'path'
import { buildConfig } from 'payload'
import sharp from 'sharp'
import { fileURLToPath } from 'url'

import { asegurarCuentasFijas } from './acceso/entrar'
import { Actividades } from './colecciones/Actividades'
import { Documentos } from './colecciones/Documentos'
import { Fotos } from './colecciones/Fotos'
import { Noticias } from './colecciones/Noticias'
import { asegurarPaginas, Paginas } from './colecciones/Paginas'
import { Personas } from './colecciones/Personas'
import { Solicitudes } from './colecciones/Solicitudes'
import { Traspaso } from './colecciones/Traspaso'
import { anotarCorte, resistirCortes } from './conexiones'
import { SUBIDA } from './fotos/limites'
import { DatosClub } from './globales/DatosClub'
import { Horarios } from './globales/Horarios'
import { Portada } from './globales/Portada'
import { registro } from './registro'
import { configurarCorreo } from './solicitudes/avisar'

const dirname = path.dirname(fileURLToPath(import.meta.url))

const PARA_SIEMPRE =
  'Se van a borrar {{count}} {{label}} para siempre. No se pueden recuperar. ¿Quieres borrar?'

export default buildConfig({
  serverURL: process.env.URL_WEB,
  routes: { admin: '/panel' },
  admin: {
    user: Personas.slug,
    dateFormat: 'dd/MM/yyyy HH:mm',
    importMap: { baseDir: path.resolve(dirname) },
    components: {
      beforeLogin: ['/acceso/BotonGoogle#BotonGoogle'],
      beforeDashboard: ['/solicitudes/Avisos#AvisoSolicitudes', '/fotos/EspacioUsado#EspacioUsado'],
    },
    meta: {
      title: 'Panel del Naira',
      titleSuffix: ' · Panel del Naira',
      icons: [{ url: '/simbolo.png' }],
    },
  },
  i18n: {
    supportedLanguages: { es },
    fallbackLanguage: 'es',
    translations: {
      es: {
        general: {
          aboutToDelete:
            'Se borrará <1>{{title}}</1> ({{label}}) para siempre. No se puede recuperar. ¿Quieres borrar?',
          aboutToDeleteCount_one: PARA_SIEMPRE,
          aboutToDeleteCount_many: PARA_SIEMPRE,
          aboutToDeleteCount_other: PARA_SIEMPRE,
        },
      },
    },
  },
  graphQL: { disable: true },
  telemetry: false,
  logger: registro,
  email: configurarCorreo(),
  collections: [Noticias, Actividades, Paginas, Fotos, Documentos, Solicitudes, Personas, Traspaso],
  globals: [Horarios, Portada, DatosClub],
  onInit: async (payload) => {
    await asegurarCuentasFijas(payload)
    await asegurarPaginas(payload)
  },
  editor: lexicalEditor(),
  secret: process.env.PAYLOAD_SECRET || '',
  typescript: { outputFile: path.resolve(dirname, 'payload-types.ts') },
  db: resistirCortes(
    postgresAdapter({
      pool: { connectionString: process.env.DATABASE_URL, onConnect: anotarCorte },
      push: false,
      migrationDir: './migrations',
      allowIDOnCreate: true,
    }),
  ),
  sharp,
  upload: {
    limits: { fileSize: SUBIDA },
    responseOnLimit: 'El archivo pesa demasiado (máximo 4 MB)',
  },
  plugins: [
    vercelBlobStorage({
      token: process.env.BLOB_READ_WRITE_TOKEN,
      // El adaptador añade columnas: así la base es igual con almacén y sin él.
      alwaysInsertFields: true,
      collections: {
        fotos: { disablePayloadAccessControl: true },
        documentos: { disablePayloadAccessControl: true },
      },
    }),
  ],
})
