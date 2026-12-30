import type { Metadata } from 'next'
import Link from 'next/link'

import { actividadesOfrecidas } from '@/web/consultas'

export const metadata: Metadata = {
  title: 'Actividades',
  description: 'Actividades que ofrece ahora el Club Naira.',
}

export default async function Actividades() {
  const actividades = await actividadesOfrecidas()
  return (
    <>
      <h1>Actividades</h1>
      {actividades.length === 0 && <p>Ahora mismo no hay actividades publicadas.</p>}
      {actividades.map(({ slug, nombre, cuando, resumen }) => (
        <section key={slug}>
          <h2>
            <Link href={`/actividades/${slug}`}>{nombre}</Link>
          </h2>
          <p>{cuando}</p>
          <p>{resumen}</p>
        </section>
      ))}
    </>
  )
}
