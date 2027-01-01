import { notFound, redirect } from 'next/navigation'

import { datosClub, pagina, siEsUnEnvio } from '@/web/consultas'
import { Telefono } from '@/web/piezas'

import Pagina, { generateMetadata as metadatos } from '../[pagina]/page'
import { Formulario } from './Formulario'

export const dynamic = 'force-dynamic'

const params = Promise.resolve({ pagina: 'hazte-socia' })

export const generateMetadata = () =>
  metadatos({ params }).catch(siEsUnEnvio({ title: 'Hazte socia' }))

type Props = { searchParams: Promise<Record<string, string | string[] | undefined>> }

export default async function HazteSocia({ searchParams }: Props) {
  const ficha = await pagina('hazte-socia').catch(siEsUnEnvio('sin base' as const))
  if (!ficha) {
    // Retirada, da 404; pero un enlace de la web antigua tiene que acabar en una página.
    if ('antigua' in (await searchParams)) redirect('/')
    notFound()
  }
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
