import type { Metadata } from 'next'

import { OPCIONES_DE_GRUPO } from '@/campos/grupos'
import { datosClub, horarios } from '@/web/consultas'
import { Telefono } from '@/web/piezas'

export const metadata: Metadata = {
  title: 'Horarios',
  description: 'Horarios de cada grupo del Club Naira.',
}

export default async function Horarios() {
  const [filas, { telefono }] = await Promise.all([horarios(), datosClub()])
  return (
    <>
      <h1>Horarios</h1>
      {OPCIONES_DE_GRUPO.map(({ value, label }) => {
        const delGrupo = filas.filter((fila) => fila.grupo === value)
        return (
          <section key={value}>
            <h2>{label}</h2>
            {delGrupo.length ? (
              <ul>
                {delGrupo.map(({ id, dias, inicio, fin, nota }) => (
                  <li key={id}>
                    {dias}, de {inicio} a {fin}
                    {nota && ` (${nota})`}
                  </li>
                ))}
              </ul>
            ) : (
              <p>
                Pregúntanos
                {telefono && (
                  <>
                    {' '}
                    en el <Telefono numero={telefono} />
                  </>
                )}
              </p>
            )}
          </section>
        )
      })}
    </>
  )
}
