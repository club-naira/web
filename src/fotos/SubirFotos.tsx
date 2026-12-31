'use client'

import { Button, useConfig, useForm, useFormFields, useListDrawerContext } from '@payloadcms/ui'
import { useRouter } from 'next/navigation'
import type { UploadFieldClientProps } from 'payload'
import {
  type ChangeEvent,
  type MouseEvent,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
} from 'react'

import { intercalar } from './intercalar'
import { FotoNoValida, reducirFoto } from './reducir'

const A_LA_VEZ = 3
const ESPERA_MAXIMA = 120_000
const NO_SALIR =
  'Todavía se están subiendo fotos. Si sigues ahora, las que falten no se añadirán. ¿Seguir de todos modos?'

const ESTADOS = {
  espera: 'En espera',
  subiendo: 'Subiendo…',
  subida: '✓ Subida',
  fallo: 'No se ha podido subir. Comprueba la conexión y pulsa «Reintentar».',
  descartada: 'No se puede subir',
}

type Fila = {
  clave: number
  lote: number
  archivo: File
  estado: keyof typeof ESTADOS
  mensaje?: string
}
type Subida = { clave: number; lote: number; id: number; entregada: boolean }
type Entrega = { orden: number[]; nuevas: number[] }

class RespuestaConError extends Error {}

async function subirFoto(api: string, foto: File): Promise<number> {
  const cuerpo = new FormData()
  cuerpo.append('_payload', '{}')
  cuerpo.append('file', foto)
  const respuesta = await fetch(`${api}/fotos?depth=0`, {
    method: 'POST',
    body: cuerpo,
    signal: AbortSignal.timeout(ESPERA_MAXIMA),
  })
  if (respuesta.status === 401 || respuesta.status === 403) {
    throw new RespuestaConError(
      'Tu sesión ha caducado. Entra otra vez en otra pestaña y pulsa «Reintentar».',
    )
  }
  if (!respuesta.ok) throw new Error(String(respuesta.status))
  return (await respuesta.json()).doc.id
}

type Props = {
  texto: string
  multiple: boolean
  caben: () => number
  alSubir: (entregas: Entrega[]) => void
}

