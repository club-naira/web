import sharp, { type Sharp } from 'sharp'

const mitades = (ancho: number, alto: number) =>
  sharp({ create: { width: ancho, height: alto, channels: 3, background: 'blue' } }).composite([
    {
      input: { create: { width: ancho / 2, height: alto, channels: 3, background: 'red' } },
      left: 0,
      top: 0,
    },
  ])

export const foto = (ancho: number, alto: number) => mitades(ancho, alto).jpeg().toBuffer()

const conDatosOcultos = (imagen: Sharp) =>
  imagen
    .withExif({
      IFD0: { Artist: 'MARCA-OCULTA' },
      IFD3: {
        GPSLatitudeRef: 'N',
        GPSLatitude: '28/1 7/1 0/1',
        GPSLongitudeRef: 'W',
        GPSLongitude: '15/1 26/1 0/1',
      },
    })
    .withXmp('<x:xmpmeta xmlns:x="adobe:ns:meta/">MARCA-OCULTA</x:xmpmeta>')

export const fotoConGps = (formato: 'jpeg' | 'png' | 'webp' = 'jpeg') =>
  conDatosOcultos(mitades(1200, 900)).toFormat(formato).toBuffer()

export const fotoGirada = () =>
  mitades(1200, 900).withMetadata({ orientation: 6 }).jpeg().toBuffer()

export async function fotoDeDoceMegas() {
  const ruido = { type: 'gaussian', mean: 128, sigma: 60 } as const
  return sharp({
    create: { width: 4000, height: 3000, channels: 3, background: 'white', noise: ruido },
  })
    .jpeg({ quality: 90, chromaSubsampling: '4:4:4' })
    .toBuffer()
}

export const pdf = () =>
  Buffer.from('%PDF-1.4\n1 0 obj<<>>endobj\nxref\ntrailer<<>>\nstartxref\n0\n%%EOF\n')

export async function color(imagen: Buffer, x: number, y: number) {
  const { data, info } = await sharp(imagen).raw().toBuffer({ resolveWithObject: true })
  const [rojo, , azul] = data.subarray((y * info.width + x) * info.channels)
  return rojo > azul ? 'rojo' : 'azul'
}
