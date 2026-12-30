import type { Metadata } from 'next'

import { datosClub } from '@/web/consultas'
import { Telefono } from '@/web/piezas'

export const metadata: Metadata = {
  title: 'Contacto',
  description: 'Teléfono, dirección y correo del Club Naira.',
}

export default async function Contacto() {
  const { telefono, direccion, correo, mapa, instagram, facebook, youtube } = await datosClub()
  const enlaces = [
    ['Ver en el mapa', mapa],
    ['Instagram', instagram],
    ['Facebook', facebook],
    ['YouTube', youtube],
  ].filter(([, url]) => url)

  return (
    <>
      <h1>Contacto</h1>
      {!telefono && !direccion && !correo && <p>Pronto pondremos aquí nuestros datos.</p>}
      {telefono && (
        <p>
          Teléfono: <Telefono numero={telefono} />
        </p>
      )}
      {correo && (
        <p>
          Correo: <a href={`mailto:${correo}`}>{correo}</a>
        </p>
      )}
      {direccion && <address style={{ whiteSpace: 'pre-line' }}>{direccion}</address>}
      {enlaces.length > 0 && (
        <ul>
          {enlaces.map(([nombre, url]) => (
            <li key={nombre}>
              <a href={url!}>{nombre}</a>
            </li>
          ))}
        </ul>
      )}
    </>
  )
}
