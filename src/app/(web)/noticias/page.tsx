import type { Metadata } from 'next'

import { ultimasNoticias } from '@/web/consultas'
import { ListaDeNoticias } from '@/web/piezas'

export const metadata: Metadata = { title: 'Noticias', description: 'Noticias del Club Naira.' }

export default async function Noticias() {
  const noticias = await ultimasNoticias()
  return (
    <>
      <h1>Noticias</h1>
      {noticias.length ? <ListaDeNoticias noticias={noticias} /> : <p>Todavía no hay noticias.</p>}
    </>
  )
}
