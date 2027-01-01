import type { Payload } from 'payload'

import { puedeAdministrar } from '@/acceso/cuenta'

import { mesesAntes } from './limpiar'

export async function resumenSolicitudes(payload: Payload, ahora: Date) {
  const [nuevas, porBorrar] = await Promise.all([
    payload.count({ collection: 'solicitudes', where: { estado: { equals: 'nueva' } } }),
    payload.count({
      collection: 'solicitudes',
      where: {
        estado: { equals: 'nueva' },
        createdAt: { less_than_equal: mesesAntes(ahora, 5).toISOString() },
      },
    }),
  ])
  return { nuevas: nuevas.totalDocs, porBorrar: porBorrar.totalDocs }
}

type Props = { payload: Payload; user?: { email?: string | null } | null }

export async function AvisoSolicitudes({ payload, user }: Props) {
  if (!puedeAdministrar(user)) return null
  const { nuevas, porBorrar } = await resumenSolicitudes(payload, new Date())
  if (!nuevas) return null
  return (
    <div className="aviso-solicitudes">
      <p>
        <a href={`${payload.config.routes.admin}/collections/solicitudes`}>
          {nuevas === 1 ? 'Hay 1 solicitud nueva' : `Hay ${nuevas} solicitudes nuevas`}
        </a>
      </p>
      {porBorrar > 0 && (
        <p>
          <strong>
            {porBorrar === 1
              ? 'Una se borrará sola en menos de un mes.'
              : `${porBorrar} se borrarán solas en menos de un mes.`}
          </strong>{' '}
          Las que nadie tramita se borran a los 6 meses.
        </p>
      )}
    </div>
  )
}

export const NoAutorizaImagenes = () => (
  <strong className="no-autoriza-imagenes">No autoriza imágenes</strong>
)

export const CeldaImagenes = ({ cellData }: { cellData?: unknown }) =>
  cellData === 'no' ? <NoAutorizaImagenes /> : 'Sí'
