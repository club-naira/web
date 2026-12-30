import type { Metadata } from 'next'
import Link from 'next/link'

export const metadata: Metadata = { title: 'Página no encontrada' }

export default function NoEncontrada() {
  return (
    <>
      <h1>Página no encontrada</h1>
      <p>
        Lo que buscas no está. <Link href="/">Ir al inicio</Link>
      </p>
    </>
  )
}
