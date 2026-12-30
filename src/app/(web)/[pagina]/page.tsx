import type { Metadata } from 'next'
import { notFound } from 'next/navigation'

import { pagina } from '@/web/consultas'
import { Documentos, Galeria, Texto } from '@/web/piezas'

type Props = { params: Promise<{ pagina: string }> }

export const generateStaticParams = () => []

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const ficha = await pagina((await params).pagina)
  return ficha ? { title: ficha.titulo, description: `${ficha.titulo}, en el Club Naira.` } : {}
}

export default async function Pagina({ params }: Props) {
  const ficha = await pagina((await params).pagina)
  if (!ficha) notFound()
  return (
    <article>
      <h1>{ficha.titulo}</h1>
      <Texto texto={ficha.texto} />
      <Documentos documentos={ficha.documentos} />
      <Galeria fotos={ficha.fotos} />
    </article>
  )
}
