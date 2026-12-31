'use client'

import { Button, useConfig, useDocumentInfo } from '@payloadcms/ui'
import { useState } from 'react'

export function VerIban() {
  const { id } = useDocumentInfo()
  const { config } = useConfig()
  const [iban, setIban] = useState('')
  const [error, setError] = useState('')

  async function pedir() {
    setError('')
    try {
      const respuesta = await fetch(`${config.routes.api}/solicitudes/${id}/iban`, {
        cache: 'no-store',
      })
      const cuerpo = await respuesta.json()
      if (respuesta.ok) setIban(cuerpo.iban)
      else setError(cuerpo.errors[0].message)
    } catch {
      setError('No se ha podido ver el IBAN. Comprueba la conexión y vuelve a intentarlo.')
    }
  }

  return (
    <div className="ver-iban">
      {!iban && (
        <Button buttonStyle="secondary" margin={false} onClick={pedir}>
          Ver IBAN
        </Button>
      )}
      <p role="status">{iban && <strong>{iban.replace(/.{4}(?=.)/g, '$& ')}</strong>}</p>
      {error && <p role="alert">{error}</p>}
    </div>
  )
}
