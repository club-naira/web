'use client'

import {
  BulkUploadProvider,
  FieldLabel,
  UploadInput,
  useConfig,
  useField,
  useModal,
} from '@payloadcms/ui'
import type { CollectionSlug, UploadFieldClientProps } from 'payload'
import { type ReactNode, useLayoutEffect, useMemo, useRef, useState } from 'react'

import { type ArchivosPuestos, comoLista, sonIguales, useArchivosPuestos } from './archivosPuestos'

type Props = UploadFieldClientProps & { subida?: (archivos: ArchivosPuestos) => ReactNode }

// Payload pinta las tarjetas con consultas que no cancela y guarda lo que hay pintado: una respuesta
// atrasada devolvía al campo lo que se había quitado. Aquí cada UploadInput trabaja con una sola lista:
// si cambia, se pone otro y se ignora lo que diga el anterior. Con un cajón abierto se espera a que se
// cierre, porque cambiarlo lo quitaría de golpe, perdería lo escrito y dejaría la página bloqueada.
export function CampoArchivos({ field, path: ruta, readOnly, subida }: Props) {
  const { admin, hasMany, label, localized, maxRows, relationTo, required } = field
  const { config } = useConfig()
  const { modalState } = useModal()
  const { disabled, filterOptions, path, showError } = useField({ potentiallyStalePath: ruta })
  const { mostrado, puestos, poner } = useArchivosPuestos(path)

  const abiertos = Object.keys(modalState).filter((slug) => modalState[slug].isOpen)
  // La propia ficha puede estar dentro de un cajón: la actividad destacada, desde Portada.
  const [deFuera] = useState(abiertos)
  const hayCajon = abiertos.some((slug) => !deFuera.includes(slug))

  const [vista, setVista] = useState({ valor: mostrado, clave: 0 })
  // Si llega la misma lista no se cambia de campo, pero se vuelven a pedir las tarjetas: pudo fallar.
  if (!hayCajon && mostrado !== vista.valor) {
    const clave = vista.clave + (sonIguales(mostrado, vista.valor) ? 0 : 1)
    setVista({ valor: mostrado, clave })
  }
  const vigente = useRef(vista.clave)
  const caja = useRef<HTMLDivElement>(null)
  const porLaPersona = useRef(false)
  useLayoutEffect(() => {
    vigente.current = vista.clave
    // Con el campo anterior desaparece el botón que tenía el foco.
    if (porLaPersona.current && document.activeElement === document.body) {
      caja.current?.focus({ preventScroll: true })
    }
    porLaPersona.current = false
  }, [vista.clave])

  const alCambiar = (nuevo: unknown) => {
    if (vista.clave !== vigente.current) return
    porLaPersona.current = true
    if (!hasMany || sonIguales(puestos(), vista.valor)) return poner(nuevo)
    // La lista ha cambiado con el cajón abierto: de lo elegido en él, solo se añade lo nuevo.
    const base = [...comoLista(vista.valor), ...puestos()]
    const elegidos = comoLista(nuevo).filter((id) => !base.includes(id))
    if (elegidos.length) poner([...puestos(), ...elegidos])
  }

  const valor = useMemo(
    () =>
      hasMany
        ? comoLista(vista.valor).map((value) => ({
            relationTo: relationTo as CollectionSlug,
            value,
          }))
        : (vista.valor as number | undefined),
    [hasMany, relationTo, vista.valor],
  )

  return (
    <>
      <FieldLabel label={label} localized={localized} path={path} required={required} />
      {/* Mientras se guarda también está `disabled`: quitarlo entonces cortaría las subidas. */}
      {!readOnly && subida?.({ puestos, poner })}
      <div
        ref={caja}
        tabIndex={-1}
        role="group"
        aria-label={typeof label === 'string' ? label : undefined}
      >
        <BulkUploadProvider drawerSlugPrefix={path}>
          <UploadInput
            key={vista.clave}
            allowCreate={admin?.allowCreate !== false}
            api={config.routes.api}
            description={admin?.description}
            filterOptions={filterOptions}
            hasMany={hasMany}
            isSortable={admin?.isSortable}
            maxRows={maxRows}
            onChange={alCambiar}
            path={path}
            readOnly={readOnly || disabled}
            relationTo={relationTo}
            required={required}
            serverURL={config.serverURL}
            showError={showError}
            value={valor}
          />
        </BulkUploadProvider>
      </div>
    </>
  )
}
