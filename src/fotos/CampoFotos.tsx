'use client'

import { FieldLabel, UploadField, useFormFields } from '@payloadcms/ui'
import type { UploadFieldClientProps } from 'payload'
import { useState } from 'react'

import { comoLista, SubirFotos } from './SubirFotos'

// Payload pinta las tarjetas con una consulta que no cancela, y al tocar una guarda lo que hay pintado:
// una respuesta atrasada devolvía a la noticia la foto quitada. Otra key la descarta. Al añadir no se
// cambia, porque cerraría la ficha de foto que esté abierta.
export function CampoFotos(props: UploadFieldClientProps) {
  const { field, path } = props
  const fotos = comoLista(useFormFields(([campos]) => campos?.[path]?.value))
  const [antes, setAntes] = useState({ fotos, clave: 0 })
  if (fotos.join() !== antes.fotos.join()) {
    const siguen = fotos.filter((id) => antes.fotos.includes(id))
    const soloAnade = siguen.join() === antes.fotos.join()
    setAntes({ fotos, clave: soloAnade ? antes.clave : antes.clave + 1 })
  }

  return (
    <>
      <FieldLabel label={field.label} path={path} required={field.required} />
      <SubirFotos {...props} />
      <UploadField key={antes.clave} {...props} field={{ ...field, label: undefined }} />
    </>
  )
}
