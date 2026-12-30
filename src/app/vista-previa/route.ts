import config from '@payload-config'
import { draftMode } from 'next/headers'
import { redirect } from 'next/navigation'
import { getPayload } from 'payload'

import { RUTAS_CON_VISTA_PREVIA } from '@/web/vistaPrevia'

export async function GET(request: Request) {
  const parametros = new URL(request.url).searchParams
  const borrador = await draftMode()
  if (parametros.has('salir')) {
    borrador.disable()
    redirect('/')
  }

  const payload = await getPayload({ config })
  const { user } = await payload.auth({ headers: request.headers })
  const coleccion = parametros.get('coleccion') as keyof typeof RUTAS_CON_VISTA_PREVIA
  const id = Number(parametros.get('id'))
  const noEncontrado = (texto: string) => new Response(texto, { status: 404 })
  if (!user || !Object.hasOwn(RUTAS_CON_VISTA_PREVIA, coleccion) || !Number.isSafeInteger(id)) {
    return noEncontrado('No encontrado')
  }
  const ficha = await payload.findByID({
    collection: coleccion,
    id,
    draft: true,
    depth: 0,
    overrideAccess: false,
    user,
    disableErrors: true,
  })
  if (!ficha?.slug) {
    return noEncontrado('Ponle un título, espera a que se guarde y vuelve a la vista previa.')
  }

  borrador.enable()
  redirect(`${RUTAS_CON_VISTA_PREVIA[coleccion]}/${encodeURIComponent(ficha.slug)}`)
}
