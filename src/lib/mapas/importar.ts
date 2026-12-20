import { agregarMapa, type MapaDb } from '../db'
import { leerGeoTiff } from './geotiff'
import { leerImagenesKml } from './kml'

type Nuevo = Omit<MapaDb, 'id' | 'proyectoId' | 'creado' | 'visible'>

const MAX_LADO_IMAGEN = 4096
const sinExtension = (n: string) => n.replace(/\.[^.]+$/, '')

async function aBlob(c: HTMLCanvasElement, tipo: string, calidad: number): Promise<Uint8Array> {
  const b: Blob = await new Promise((ok, mal) => c.toBlob((x) => (x ? ok(x) : mal(new Error('No pude codificar la imagen.'))), tipo, calidad))
  return new Uint8Array(await b.arrayBuffer())
}

async function rgbAJpeg(rgb: Uint8Array, ancho: number, alto: number): Promise<Uint8Array> {
  const c = document.createElement('canvas')
  c.width = ancho
  c.height = alto
  const g = c.getContext('2d')!
  const datos = g.createImageData(ancho, alto)
  for (let i = 0, j = 0; i < rgb.length; i += 3, j += 4) { datos.data[j] = rgb[i]; datos.data[j + 1] = rgb[i + 1]; datos.data[j + 2] = rgb[i + 2]; datos.data[j + 3] = 255 }
  g.putImageData(datos, 0, 0)
  return aBlob(c, 'image/jpeg', 0.88)
}

/** Mide la imagen y, si es muy grande, la reduce conservando PNG (transparencia) o JPEG. */
async function ajustarImagen(bytes: Uint8Array, mime: string): Promise<{ imagen: Uint8Array; mime: string; ancho: number; alto: number }> {
  const bmp = await createImageBitmap(new Blob([bytes as BlobPart], { type: mime }))
  const { width, height } = bmp
  if (Math.max(width, height) <= MAX_LADO_IMAGEN) { bmp.close(); return { imagen: bytes, mime, ancho: width, alto: height } }
  const k = MAX_LADO_IMAGEN / Math.max(width, height)
  const c = document.createElement('canvas')
  c.width = Math.round(width * k)
  c.height = Math.round(height * k)
  c.getContext('2d')!.drawImage(bmp, 0, 0, c.width, c.height)
  bmp.close()
  const tipo = mime === 'image/png' ? 'image/png' : 'image/jpeg'
  return { imagen: await aBlob(c, tipo, 0.88), mime: tipo, ancho: c.width, alto: c.height }
}

export async function leerMapas(archivo: File): Promise<Nuevo[]> {
  const ext = archivo.name.split('.').pop()?.toLowerCase() ?? ''
  const base = sinExtension(archivo.name)
  if (ext === 'tif' || ext === 'tiff') {
    const t = await leerGeoTiff(await archivo.arrayBuffer())
    const reducido = t.ancho < t.anchoOriginal ? ` (reducido de ${t.anchoOriginal}×${t.altoOriginal})` : ''
    return [{ nombre: base, origen: `GeoTIFF EPSG:${t.epsg}${reducido}`, esquinas: t.esquinas, imagen: await rgbAJpeg(t.rgb, t.ancho, t.alto), mime: 'image/jpeg', ancho: t.ancho, alto: t.alto }]
  }
  if (ext === 'pdf') {
    const { leerMapaPdf } = await import('./pdf') // librerías pesadas: solo se cargan al usar un PDF
    const r = await leerMapaPdf(new Uint8Array(await archivo.arrayBuffer()))
    return [{ nombre: base, origen: r.origen, esquinas: r.esquinas, imagen: r.jpeg, mime: 'image/jpeg', ancho: r.ancho, alto: r.alto }]
  }
  if (ext === 'kmz' || ext === 'kml') {
    const imgs = leerImagenesKml(new Uint8Array(await archivo.arrayBuffer()), ext === 'kmz')
    const salida: Nuevo[] = []
    for (const i of imgs) {
      const a = await ajustarImagen(i.imagen, i.mime)
      salida.push({ nombre: imgs.length === 1 ? base : `${base} · ${i.nombre}`, origen: ext.toUpperCase(), esquinas: i.esquinas, ...a })
    }
    return salida
  }
  throw new Error('Formato no soportado. Acepto GeoTIFF (.tif, .tiff), GeoPDF (.pdf) y KMZ o KML con imágenes.')
}

export async function importarMapas(archivo: File, proyectoId: number): Promise<string[]> {
  const nuevos = await leerMapas(archivo)
  for (const n of nuevos) await agregarMapa(proyectoId, n)
  return nuevos.map((n) => n.nombre)
}
