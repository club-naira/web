import { revalidatePath } from 'next/cache.js'
import type { RequestContext } from 'payload'

export function revalidarWeb({ context }: { context: RequestContext }): void {
  if (context.sinRevalidar) return
  try {
    revalidatePath('/', 'layout')
  } catch (error) {
    // Fuera de Next no hay caché; y el panel crea el borrador nuevo mientras pinta, sin nada que renovar.
    if (!/static generation store missing|during render/.test(String(error))) throw error
  }
}
