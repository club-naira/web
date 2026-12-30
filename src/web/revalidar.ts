import { revalidatePath } from 'next/cache.js'
import type {
  CollectionAfterChangeHook,
  CollectionBeforeOperationHook,
  RequestContext,
} from 'payload'

export function revalidarWeb({ context }: { context: RequestContext }): void {
  if (context.sinRevalidar || context.borrador || context.skipCloudStorage) return
  try {
    revalidatePath('/', 'layout')
  } catch (error) {
    // Fuera de Next no hay caché; y el panel crea el borrador nuevo mientras pinta, sin nada que renovar.
    if (!/static generation store missing|during render/.test(String(error))) throw error
  }
}

// Guardar un borrador no toca lo publicado. Se mira la petición: despublicar con cambios pendientes
// también va de borrador a borrador.
export const anotarBorrador: CollectionBeforeOperationHook = ({ args, context, operation }) => {
  if (operation !== 'create' && operation !== 'update') return
  const { draft, data } = args as { draft?: boolean; data?: { _status?: string } }
  context.borrador = Boolean(draft) && data?._status !== 'published'
}

// Una foto o un documento recién subidos no salen en la web hasta que algo los publique.
export const revalidarAlEditar: CollectionAfterChangeHook = ({ context, operation }) => {
  if (operation === 'update') revalidarWeb({ context })
}
