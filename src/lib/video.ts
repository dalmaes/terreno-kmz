/** Lee ubicación y fecha de un video MP4/MOV (iPhone y Android) sin cargar el video completo. */
export interface DatosVideo {
  lat: number | null
  lon: number | null
  altitud: number | null
  fecha: Date | null
}

const VACIO: DatosVideo = { lat: null, lon: null, altitud: null, fecha: null }
const texto = (b: Uint8Array) => new TextDecoder().decode(b)
const tipo = (b: Uint8Array, p: number) => String.fromCharCode(b[p], b[p + 1], b[p + 2], b[p + 3])
const u32 = (b: Uint8Array, p: number) => ((b[p] << 24) | (b[p + 1] << 16) | (b[p + 2] << 8) | b[p + 3]) >>> 0

interface Caja { tipo: string; datos: Uint8Array }

function cajas(b: Uint8Array): Caja[] {
  const r: Caja[] = []
  for (let p = 0; p + 8 <= b.length; ) {
    let tam = u32(b, p), cab = 8
    if (tam === 1) { tam = u32(b, p + 8) * 2 ** 32 + u32(b, p + 12); cab = 16 }
    if (tam === 0) tam = b.length - p
    if (tam < cab || p + tam > b.length) break
    r.push({ tipo: tipo(b, p + 4), datos: b.subarray(p + cab, p + tam) })
    p += tam
  }
  return r
}

/** Busca la caja `moov` saltando el resto (los datos del video pesan cientos de MB). */
async function leerMoov(v: Blob): Promise<Uint8Array | null> {
  for (let p = 0; p + 8 <= v.size; ) {
    const h = new Uint8Array(await v.slice(p, p + 16).arrayBuffer())
    let tam = u32(h, 0), cab = 8
    if (tam === 1) { tam = u32(h, 8) * 2 ** 32 + u32(h, 12); cab = 16 }
    if (tam === 0) tam = v.size - p
    if (tam < cab) break
    if (tipo(h, 4) === 'moov') return new Uint8Array(await v.slice(p + cab, p + tam).arrayBuffer())
    p += tam
  }
  return null
}

/** "+37.1234-122.1234+012.3/" (ISO 6709 en grados decimales). */
function iso6709(s: string) {
  const m = /^([+-]\d{1,2}(?:\.\d+)?)([+-]\d{1,3}(?:\.\d+)?)([+-]\d+(?:\.\d+)?)?/.exec(s)
  if (!m) return null
  const lat = Number(m[1]), lon = Number(m[2])
  if (Math.abs(lat) > 90 || Math.abs(lon) > 180 || (lat === 0 && lon === 0)) return null
  return { lat, lon, altitud: m[3] ? Number(m[3]) : null }
}

/** Metadatos de Apple: la caja `keys` nombra los campos e `ilst` trae los valores. */
function apple(meta: Uint8Array): Map<string, string> {
  const hijos = cajas(tipo(meta, 4) === 'hdlr' ? meta : meta.subarray(4)) // MP4 antepone 4 bytes; MOV no
  const keys = hijos.find((c) => c.tipo === 'keys')?.datos
  const ilst = hijos.find((c) => c.tipo === 'ilst')?.datos
  const r = new Map<string, string>()
  if (!keys || !ilst) return r
  const nombres: string[] = []
  for (let p = 8; p + 8 <= keys.length; ) {
    const tam = u32(keys, p)
    if (tam < 8) break
    nombres.push(texto(keys.subarray(p + 8, p + tam)))
    p += tam
  }
  for (let p = 0; p + 8 <= ilst.length; ) {
    const tam = u32(ilst, p)
    if (tam < 8) break
    const nombre = nombres[u32(ilst, p + 4) - 1]
    const data = cajas(ilst.subarray(p + 8, p + tam)).find((c) => c.tipo === 'data')
    if (nombre && data) r.set(nombre, texto(data.datos.subarray(8)))
    p += tam
  }
  return r
}

export async function leerVideo(archivo: Blob): Promise<DatosVideo> {
  try {
    const moov = await leerMoov(archivo)
    if (!moov) return VACIO
    const hijos = cajas(moov)
    const udta = cajas(hijos.find((c) => c.tipo === 'udta')?.datos ?? new Uint8Array())
    // los datos de Apple pueden venir en moov/meta o en moov/udta/meta
    const claves = new Map([...udta, ...hijos].filter((c) => c.tipo === 'meta').flatMap((c) => [...apple(c.datos)]))
    const gps = udta.find((c) => c.tipo === '\u00a9xyz')
    const lugar = iso6709(claves.get('com.apple.quicktime.location.ISO6709') ?? '') ?? (gps ? iso6709(texto(gps.datos.subarray(4))) : null)

    let fecha: Date | null = new Date(claves.get('com.apple.quicktime.creationdate') ?? NaN)
    if (isNaN(fecha.getTime())) {
      const h = hijos.find((c) => c.tipo === 'mvhd')?.datos
      const s = h ? (h[0] === 1 ? u32(h, 4) * 2 ** 32 + u32(h, 8) : u32(h, 4)) : 0
      const unix = s - 2082844800 // los videos cuentan desde 1904
      fecha = unix > 0 ? new Date(unix * 1000) : null
    }
    return { ...VACIO, ...lugar, fecha }
  } catch {
    return VACIO
  }
}
