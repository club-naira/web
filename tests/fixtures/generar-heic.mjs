// Rehace foto.heic, una imagen sintética: mitad roja, mitad azul. Necesita ffmpeg con libx265.
import { execFileSync } from 'node:child_process'
import { writeFileSync } from 'node:fs'

const [ANCHO, ALTO] = [1600, 1200]

const hevc = execFileSync(
  'ffmpeg',
  [
    ['-v', 'error', '-f', 'lavfi', '-i', `color=red:s=${ANCHO / 2}x${ALTO}`],
    ['-f', 'lavfi', '-i', `color=blue:s=${ANCHO / 2}x${ALTO}`],
    ['-filter_complex', 'hstack,format=yuv420p', '-frames:v', '1', '-c:v', 'libx265'],
    ['-x265-params', 'log-level=error:keyint=1:info=0', '-f', 'hevc', '-'],
  ].flat(),
)

const unidades = hevc
  .toString('latin1')
  .split(/\0{0,1}\0\0\x01/)
  .filter(Boolean)
  .map((unidad) => Buffer.from(unidad, 'latin1'))
const deTipo = (...tipos) => unidades.filter((u) => tipos.includes((u[0] >> 1) & 63))
const parametros = [32, 33, 34].map((tipo) => [tipo, deTipo(tipo)[0]])
const imagen = unidades.filter((u) => ((u[0] >> 1) & 63) < 32)

const u8 = (...n) => Buffer.from(n)
const u16 = (n) => u8(n >> 8, n & 255)
const u32 = (n) => Buffer.concat([u16(n >>> 16), u16(n & 65535)])
const caja = (tipo, ...partes) => {
  const cuerpo = Buffer.concat(partes.map((p) => (typeof p === 'string' ? Buffer.from(p) : p)))
  return Buffer.concat([u32(cuerpo.length + 8), Buffer.from(tipo), cuerpo])
}
const completa = (tipo, version, ...partes) => caja(tipo, u32(version * 2 ** 24), ...partes)

const sps = Buffer.from(deTipo(33)[0].toString('latin1').replaceAll('\0\0\x03', '\0\0'), 'latin1')
const hvcC = caja(
  'hvcC',
  u8(1),
  sps.subarray(3, 15),
  u8(0xf0, 0, 0xfc, 0xfd, 0xf8, 0xf8, 0, 0, 0x0f, parametros.length),
  ...parametros.flatMap(([tipo, u]) => [u8(0x80 | tipo), u16(1), u16(u.length), u]),
)
const datos = Buffer.concat(imagen.flatMap((u) => [u32(u.length), u]))

const ftyp = caja('ftyp', 'heic', u32(0), 'mif1', 'heic')
const meta = (inicio) =>
  completa(
    'meta',
    0,
    completa('hdlr', 0, u32(0), 'pict', Buffer.alloc(13)),
    completa('pitm', 0, u16(1)),
    completa(
      'iloc',
      0,
      u8(0x44, 0),
      u16(1),
      u16(1),
      u16(0),
      u16(1),
      u32(inicio),
      u32(datos.length),
    ),
    completa('iinf', 0, u16(1), completa('infe', 2, u16(1), u16(0), 'hvc1', u8(0))),
    caja(
      'iprp',
      caja('ipco', hvcC, completa('ispe', 0, u32(ANCHO), u32(ALTO))),
      completa('ipma', 0, u32(1), u16(1), u8(2, 0x81, 2)),
    ),
  )
const inicio = ftyp.length + meta(0).length + 8
writeFileSync(
  new URL('foto.heic', import.meta.url),
  Buffer.concat([ftyp, meta(inicio), caja('mdat', datos)]),
)
