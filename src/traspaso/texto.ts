export type Nodo = { type: string; version: number; children?: Nodo[]; [clave: string]: unknown }

type Trozo = { texto: string; negrita: boolean; url: string | null }

const ENTIDADES: Record<string, string> = { amp: '&', lt: '<', gt: '>', quot: '"', nbsp: ' ' }

export const decodificar = (texto: string): string =>
  texto.replace(/&(?:#(\d+)|#x([\da-f]+)|(amp|lt|gt|quot|nbsp));/gi, (_, dec, hex, nombre) =>
    nombre
      ? ENTIDADES[nombre.toLowerCase()]
      : String.fromCodePoint(dec ? Number(dec) : parseInt(hex, 16)),
  )

const SIN_TEXTO = /<(script|style|noscript)\b[\s\S]*?<\/\1\s*>|<!--[\s\S]*?-->/gi
const PIEZA = /<(\/?)([a-z][a-z0-9]*)((?:"[^"]*"|'[^']*'|[^'">])*)>|[^<]+|</gi
// «[vc_row width="1/2"]» sí; «[...]» no.
const CODIGO = /\[\/?([a-z]\w*)(?:\s+\w+=[^\]]*)?\s*\/?\]/gi
const BLOQUES =
  /^(?:p|div|section|article|header|footer|h[1-6]|ul|ol|li|dl|dt|dd|blockquote|figure|figcaption|table|tr|td|th|form)$/
const INCRUSTADOS = /^(?:iframe|video|audio|object|embed|form)$/
const LISTADO = /\bfusion-blog-shortcode\b/

const atributo = (atributos: string, nombre: string) => {
  const [, doble, simple] =
    atributos.match(new RegExp(`(?:^|\\s)${nombre}\\s*=\\s*(?:"([^"]*)"|'([^']*)')`, 'i')) ?? []
  return decodificar(doble ?? simple ?? '')
}

const comun = { version: 1, direction: null, format: '', indent: 0 }

const nodoDeTexto = ({ texto, negrita }: Trozo): Nodo =>
  texto === '\n'
    ? { type: 'linebreak', version: 1 }
    : {
        type: 'text',
        version: 1,
        text: texto,
        format: negrita ? 1 : 0,
        detail: 0,
        mode: 'normal',
        style: '',
      }

function juntar(trozos: Trozo[]): Trozo[] {
  const juntos: Trozo[] = []
  for (const { texto, negrita, url } of trozos) {
    const ultimo = juntos.at(-1)
    if (texto === '\n') {
      if (!ultimo) continue
      ultimo.texto = ultimo.texto.replace(/ $/, '')
      juntos.push({ texto, negrita: false, url: null })
      continue
    }
    const pegaAlAnterior = ultimo && !/[ \n]$/.test(ultimo.texto)
    const limpio = pegaAlAnterior ? texto : texto.replace(/^ /, '')
    if (!limpio) continue
    if (ultimo && ultimo.texto !== '\n' && ultimo.negrita === negrita && ultimo.url === url) {
      ultimo.texto += limpio
    } else juntos.push({ texto: limpio, negrita, url })
  }
  while (juntos.length) {
    const ultimo = juntos.at(-1)!
    ultimo.texto = ultimo.texto.trimEnd()
    if (ultimo.texto) break
    juntos.pop()
  }
  return juntos.filter(({ texto }) => texto)
}

const enLinea = (trozos: Trozo[]): Nodo[] => {
  const nodos: Nodo[] = []
  let enlace: Nodo | undefined
  for (const trozo of trozos) {
    const nodo = nodoDeTexto(trozo)
    if (!trozo.url) {
      enlace = undefined
      nodos.push(nodo)
      continue
    }
    if ((enlace?.fields as { url: string } | undefined)?.url !== trozo.url) {
      enlace = {
        ...comun,
        type: 'link',
        version: 3,
        fields: { linkType: 'custom', url: trozo.url, newTab: false },
        children: [],
      }
      nodos.push(enlace)
    }
    enlace!.children!.push(nodo)
  }
  return nodos
}

export const parrafo = (trozos: Trozo[]): Nodo => ({
  ...comun,
  type: 'paragraph',
  textFormat: 0,
  textStyle: '',
  children: enLinea(trozos),
})

