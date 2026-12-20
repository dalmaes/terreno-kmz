import { fromArrayBuffer } from 'geotiff'
import { esquinasDeCaja, esquinasValidas, type Esquinas } from './crs'

export interface TiffLeido {
  esquinas: Esquinas
  epsg: number
  ancho: number
  alto: number
  /** RGB entrelazado, 3 bytes por píxel */
  rgb: Uint8Array
  /** tamaño del archivo original */
  anchoOriginal: number
  altoOriginal: number
}

const MAX_PIXELES_SIN_RESUMEN = 64e6

/** Lee un GeoTIFF RGB de 8 bits y lo reduce para que quepa en el teléfono. */
export async function leerGeoTiff(buffer: ArrayBuffer, maxLado = 3000): Promise<TiffLeido> {
  const tiff = await fromArrayBuffer(buffer)
  const principal = await tiff.getImage(0)
  const fd = principal.fileDirectory
  const tieneTransf = fd.hasTag('ModelTransformation')
  const tieneGrilla = (fd.hasTag('ModelTiepoint') && fd.hasTag('ModelPixelScale')) || tieneTransf
  const claves = principal.getGeoKeys()
  if (!claves || !tieneGrilla) throw new Error('El archivo no tiene georreferencia. Necesito un GeoTIFF (no un TIFF común).')
  const epsg = Number(claves.ProjectedCSTypeGeoKey && claves.ProjectedCSTypeGeoKey !== 32767 ? claves.ProjectedCSTypeGeoKey : claves.GeographicTypeGeoKey)
  if (!epsg || epsg === 32767) throw new Error('El GeoTIFF no declara un sistema de coordenadas EPSG. Guárdalo de nuevo con EPSG desde QGIS o ArcGIS.')

  let caja: number[]
  try {
    if (tieneTransf) {
      const mt = (await fd.loadValue('ModelTransformation')) as ArrayLike<number>
      if (mt[1] !== 0 || mt[4] !== 0) throw new Error('rotado') // términos de giro de la matriz
    }
    caja = principal.getBoundingBox()
  } catch {
    throw new Error('El GeoTIFF está rotado o no tiene una grilla regular, y por ahora no lo soporto. Remuestréalo norte-arriba en QGIS.')
  }
  const esquinas = esquinasDeCaja(epsg, caja)
  if (!esquinasValidas(esquinas)) throw new Error('Las coordenadas del GeoTIFF no caen sobre la Tierra. Revisa su sistema de coordenadas.')

  // se usa la versión resumida (overview) más chica que aún alcance el tamaño pedido
  const n = await tiff.getImageCount()
  let img = principal
  for (let i = 1; i < n; i++) {
    const c = await tiff.getImage(i)
    if (Math.max(c.getWidth(), c.getHeight()) >= maxLado || i === n - 1) { if (Math.max(c.getWidth(), c.getHeight()) >= maxLado) img = c; break }
    img = c
  }
  const w0 = img.getWidth(), h0 = img.getHeight()
  if (img === principal && w0 * h0 > MAX_PIXELES_SIN_RESUMEN) {
    throw new Error(`El GeoTIFF es muy grande (${w0}×${h0} px) y no trae versiones resumidas. Redúcelo en QGIS (Ráster → Conversión → Traducir, con tamaño de salida de 3000 px) y vuelve a cargarlo.`)
  }
  const bits = img.getBitsPerSample(0)
  if (bits !== 8) throw new Error(`El GeoTIFF tiene ${bits} bits por canal; por ahora solo acepto 8. Expórtalo como RGB de 8 bits desde QGIS o ArcGIS.`)

  const k = Math.min(1, maxLado / Math.max(w0, h0))
  const ancho = Math.max(1, Math.round(w0 * k)), alto = Math.max(1, Math.round(h0 * k))
  const rgb = (await img.readRGB({ width: ancho, height: alto, interleave: true, resampleMethod: 'bilinear' })) as Uint8Array
  return { esquinas, epsg, ancho, alto, rgb: new Uint8Array(rgb.buffer, rgb.byteOffset, rgb.byteLength), anchoOriginal: principal.getWidth(), altoOriginal: principal.getHeight() }
}
