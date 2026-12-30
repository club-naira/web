import { FOTO_DE_ENTRADA, SUBIDA } from './limites'

const LADO = 2000

export class FotoNoValida extends Error {}

const esHeic = async (file: File) => /^ftyp(hei|hev|mif1|msf1)/.test(await file.slice(4, 12).text())

async function abrir(file: File): Promise<ImageBitmap> {
  try {
    return await createImageBitmap(file, { imageOrientation: 'from-image' })
  } catch {
    if (!(await esHeic(file))) {
      throw new FotoNoValida('Este archivo no se puede abrir como foto')
    }
  }
  const { heicTo } = await import('heic-to')
  return heicTo({ blob: file, type: 'bitmap' })
}

export async function reducirFoto(file: File): Promise<File> {
  if (file.size > FOTO_DE_ENTRADA) {
    throw new FotoNoValida('Esta foto pesa demasiado (máximo 25 MB)')
  }
  const imagen = await abrir(file)
  const lienzo = document.createElement('canvas')
  try {
    const escala = Math.min(1, LADO / Math.max(imagen.width, imagen.height))
    lienzo.width = Math.max(1, Math.round(imagen.width * escala))
    lienzo.height = Math.max(1, Math.round(imagen.height * escala))
    const pincel = lienzo.getContext('2d')
    if (!pincel) throw new Error('Sin lienzo')
    // JPEG no tiene transparencia: sin fondo, saldría negra.
    pincel.fillStyle = '#fff'
    pincel.fillRect(0, 0, lienzo.width, lienzo.height)
    pincel.imageSmoothingQuality = 'high'
    pincel.drawImage(imagen, 0, 0, lienzo.width, lienzo.height)

    const enJpeg = async (calidad: number) => {
      const blob = await new Promise<Blob | null>((resolve) =>
        lienzo.toBlob(resolve, 'image/jpeg', calidad),
      )
      if (!blob) throw new Error('Sin memoria')
      return blob
    }
    let blob = await enJpeg(0.9)
    if (blob.size > SUBIDA) blob = await enJpeg(0.75)
    return new File([blob], 'foto.jpg', { type: 'image/jpeg' })
  } finally {
    // Safari tarda en soltar la memoria de los lienzos si no se vacían.
    lienzo.width = 0
    imagen.close()
  }
}