function Subidor({ texto, multiple, caben, alSubir }: Props) {
  const { config } = useConfig()
  const entrada = useRef<HTMLInputElement>(null)
  const [filas, setFilas] = useState<Fila[]>([])
  const [aviso, setAviso] = useState('')
  const cola = useRef<Fila[]>([])
  const activas = useRef(0)
  const siguiente = useRef(0)
  const subidas = useRef<Subida[]>([])
  const reduccion = useRef<Promise<unknown>>(Promise.resolve())

  const cuantas = (...estados: Fila['estado'][]) =>
    filas.filter(({ estado }) => estados.includes(estado)).length
  const enMarcha = cuantas('espera', 'subiendo')
  const huecos = () =>
    Math.max(0, caben() - enMarcha - subidas.current.filter(({ entregada }) => !entregada).length)

  useEffect(() => {
    if (!enMarcha) return
    const alCerrar = (evento: BeforeUnloadEvent) => evento.preventDefault()
    const alPulsar = (evento: globalThis.MouseEvent) => {
      const destino = (evento.target as Element).closest('a[href], #action-save')
      if (!destino || destino.getAttribute('target') === '_blank') return
      if (evento.ctrlKey || evento.metaKey || window.confirm(NO_SALIR)) return
      evento.preventDefault()
      evento.stopPropagation()
    }
    window.addEventListener('beforeunload', alCerrar)
    document.addEventListener('click', alPulsar, true)
    return () => {
      window.removeEventListener('beforeunload', alCerrar)
      document.removeEventListener('click', alPulsar, true)
    }
  }, [enMarcha])

  const cambiar = (clave: number, cambio: Partial<Fila>) =>
    setFilas((antes) => antes.map((f) => (f.clave === clave ? { ...f, ...cambio } : f)))

  // De una en una: tres fotos de móvil abiertas a la vez pueden agotar la memoria.
  const reducirPorTurno = (archivo: File) => {
    const reducida = reduccion.current.then(() => reducirFoto(archivo))
    reduccion.current = reducida.catch(() => undefined)
    return reducida
  }

  async function subir({ clave, lote, archivo }: Fila) {
    cambiar(clave, { estado: 'subiendo', mensaje: undefined })
    try {
      const id = await subirFoto(config.routes.api, await reducirPorTurno(archivo))
      subidas.current.push({ clave, lote, id, entregada: false })
      cambiar(clave, { estado: 'subida' })
    } catch (error) {
      const conocido = error instanceof FotoNoValida || error instanceof RespuestaConError
      cambiar(clave, {
        estado: error instanceof FotoNoValida ? 'descartada' : 'fallo',
        mensaje: conocido ? error.message : undefined,
      })
    }
  }

  // Todas juntas al final: Payload pierde alguna si el campo cambia mientras aún carga las anteriores.
  function entregar() {
    const entregas = new Map<number, Entrega>()
    for (const subida of subidas.current.sort((a, b) => a.clave - b.clave)) {
      const entrega = entregas.get(subida.lote) ?? { orden: [], nuevas: [] }
      entregas.set(subida.lote, entrega)
      entrega.orden.push(subida.id)
      if (!subida.entregada) entrega.nuevas.push(subida.id)
      subida.entregada = true
    }
    const conNuevas = [...entregas.values()].filter(({ nuevas }) => nuevas.length)
    if (conNuevas.length) alSubir(conNuevas)
  }

  function avanzar() {
    while (activas.current < A_LA_VEZ && cola.current.length) {
      activas.current++
      void subir(cola.current.shift()!).finally(() => {
        activas.current--
        if (activas.current || cola.current.length) avanzar()
        else entregar()
      })
    }
  }

  function alElegir(evento: ChangeEvent<HTMLInputElement>) {
    const elegidas = [...(evento.target.files ?? [])]
    evento.target.value = ''
    if (!elegidas.length) return
    const sitio = huecos()
    const fuera = elegidas.length - sitio
    setAviso(
      fuera > 0
        ? `No caben más fotos aquí: ${fuera === 1 ? 'la última que elegiste no se ha añadido' : `las ${fuera} últimas que elegiste no se han añadido`}.`
        : '',
    )
    const lote = siguiente.current
    const nuevas = elegidas.slice(0, sitio).map<Fila>((archivo) => ({
      clave: siguiente.current++,
      lote,
      archivo,
      estado: 'espera',
    }))
    setFilas((antes) => [
      ...antes.filter(({ estado }) => estado !== 'subida' && estado !== 'descartada'),
      ...nuevas,
    ])
    cola.current.push(...nuevas)
    avanzar()
  }

  function reintentar(evento: MouseEvent, fila: Fila) {
    if (!huecos()) {
      setAviso('No caben más fotos aquí. Quita alguna antes de reintentar.')
      return
    }
    setAviso('')
    evento.currentTarget.closest('li')?.focus()
    cambiar(fila.clave, { estado: 'espera', mensaje: undefined })
    cola.current.push(fila)
    avanzar()
  }

  const listas = cuantas('subida')
  const fallidas = cuantas('fallo', 'descartada')
  const resumen = enMarcha
    ? 'Subiendo fotos. Espera a que terminen antes de publicar o de salir de esta página.'
    : [
        listas > 0 && (listas === 1 ? '1 foto subida.' : `${listas} fotos subidas.`),
        fallidas > 0 && (fallidas === 1 ? '1 foto sin subir.' : `${fallidas} fotos sin subir.`),
      ]
        .filter(Boolean)
        .join(' ')

  return (
    <div className="subir-fotos">
      <input
        ref={entrada}
        type="file"
        hidden
        multiple={multiple}
        accept="image/*,.heic,.heif"
        aria-label={texto}
        onChange={alElegir}
      />
      <Button margin={false} onClick={() => entrada.current?.click()}>
        {texto}
      </Button>
      <p className="subir-fotos__ayuda">
        {multiple && 'Puedes elegir varias a la vez. '}
        Sirven tal como salen del móvil, hasta 25 MB cada una.
      </p>
      <p role="status" className="subir-fotos__resumen">
        {[aviso, resumen].filter(Boolean).join(' ')}
      </p>
      <ul className="subir-fotos__lista" aria-live="polite" aria-relevant="text">
        {filas.map((fila) => (
          <li key={fila.clave} tabIndex={-1} aria-atomic="true">
            <span className="subir-fotos__nombre">{fila.archivo.name}</span>
            <span>{fila.mensaje ?? ESTADOS[fila.estado]}</span>
            {fila.estado === 'fallo' && (
              <Button
                margin={false}
                buttonStyle="secondary"
                aria-label={`Reintentar ${fila.archivo.name}`}
                onClick={(evento: MouseEvent) => reintentar(evento, fila)}
              >
                Reintentar
              </Button>
            )}
          </li>
        ))}
      </ul>
    </div>
  )
}