export const titular = (texto: string): Nodo => ({
  ...comun,
  type: 'heading',
  tag: 'h3',
  children: [nodoDeTexto({ texto, negrita: false, url: null })],
})

export const textoDe = (nodo: Nodo): string =>
  nodo.type === 'linebreak' ? ' ' : String(nodo.text ?? nodo.children?.map(textoDe).join('') ?? '')

export type Convertido = {
  bloques: Nodo[]
  imagenes: string[]
  videos: string[]
  quitado: string[]
}

export function aBloques(html: string, enlazar: (url: string) => string | null): Convertido {
  const bloques: Nodo[] = []
  const imagenes: string[] = []
  const videos = new Set<string>()
  const quitado = new Set<string>()
  let trozos: Trozo[] = []
  let negritas = 0
  let titulo = false
  let url: string | null = null
  let enlaceQuitado: string | null = null
  let listas: string[] = []
  let lista: Nodo | undefined
  let saltando: { etiqueta: string; abiertas: number } | undefined

  const cerrar = () => {
    const juntos = juntar(trozos)
    trozos = []
    if (!juntos.length) return
    if (titulo) {
      bloques.push(titular(juntos.map(({ texto }) => texto.replace('\n', ' ')).join('')))
    } else if (listas.length) {
      if (!lista) {
        const numerada = listas[0] === 'ol'
        lista = {
          ...comun,
          type: 'list',
          listType: numerada ? 'number' : 'bullet',
          tag: numerada ? 'ol' : 'ul',
          start: 1,
          children: [],
        }
        bloques.push(lista)
      }
      const value = lista.children!.length + 1
      lista.children!.push({ ...comun, type: 'listitem', value, children: enLinea(juntos) })
    } else bloques.push(parrafo(juntos))
  }

  for (const [pieza, cierre, nombre, atributos] of html.replace(SIN_TEXTO, ' ').matchAll(PIEZA)) {
    const etiqueta = nombre?.toLowerCase()
    if (saltando) {
      if (etiqueta === saltando.etiqueta) saltando.abiertas += cierre ? -1 : 1
      if (!saltando.abiertas) saltando = undefined
      continue
    }
    if (!etiqueta) {
      const texto = decodificar(pieza).replace(CODIGO, (_, codigo) => {
        quitado.add(`[${codigo}]`)
        return ' '
      })
      if (enlaceQuitado && texto.trim()) quitado.add(`el enlace a ${enlaceQuitado}`)
      trozos.push({ texto: texto.replace(/\s+/g, ' '), negrita: negritas > 0 && !titulo, url })
      continue
    }
    if (BLOQUES.test(etiqueta)) cerrar()
    if (!cierre && LISTADO.test(atributo(atributos, 'class'))) {
      quitado.add('un listado automático de noticias')
      saltando = { etiqueta, abiertas: 1 }
    } else if (/^h[1-6]$/.test(etiqueta)) titulo = !cierre
    else if (etiqueta === 'b' || etiqueta === 'strong') {
      negritas = Math.max(0, negritas + (cierre ? -1 : 1))
    } else if (etiqueta === 'a') {
      const href = cierre ? '' : atributo(atributos, 'href')
      url = href ? enlazar(href) : null
      enlaceQuitado = url ? null : href
    } else if (etiqueta === 'br') trozos.push({ texto: '\n', negrita: false, url: null })
    else if (etiqueta === 'ul' || etiqueta === 'ol') {
      listas = cierre ? listas.slice(0, -1) : [...listas, etiqueta]
      if (!listas.length) lista = undefined
    } else if (etiqueta === 'img') {
      const src = atributo(atributos, 'data-orig-src') || atributo(atributos, 'src')
      if (src) imagenes.push(src)
    } else if (INCRUSTADOS.test(etiqueta) && !cierre) {
      const src = atributo(atributos, 'src')
      const video = src.match(/youtube(?:-nocookie)?\.com\/embed\/([\w-]+)/)?.[1]
      if (video) videos.add(`https://www.youtube.com/watch?v=${video}`)
      else quitado.add(`${etiqueta} ${src.match(/^(?:https?:)?\/\/([^/?#]+)/)?.[1] ?? ''}`.trim())
    }
  }
  cerrar()
  return { bloques, imagenes, videos: [...videos], quitado: [...quitado] }
}
