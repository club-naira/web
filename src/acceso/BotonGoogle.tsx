import { Button } from '@payloadcms/ui'

export function BotonGoogle({ searchParams }: { searchParams?: { error?: string | string[] } }) {
  return (
    <div className="entrar-google">
      {searchParams?.error === 'sin-acceso' && (
        <div className="entrar-google__aviso" role="alert">
          <p>
            <strong>Esta cuenta no tiene acceso. Pídelo al club.</strong>
          </p>
          <p>Si te has equivocado de cuenta, vuelve a pulsar «Entrar con Google» y elige otra.</p>
        </div>
      )}
      <Button el="anchor" margin={false} url="/acceso/google">
        Entrar con Google
      </Button>
    </div>
  )
}
