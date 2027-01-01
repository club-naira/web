import { withPayload } from '@payloadcms/next/withPayload'
import type { NextConfig } from 'next'
import path from 'path'
import { fileURLToPath } from 'url'

const __filename = fileURLToPath(import.meta.url)
const dirname = path.dirname(__filename)

const nextConfig: NextConfig = {
  agentRules: false,
  // La barra final la quita `src/proxy.ts`: con ella se reconoce «/hazte-socia/», de la web antigua.
  skipTrailingSlashRedirect: true,
  // En desarrollo, Next escribiría los argumentos: aquí, los datos de una familia.
  logging: { serverFunctions: false },
  headers: async () =>
    (process.env.SITIO_PUBLICO === '1' ? ['/panel/:ruta*', '/vista-previa'] : ['/:ruta*']).map(
      (source) => ({ source, headers: [{ key: 'X-Robots-Tag', value: 'noindex' }] }),
    ),
  webpack: (webpackConfig) => {
    webpackConfig.resolve.extensionAlias = {
      '.cjs': ['.cts', '.cjs'],
      '.js': ['.ts', '.tsx', '.js', '.jsx'],
      '.mjs': ['.mts', '.mjs'],
    }

    return webpackConfig
  },
  turbopack: {
    root: path.resolve(dirname),
  },
}

export default withPayload(nextConfig, { devBundleServerPackages: false })
