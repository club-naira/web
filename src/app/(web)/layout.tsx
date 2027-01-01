import type { Metadata } from 'next'
import Link from 'next/link'
import type { ReactNode } from 'react'

import { enVistaPrevia, paginasVisibles, siEsUnEnvio } from '@/web/consultas'

import './estilo.css'

export const metadata: Metadata = {
  title: { default: 'Club Naira', template: '%s · Club Naira' },
  icons: '/simbolo.png',
  description: 'Web del Club Naira: noticias, actividades y horarios.',
}

// Una página generada mientras se retiraba algo puede guardarse después del aviso: caduca sola.
export const revalidate = 3600

const AL_PIE = ['proteccion-de-menores', 'aviso-legal', 'privacidad', 'cookies']

export default async function Layout({ children }: { children: ReactNode }) {
  const paginas = await paginasVisibles().catch(siEsUnEnvio([]))
  const enlaces = (alPie: boolean) =>
    paginas
      .filter(({ slug }) => AL_PIE.includes(slug) === alPie)
      .map(({ slug, titulo }) => (
        <li key={slug}>
          <Link href={`/${slug}`}>{titulo}</Link>
        </li>
      ))

  return (
    <html lang="es">
      <body>
        <a className="saltar" href="#contenido">
          Saltar al contenido
        </a>
        {(await enVistaPrevia().catch(siEsUnEnvio(false))) && (
          <p className="aviso" role="status">
            Vista previa: estás viendo cambios sin publicar.{' '}
            {/* Con <Link>, Next lo pediría por adelantado y saldría solo de la vista previa. */}
            {/* eslint-disable-next-line @next/next/no-html-link-for-pages */}
            <a href="/vista-previa?salir">Salir de la vista previa</a>
          </p>
        )}
        <header>
          <nav aria-label="Principal">
            <ul>
              <li>
                <Link href="/">Inicio</Link>
              </li>
              <li>
                <Link href="/noticias">Noticias</Link>
              </li>
              <li>
                <Link href="/actividades">Actividades</Link>
              </li>
              <li>
                <Link href="/horarios">Horarios</Link>
              </li>
              <li>
                <Link href="/contacto">Contacto</Link>
              </li>
              {enlaces(false)}
            </ul>
          </nav>
        </header>
        <main id="contenido">{children}</main>
        <footer>
          <nav aria-label="Legal">
            <ul>{enlaces(true)}</ul>
          </nav>
        </footer>
      </body>
    </html>
  )
}
