'use client'

import { unstable_isUnrecognizedActionError as esDeOtraVersion } from 'next/navigation'
import {
  type ComponentProps,
  type FormEvent,
  type ReactNode,
  type Ref,
  useActionState,
  useEffect,
  useRef,
  useState,
  useTransition,
} from 'react'

import { AUTORIZACIONES, type CampoSolicitud, ETIQUETAS } from '@/solicitudes/validar'

import { enviar, enviarSinJavaScript, type Estado } from './enviar'

const AVISOS = {
  limite:
    'Ahora mismo no podemos recibir más solicitudes. Lo que has escrito sigue aquí: vuelve a intentarlo dentro de una hora.',
  cerrado: 'Ahora mismo no se pueden enviar solicitudes desde la web.',
  fallo: 'No hemos podido enviar la solicitud. Lo que has escrito sigue aquí: vuelve a intentarlo.',
  sinRespuesta:
    'No sabemos si la solicitud ha llegado. Lo que has escrito sigue aquí. Envíala otra vez sin cambiar nada: si ya había llegado, no se guardará dos veces.',
  desactualizado:
    'La web se ha actualizado y este formulario ya no se puede enviar. Primero copia lo que has escrito. Después vuelve a cargar la página y rellénalo de nuevo.',
}

export function Formulario({ idEnvio, telefono }: { idEnvio: string; telefono?: ReactNode }) {
  const [sinJavaScript, accion] = useActionState<Estado, FormData>(enviarSinJavaScript, {})
  const [estado, setEstado] = useState(sinJavaScript)
  const [visita, setVisita] = useState(idEnvio)
  const [enviando, empezar] = useTransition()
  const enCurso = useRef(false)
  const foco = useRef<HTMLElement>(null)

  // Pulsar «Hazte socia» en el menú tras enviar una es una visita nueva, pero React conserva el estado.
  if (visita !== idEnvio) {
    setVisita(idEnvio)
    if (estado.resultado === 'recibida') setEstado({})
  }

  useEffect(() => {
    if (estado !== sinJavaScript) foco.current?.focus()
  }, [estado, sinJavaScript])

  // Con `action`, React vaciaría el formulario al terminar; así no toca lo escrito.
  function alEnviar(evento: FormEvent<HTMLFormElement>) {
    evento.preventDefault()
    if (enCurso.current) return
    enCurso.current = true
    const datos = new FormData(evento.currentTarget)
    empezar(async () => {
      const nuevo = await enviar(datos).catch((error): Estado => ({
        resultado: esDeOtraVersion(error) ? 'desactualizado' : 'sinRespuesta',
      }))
      enCurso.current = false
      setEstado((previo) => ({ ...nuevo, valores: previo.valores, idEnvio: previo.idEnvio }))
    })
  }

  const { resultado, errores = {}, valores = {} } = estado

  if (resultado === 'recibida') {
    return (
      <div className="aviso" role="status">
        <h2 ref={foco as Ref<HTMLHeadingElement>} tabIndex={-1} autoFocus>
          Hemos recibido la solicitud
        </h2>
        <p>Gracias. No hace falta que la envíes otra vez.</p>
      </div>
    )
  }

  const primero = Object.keys(errores)[0]
  const enfocar = (campo: CampoSolicitud) =>
    campo === primero ? { ref: foco as Ref<HTMLInputElement>, autoFocus: true } : {}
  const describir = (campo: CampoSolicitud) =>
    errores[campo] ? { 'aria-invalid': true, 'aria-describedby': `${campo}-error` } : {}
  const error = (campo: CampoSolicitud) =>
    errores[campo] && (
      <p className="error" id={`${campo}-error`}>
        {errores[campo]}
      </p>
    )

  const dato = (campo: keyof typeof ETIQUETAS, atributos: ComponentProps<'input'>) => (
    <div className="campo">
      <label htmlFor={campo}>
        {ETIQUETAS[campo]}
        {atributos.required === false && ' (opcional)'}
      </label>
      {error(campo)}
      <input
        id={campo}
        name={campo}
        required
        defaultValue={valores[campo]}
        {...atributos}
        {...describir(campo)}
        {...enfocar(campo)}
      />
    </div>
  )

  const casilla = (campo: 'privacidad' | 'actividades' | 'informacion', required = true) => (
    <div className="campo">
      {error(campo)}
      <label className="opcion">
        <input
          type="checkbox"
          name={campo}
          required={required}
          defaultChecked={valores[campo] === 'on'}
          {...describir(campo)}
          {...enfocar(campo)}
        />
        <span>
          {AUTORIZACIONES[campo]}
          {!required && ' (opcional)'}
        </span>
      </label>
    </div>
  )

  return (
    <form action={accion} onSubmit={alEnviar} noValidate>
      <h2>Solicitud</h2>
      <p>Hay que rellenarlo todo, salvo lo que pone «opcional».</p>
      <input type="hidden" name="idEnvio" value={estado.idEnvio ?? idEnvio} autoComplete="off" />
      <div className="trampa">
        <label htmlFor="sitioWeb">Deja este campo vacío</label>
        <input id="sitioWeb" name="sitioWeb" autoComplete="off" tabIndex={-1} />
      </div>

      <fieldset>
        <legend>Socia</legend>
        {dato('nombre', { autoComplete: 'off', autoCapitalize: 'words' })}
        {dato('fechaNacimiento', { type: 'date', autoComplete: 'off' })}
        {dato('correo', { type: 'email', autoComplete: 'off', required: false })}
        {dato('direccion', { autoComplete: 'address-line1' })}
        {dato('codigoPostal', { autoComplete: 'postal-code', inputMode: 'numeric' })}
        {dato('localidad', { autoComplete: 'address-level2' })}
      </fieldset>

      <fieldset>
        <legend>Padre, madre o tutor</legend>
        {dato('tutorNombre', { autoComplete: 'name', autoCapitalize: 'words' })}
        {dato('tutorCorreo', { type: 'email', autoComplete: 'email' })}
        {dato('tutorTelefono', { type: 'tel', autoComplete: 'tel' })}
      </fieldset>

      <fieldset>
        <legend>Cuota</legend>
        {dato('iban', { autoComplete: 'off', autoCapitalize: 'characters', spellCheck: false })}
      </fieldset>

      <fieldset>
        <legend>Autorizaciones</legend>
        {casilla('privacidad')}
        <p>
          <a href="/privacidad" target="_blank">
            Leer la Política de Privacidad (se abre en otra pestaña)
          </a>
        </p>
        {casilla('actividades')}
        <fieldset
          className="campo pregunta"
          role="radiogroup"
          aria-required
          {...describir('usoImagenes')}
        >
          <legend>{AUTORIZACIONES.usoImagenes}</legend>
          {error('usoImagenes')}
          {(['si', 'no'] as const).map((valor) => (
            <label className="opcion" key={valor}>
              <input
                type="radio"
                name="usoImagenes"
                value={valor}
                required
                defaultChecked={valores.usoImagenes === valor}
                {...(valor === 'si' && enfocar('usoImagenes'))}
              />
              <span>{valor === 'si' ? 'Sí' : 'No'}</span>
            </label>
          ))}
        </fieldset>
        {casilla('informacion', false)}
      </fieldset>

      {resultado && (
        <p className="aviso" ref={foco as Ref<HTMLParagraphElement>} tabIndex={-1} autoFocus>
          {AVISOS[resultado]}
          {telefono && <> También puedes llamarnos al {telefono}.</>}
        </p>
      )}
      <button type="submit" aria-disabled={enviando}>
        {enviando ? 'Enviando…' : 'Enviar la solicitud'}
      </button>
    </form>
  )
}
