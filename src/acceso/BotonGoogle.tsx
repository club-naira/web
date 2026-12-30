import { Button } from '@payloadcms/ui'

export function BotonGoogle({ searchParams }: { searchParams?: { error?: string | string[] } }) {
  return (
    <>
      {searchParams?.error === 'sin-acceso' && (
        <p role="alert">Esta cuenta no tiene acceso. Pídelo al club</p>
      )}
      <Button el="anchor" url="/acceso/google">
        Entrar con Google
      </Button>
    </>
  )
}
