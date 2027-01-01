import { mkdir, mkdtemp, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import path from 'node:path'

import { foto } from './imagenes'

const SUBIDAS = 'https://clubnaira.es/wp-content/uploads/2026/01'

const miniatura = (nombre: string) =>
  `<dl class='gallery-item'><dt class='gallery-icon'><a data-caption="a > b" href='${SUBIDAS}/${nombre}.jpg'><img width="150" src="${SUBIDAS}/${nombre}-150x113.jpg" alt="" srcset="${SUBIDAS}/${nombre}-300x225.jpg 300w" /></a></dt></dl>`

const galeria = (...nombres: string[]) =>
  `<style type='text/css'>#gallery-1 { margin: auto; } </style>
   <div id='gallery-1' class='gallery'>${nombres.map(miniatura).join('<br style="clear: both" />')}</div>`

const entrada = (
  id: number,
  slug: string,
  titulo: string,
  html: string,
  mas: { date?: string; date_gmt?: string; featured_media?: number; link?: string } = {},
) => ({
  id,
  slug,
  link: `https://clubnaira.es/${slug}/`,
  date: '2026-02-10T13:00:00',
  date_gmt: '2026-02-10T12:00:00',
  title: { rendered: titulo },
  content: { rendered: html },
  featured_media: 0,
  ...mas,
})

const medio = (id: number, nombre: string, link = nombre.toLowerCase()) => ({
  id,
  link: `https://clubnaira.es/${link}/`,
  source_url: `${SUBIDAS}/${nombre}`,
})

const noticias = [
  entrada(
    101,
    'excursion-inventada-3',
    'Excursi&#243;n &#8211; inventada',
    `<p style="color: red">El <strong>sábado&nbsp;</strong>fuimos<br />
     <span class="il">al monte</span> &amp; volvimos.</p>
     <p>&nbsp;</p><div dir="auto"></div>
     <h2><strong>Lo mejor</strong></h2>
     <ul><li>Cantar</li><li>La <a href="https://clubnaira.es/taller-inventado/" target="_blank">otra noticia</a></li></ul>
     [vc_row width=&#187;1/2&#8243;]Texto suelto[/vc_row]
     <p><a href="https://www.example.com/a?b=1&amp;c=2">Fuera</a>, <a href="https://clubnaira.es//wp-content/uploads/2026/01/bases.pdf">las bases</a></p>
     <iframe src="https://www.youtube.com/embed/abcDEF12345?feature=oembed"></iframe>
     <script>alert("no")</script>
     ${galeria('primera', 'segunda', 'tercera', 'segunda')}`,
    // En Canarias todavía es día 14.
    { date: '2026-01-15T00:30:00', date_gmt: '2026-01-14T23:30:00', featured_media: 12 },
  ),
  entrada(
    102,
    'taller-inventado',
    'Taller inventado',
    `<div dir="auto">Hicimos un taller.</div>
     <iframe src="//www.youtube.com/embed/abcDEF12345"></iframe>
     <iframe src="https://www.youtube.com/embed/zyxWVU98765"></iframe>
     <iframe src="https://juegos.example.com/test"></iframe>
     ${galeria('no-esta', 'rota', 'cuarta')}`,
    { date: '2026-07-01T18:00:00', date_gmt: '2026-07-01T17:00:00', featured_media: 14 },
  ),
  // Con el número de una noticia real cuya dirección no se puede escribir.
  entrada(6186, 'sin-fotos', 'Sin fotos', '<p>Solo texto.</p>'),
  entrada(104, 'noticia-vieja', 'Noticia vieja', `<p>De antes.</p>${galeria('vieja')}`, {
    date: '2025-01-01T00:59:00',
    date_gmt: '2024-12-31T23:59:00',
  }),
  // WordPress deja que una noticia y una página compartan dirección: gana la página.
  entrada(105, 'contacto', 'Contacto', '<p>Viejo</p>', { date_gmt: '2011-01-01T10:00:00' }),
]

const paginas = [
  entrada(201, 'inicio', 'Inicio', '<p>Portada</p>', { link: 'https://clubnaira.es/' }),
  entrada(
    202,
    'quienes-somos',
    'Quiénes somos',
    `<p><h4>QUIÉNES SOMOS</h4><p>Un club.</p></p><img src="${SUBIDAS}/quinta.jpg" />`,
  ),
  entrada(
    203,
    'organizacion',
    'Organización',
    `<p>[custom_headline type=&#187;center&#187;]Organización[/custom_headline][text_output]</p>
     <p><strong>1. El grupo.</strong> Cuida las plantas.</p>
     <p>[/text_output][icon_list][icon_list_item]<strong>Directora:</strong> Persona Inventada[/icon_list_item][/icon_list]</p>`,
  ),
  entrada(
    204,
    'voluntariado',
    'Voluntariado',
    `<p>Ayudamos.</p><div class="fusion-blog-shortcode x"><div><h3>enero 2024</h3><article><img src="${SUBIDAS}/vieja.jpg" />Otra cosa</article></div></div><p>Siempre.</p>`,
  ),
  entrada(205, 'politica-de-privacidad', 'Política de Privacidad', '<p>Lo legal.</p>'),
  entrada(206, 'primaria', 'Primaria', '<h4>PRIMARIA</h4><p>Los lunes de 9.15 a 9.45.</p>'),
  entrada(
    207,
    'hazte-socia',
    'Hazte socia',
    `<noscript>Aviso</noscript><script>{"default":"<ul><li>La cuota es de 1\\u20ac<\\/li><\\/ul>"}</script>`,
  ),
  entrada(
    208,
    'contacto-donde-estamos',
    'Contacto',
    `<p><a href="https://clubnaira.es//wp-content/uploads/2026/01/protocolo-inventado.docx">Protocolo</a></p>`,
  ),
]

const medios = [
  medio(11, 'primera-scaled.jpg', 'excursion-inventada-3/primera'),
  medio(12, 'segunda.jpg', 'excursion-inventada-3/attachment/segunda'),
  medio(13, 'tercera.jpg', 'tercera'),
  medio(14, 'portada-e1740000000000.jpg', 'noticias/portada'),
]

// El ancho de cada foto sirve para saber cuál es.
export const ANCHOS = {
  primera: 1100,
  segunda: 1200,
  tercera: 1300,
  cuarta: 1400,
  quinta: 1500,
  portada: 1600,
}

export async function copiaInventada(): Promise<string> {
  const carpeta = await mkdtemp(path.join(tmpdir(), 'naira-web-antigua-'))
  const archivos = path.join(carpeta, 'archivos/2026/01')
  await mkdir(archivos, { recursive: true })
  await mkdir(path.join(carpeta, 'datos'))
  const guardar = async (nombre: string, ancho: number) =>
    writeFile(path.join(archivos, nombre), await foto(ancho, 900))
  await guardar('primera-scaled.jpg', ANCHOS.primera)
  await guardar('primera-150x113.jpg', 150)
  await guardar('segunda.jpg', ANCHOS.segunda)
  await guardar('tercera.jpg', ANCHOS.tercera)
  await guardar('tercera-rotated.jpg', 300)
  await guardar('cuarta.jpg', ANCHOS.cuarta)
  await guardar('quinta.jpg', ANCHOS.quinta)
  await guardar('portada-e1740000000000.jpg', ANCHOS.portada)
  await guardar('portada.jpg', 1900)
  await guardar('vieja.jpg', 1000)
  await writeFile(path.join(archivos, 'rota.jpg'), (await foto(1000, 900)).subarray(0, 300))
  for (const [nombre, datos] of Object.entries({
    posts: noticias,
    pages: paginas,
    media: medios,
  })) {
    await writeFile(path.join(carpeta, 'datos', `${nombre}.json`), JSON.stringify(datos))
  }
  return carpeta
}
