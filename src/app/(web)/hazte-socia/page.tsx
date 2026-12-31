import { notFound } from 'next/navigation'

import { datosClub, pagina, siEsUnEnvio } from '@/web/consultas'
import { Telefono } from '@/web/piezas'

import Pagina, { generateMetadata as metadatos } from '../[pagina]/page'
import { Formulario } from './Formulario'

export const dynamic = 'force-dynamic'

const params = Promise.resolve({ pagina: 'hazte-socia' })

export const generateMetadata = () =>
  metadatos({ params }).catch(siEsUnEnvio({ title: 'Hazte socia' }))

export default async function HazteSocia() {
  const ficha = await pagina('hazte-socia').catch(siEsUnEnvio('sin base' as const))
  if (!ficha) notFound()
  const telefono = (await datosClub().catch(() => null))?.telefono
  return (
    <>
      {ficha === 'sin base' ? <h1>Hazte socia</h1> : <Pagina params={params} />}
      <Formulario
        idEnvio={crypto.randomUUID()}
        telefono={telefono && <Telefono numero={telefono} />}
      />
    </>
  )
}
