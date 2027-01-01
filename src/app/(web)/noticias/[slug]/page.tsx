import type { Metadata } from 'next'
import { notFound, redirect } from 'next/navigation'

import { noticia } from '@/web/consultas'
import { fechaLarga } from '@/web/fechas'
import { Galeria, Texto } from '@/web/piezas'
import { destinoAntiguo } from '@/web/redirigir'

type Props = { params: Promise<{ slug: string }> }

// Ninguna al construir: cada una se genera al visitarla y queda guardada.
export const generateStaticParams = () => []

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const ficha = await noticia((await params).slug)
  if (!ficha) return {}
  return {
    title: ficha.titulo,
    description: `${ficha.titulo}. Noticia del ${fechaLarga(ficha.fecha)} en el Club Naira.`,
  }
}

export default async function Noticia({ params }: Props) {
  const { slug } = await params
  const ficha = await noticia(slug)
  if (!ficha) {
    // Su enlace antiguo sigue llegando aquí aunque el club la retire.
    if (destinoAntiguo(`/${slug}`) === `/noticias/${slug}`) redirect('/noticias')
    notFound()
  }
  return (
    <article>
      <h1>{ficha.titulo}</h1>
      <p>
        <time dateTime={ficha.fecha}>{fechaLarga(ficha.fecha)}</time>
      </p>
      <Texto texto={ficha.texto} />
      {ficha.video && (
        <p>
          <a href={ficha.video}>Ver el vídeo en YouTube</a>
        </p>
      )}
      <Galeria fotos={ficha.fotos} />
    </article>
  )
}
