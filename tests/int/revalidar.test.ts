import { revalidatePath } from 'next/cache.js'
import { expect, test, vi } from 'vitest'

import { revalidarWeb } from '@/web/revalidar'

vi.mock('next/cache.js', () => ({ revalidatePath: vi.fn() }))

test('renueva la web, salvo que se pida que no', () => {
  revalidarWeb({ context: { sinRevalidar: true } })
  expect(revalidatePath).not.toHaveBeenCalled()
  revalidarWeb({ context: {} })
  expect(revalidatePath).toHaveBeenCalledWith('/', 'layout')
})

test('calla cuando Next no deja renovar, pero no otros errores', () => {
  const falla = (mensaje: string) =>
    vi.mocked(revalidatePath).mockImplementationOnce(() => {
      throw new Error(mensaje)
    })
  falla('Route "/panel": `revalidatePath /` can\'t be called during render.')
  expect(() => revalidarWeb({ context: {} })).not.toThrow()
  falla('Invariant: static generation store missing in revalidatePath /')
  expect(() => revalidarWeb({ context: {} })).not.toThrow()
  falla('otra cosa')
  expect(() => revalidarWeb({ context: {} })).toThrow('otra cosa')
})
