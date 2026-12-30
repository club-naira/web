import { sql } from '@payloadcms/db-postgres'
import type { Payload } from 'payload'

const LIMITE = 1_000_000_000

export async function espacioUsado(
  payload: Payload,
): Promise<{ bytes: number; limite: typeof LIMITE }> {
  const { rows } = await payload.db.drizzle.execute(sql`
    select
      (select coalesce(sum(filesize + coalesce(sizes_pequena_filesize, 0)), 0) from fotos) +
      (select coalesce(sum(filesize), 0) from documentos) as bytes
  `)
  return { bytes: Number(rows[0].bytes), limite: LIMITE }
}

const megas = (bytes: number) =>
  `${Math.ceil(bytes / 1_000_000).toLocaleString('es-ES', { useGrouping: 'always' })} MB`

export const textoEspacio = ({ bytes, limite }: { bytes: number; limite: number }) => ({
  uso: `Fotos y documentos: ${megas(bytes)} de ${megas(limite)}`,
  aviso: bytes >= limite * 0.8,
})

export async function EspacioUsado({ payload }: { payload: Payload }) {
  const { uso, aviso } = textoEspacio(await espacioUsado(payload))
  return (
    <div className="espacio-usado">
      <p>{uso}</p>
      {aviso && (
        <p className="espacio-usado__aviso">
          <strong>Aviso: queda poco sitio.</strong> Si se llena, la web se queda sin fotos durante
          un mes. Borra las que ya no hagan falta.
        </p>
      )}
    </div>
  )
}
