import Link from 'next/link'

import { portada, ultimasNoticias } from '@/web/consultas'
import { Foto, ListaDeNoticias } from '@/web/piezas'

export default async function Inicio() {
  const [{ frase, foto, destacada }, noticias] = await Promise.all([portada(), ultimasNoticias(3)])
  return (
    <>
      <h1>Club Naira</h1>
      {frase && <p>{frase}</p>}
      {foto && <Foto foto={foto} primera />}
      {destacada && (
        <section>
          <h2>Actividad destacada</h2>
          <h3>
            <Link href={`/actividades/${destacada.slug}`}>{destacada.nombre}</Link>
          </h3>
          <p>{destacada.cuando}</p>
          <p>{destacada.resumen}</p>
        </section>
      )}
      {noticias.length > 0 && (
        <section>
          <h2>Últimas noticias</h2>
          <ListaDeNoticias noticias={noticias} />
        </section>
      )}
    </>
  )
}
