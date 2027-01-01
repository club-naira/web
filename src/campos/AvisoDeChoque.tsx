'use client'

import { Button, useAllFormFields, useDocumentInfo } from '@payloadcms/ui'
import type { TextFieldClientProps } from 'payload'
import { useLayoutEffect, useState } from 'react'

// Lo que se manda está explicado en edicion.ts.
export function AvisoDeChoque({ field: { name: path } }: TextFieldClientProps) {
  // Entero, y no solo este campo: al montarse, el formulario repone sus valores iniciales, y así se nota.
  const [campos, dispatchFields] = useAllFormFields()
  const campo = campos[path]
  const { hasPublishedDoc } = useDocumentInfo()
  const [propia] = useState(() => crypto.randomUUID())

  const valor = String(campo?.value ?? '')
  const [leida] = valor.split('/')
  // Quien acaba de despublicarla tiene delante lo mismo que había.
  const despublicada = hasPublishedDoc ? [] : [`${leida}!`]
  const enviar = [leida, ...despublicada, propia].join('/')
  useLayoutEffect(() => {
    if (campo && valor !== enviar) {
      dispatchFields({ type: 'UPDATE_MANY', formState: { [path]: { ...campo, value: enviar } } })
    }
  }, [campos, campo, dispatchFields, enviar, path, valor])

  // El error del campo se borra al seguir escribiendo; el aviso se queda hasta volver a cargar.
  const [choque, setChoque] = useState(false)
  const rechazada = campo?.valid === false
  const recargada = !valor.includes('/')
  if (rechazada !== choque && (rechazada || recargada)) setChoque(rechazada)

  if (!choque) return null
  return (
    <div className="aviso-de-choque" role="alert">
      <p>
        Alguien ha cambiado esto después de que lo abrieras, o lo has cambiado tú en otra pestaña.
      </p>
      <p>
        Lo último que has escrito sigue aquí, pero no se ha guardado. Cópialo antes de volver a
        cargar la página.
      </p>
      <Button buttonStyle="secondary" margin={false} onClick={() => window.location.reload()}>
        Volver a cargar la página
      </Button>
    </div>
  )
}
