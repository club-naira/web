import { RichText } from '@payloadcms/richtext-lexical/react'
import Link from 'next/link'
import type { ComponentProps } from 'react'

import type { Imagen } from './consultas'
import { fechaLarga } from './fechas'

export const Foto = ({ foto, primera }: { foto: Imagen; primera?: boolean }) => (
  // eslint-disable-next-line @next/next/no-img-element
  <img
    src={primera ? foto.grande : foto.src}
    width={foto.ancho}
    height={foto.alto}
    alt={foto.alt}
    loading={primera ? 'eager' : 'lazy'}
  />
)

export const Galeria = ({ fotos }: { fotos: Imagen[] }) =>
  fotos.map((foto, i) => (
    <p key={foto.grande}>
      <a href={foto.grande}>
        <Foto foto={foto} primera={i === 0} />
      </a>
    </p>
  ))

// El título de la página es el h1: los subtítulos del editor bajan a h2 para no saltar un nivel.
export const Texto = ({ texto }: { texto?: ComponentProps<typeof RichText>['data'] | null }) =>
  texto ? (
    <RichText
      data={texto}
      converters={({ defaultConverters }) => ({
        ...defaultConverters,
        heading: ({ node, nodesToJSX }) => <h2>{nodesToJSX({ nodes: node.children })}</h2>,
      })}
    />
  ) : null

export const Documentos = ({ documentos }: { documentos: { titulo: string; url: string }[] }) =>
  documentos.length > 0 && (
    <ul>
      {documentos.map(({ titulo, url }) => (
        <li key={url}>
          <a href={url}>{titulo} (PDF)</a>
        </li>
      ))}
    </ul>
  )

export const ListaDeNoticias = ({
  noticias,
}: {
  noticias: { slug: string; titulo: string; fecha: string; foto?: Imagen }[]
}) => (
  <ul>
    {noticias.map(({ slug, titulo, fecha, foto }) => (
      <li key={slug}>
        <Link href={`/noticias/${slug}`}>{titulo}</Link>
        <br />
        <time dateTime={fecha}>{fechaLarga(fecha)}</time>
        {foto && (
          <p>
            <Foto foto={foto} />
          </p>
        )}
      </li>
    ))}
  </ul>
)

export const Telefono = ({ numero }: { numero: string }) => (
  <a href={`tel:${numero.replace(/[^\d+]/g, '')}`}>{numero}</a>
)
