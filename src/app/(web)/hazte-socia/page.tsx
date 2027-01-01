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
  const fichas = await Promise.all([pagina('hazte-socia'), pagina('privacidad')]).catch(
    siEsUnEnvio('sin base' as const),
  )
  if (fichas !== 'sin base' && fichas.includes(null)) {
    // Retirada, o sin la política de privacidad que se acepta en ella, da 404; pero un enlace de la web antigua tiene que acabar en una página.
    if ('antigua' in (await searchParams)) redirect('/')
    notFound()
  }
  const telefono = (await datosClub().catch(() => null))?.telefono
  return (
    <>
      {fichas === 'sin base' ? <h1>Hazte socia</h1> : <Pagina params={params} />}
      <Formulario
        idEnvio={crypto.randomUUID()}
        telefono={telefono && <Telefono numero={telefono} />}
      />
    </>
  )
}
