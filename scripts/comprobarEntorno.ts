import { revisarEntorno } from '@/entorno'

const problemas = process.env.VERCEL_ENV === 'production' ? revisarEntorno(process.env) : []
if (problemas.length) {
  console.error(`Faltan variables o están mal en Vercel:\n${problemas.join('\n')}`)
  process.exit(1)
}
