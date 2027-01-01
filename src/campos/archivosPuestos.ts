'use client'

import { useForm, useFormFields } from '@payloadcms/ui'
import { useLayoutEffect, useRef, useState } from 'react'

export const comoLista = (valor: unknown) => [valor ?? []].flat() as number[]

export const sonIguales = (uno: unknown, otro: unknown) =>
  comoLista(uno).join() === comoLista(otro).join()

export type ArchivosPuestos = Omit<ReturnType<typeof useArchivosPuestos>, 'mostrado'>

// Si se escribe en otro campo, Payload deja que la respuesta de un autoguardado anterior pise este.
// La última lista que dejó la persona se repone una sola vez, por si el servidor ha quitado un archivo borrado.
// `mostrado` se salta la lista pisada.
export function useArchivosPuestos(path: string) {
  const { dispatchFields, getField, getFields, setModified } = useForm()
  const campo = useFormFields(([campos]) => campos?.[path])
  const anterior = useRef(campo)
  const sinConfirmar = useRef<{ valor: unknown }>(null)
  const [mostrado, setMostrado] = useState(campo?.value)

  const poner = (valor: unknown) => {
    // setValue desprotegería lo que se está escribiendo en los demás campos.
    dispatchFields({
      type: 'UPDATE_MANY',
      formState: { [path]: { ...getField(path), value: valor, isModified: true } },
    })
    setModified(true)
  }

  const reponerSiSePisa = () => {
    const antes = anterior.current
    anterior.current = campo
    const delServidor = campo?.initialValue !== antes?.initialValue || !campo?.isModified
    if (!delServidor) {
      if (campo?.value !== antes?.value) sinConfirmar.current = { valor: campo?.value }
      return false
    }
    if (campo?.value === antes?.value && campo?.initialValue === antes?.initialValue) return false
    const pendiente = sinConfirmar.current
    sinConfirmar.current = null
    if (!pendiente || sonIguales(pendiente.valor, campo?.value)) return false
    // Al recargar la ficha o volver a lo publicado ningún campo queda marcado: ahí manda el servidor.
    if (!Object.values(getFields()).some(({ isModified }) => isModified)) return false
    anterior.current = { ...campo, value: pendiente.valor }
    poner(pendiente.valor)
    return true
  }

  // Tiene que decidirse tras cada cambio y antes de pintar.
  // eslint-disable-next-line react-hooks/exhaustive-deps, react-hooks/set-state-in-effect
  useLayoutEffect(() => void (reponerSiSePisa() || setMostrado(campo?.value)))

  return { mostrado, puestos: () => comoLista(getField(path)?.value), poner }
}
