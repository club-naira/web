import type { Metadata } from 'next'
import { notFound } from 'next/navigation'

import { OPCIONES_DE_GRUPO } from '@/campos/grupos'
import { actividad } from '@/web/consultas'
import { Documentos, Galeria, Texto } from '@/web/piezas'

type Props = { params: Promise<{ slug: string }> }

export const generateStaticParams = () => []

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const ficha = await actividad((await params).slug)
  return ficha ? { title: ficha.nombre, description: ficha.resumen } : {}
}

export default async function Actividad({ params }: Props) {
  const ficha = await actividad((await params).slug)
  if (!ficha) notFound()
  const grupos = OPCIONES_DE_GRUPO.filter(({ value }) => ficha.grupos?.includes(value))
  return (
    <article>
      <h1>{ficha.nombre}</h1>
      {grupos.length > 0 && <p>Para: {grupos.map(({ label }) => label).join(', ')}</p>}
      <p>{ficha.cuando}</p>
      <p>{ficha.resumen}</p>
      <Texto texto={ficha.texto} />
      <Documentos documentos={ficha.documentos} />
      <Galeria fotos={ficha.fotos} />
    </article>
  )
}
