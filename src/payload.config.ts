import { postgresAdapter } from '@payloadcms/db-postgres'
import { lexicalEditor } from '@payloadcms/richtext-lexical'
import { es } from '@payloadcms/translations/languages/es'
import path from 'path'
import { buildConfig } from 'payload'
import sharp from 'sharp'
import { fileURLToPath } from 'url'

import { asegurarCuentaNaira } from './acceso/entrar'
import { Actividades } from './colecciones/Actividades'
import { Documentos } from './colecciones/Documentos'
import { Fotos } from './colecciones/Fotos'
import { Noticias } from './colecciones/Noticias'
import { asegurarPaginas, Paginas } from './colecciones/Paginas'
import { Personas } from './colecciones/Personas'
import { DatosClub } from './globales/DatosClub'
import { Horarios } from './globales/Horarios'
import { Portada } from './globales/Portada'
import { registro } from './registro'

const dirname = path.dirname(fileURLToPath(import.meta.url))

export default buildConfig({
  serverURL: process.env.URL_WEB,
  routes: { admin: '/panel' },
  admin: {
    user: Personas.slug,
    importMap: { baseDir: path.resolve(dirname) },
    components: { beforeLogin: ['/acceso/BotonGoogle#BotonGoogle'] },
    meta: {
      title: 'Panel del Naira',
      titleSuffix: ' · Panel del Naira',
      icons: [{ url: '/simbolo.png' }],
    },
  },
  i18n: { supportedLanguages: { es }, fallbackLanguage: 'es' },
  graphQL: { disable: true },
  telemetry: false,
  logger: registro,
  collections: [Noticias, Actividades, Paginas, Fotos, Documentos, Personas],
  globals: [Horarios, Portada, DatosClub],
  onInit: async (payload) => {
    await asegurarCuentaNaira(payload)
    await asegurarPaginas(payload)
  },
  editor: lexicalEditor(),
  secret: process.env.PAYLOAD_SECRET || '',
  typescript: { outputFile: path.resolve(dirname, 'payload-types.ts') },
  db: postgresAdapter({
    pool: { connectionString: process.env.DATABASE_URL },
    push: false,
    migrationDir: './migrations',
    allowIDOnCreate: true,
  }),
  sharp,
})