export const comoLista = (valor: unknown) => [valor ?? []].flat() as number[]

// Si se escribe en otro campo, Payload deja que la respuesta de un autoguardado anterior pise este.
// La última lista que dejó la persona se repone una sola vez, por si el servidor ha quitado una foto borrada.
function useFotosPuestas(path: string) {
  const { dispatchFields, getField, getFields, setModified } = useForm()
  const campo = useFormFields(([campos]) => campos?.[path])
  const anterior = useRef(campo)
  const sinConfirmar = useRef<{ valor: unknown }>(null)

  const poner = (valor: unknown) => {
    // setValue desprotegería lo que se está escribiendo en los demás campos.
    dispatchFields({
      type: 'UPDATE_MANY',
      formState: { [path]: { ...getField(path), value: valor, isModified: true } },
    })
    setModified(true)
  }

  useLayoutEffect(() => {
    const antes = anterior.current
    anterior.current = campo
    const delServidor = campo?.initialValue !== antes?.initialValue || !campo?.isModified
    if (!delServidor) {
      if (campo?.value !== antes?.value) sinConfirmar.current = { valor: campo?.value }
      return
    }
    if (campo?.value === antes?.value && campo?.initialValue === antes?.initialValue) return
    const pendiente = sinConfirmar.current
    sinConfirmar.current = null
    if (!pendiente || comoLista(pendiente.valor).join() === comoLista(campo?.value).join()) return
    // Al recargar la ficha o volver a lo publicado ningún campo queda marcado: ahí manda el servidor.
    if (!Object.values(getFields()).some(({ isModified }) => isModified)) return
    anterior.current = { ...campo, value: pendiente.valor }
    poner(pendiente.valor)
  })

  return { puestas: () => comoLista(getField(path)?.value), poner }
}

export function SubirFotos({ field, path }: UploadFieldClientProps) {
  const { puestas, poner } = useFotosPuestas(path)
  const { hasMany = false, maxRows = Infinity } = field

  return (
    <Subidor
      texto={hasMany ? 'Añadir fotos' : 'Subir una foto'}
      multiple={hasMany}
      caben={() => (hasMany ? maxRows - puestas().length : Infinity)}
      alSubir={(entregas) =>
        poner(
          hasMany
            ? entregas.reduce(
                (lista, { orden, nuevas }) => intercalar(lista, orden, nuevas),
                puestas(),
              )
            : entregas.at(-1)!.nuevas.at(-1),
        )
      }
    />
  )
}

export function SubirFotosEnLista() {
  const router = useRouter()
  const { isInDrawer } = useListDrawerContext()
  if (isInDrawer) return null
  return (
    <Subidor
      texto="Añadir fotos"
      multiple
      caben={() => Infinity}
      alSubir={() => router.refresh()}
    />
  )
}
