import { aUtm, textoUtm } from './utm'

export interface DatosSello {
  fecha: Date
  lat: number
  lon: number
  altitud?: number | null
  precision?: number | null
  rumbo?: number | null
}

export function lineasSello(d: DatosSello): string[] {
  const l = [
    d.fecha.toLocaleString('es-CL', { dateStyle: 'short', timeStyle: 'medium' }),
    textoUtm(aUtm(d.lat, d.lon)),
  ]
  const extra: string[] = []
  if (d.altitud != null) extra.push(`Alt. GPS aprox. ${Math.round(d.altitud)} m`)
  if (d.precision != null) extra.push(`±${Math.round(d.precision)} m`)
  if (d.rumbo != null) extra.push(`Rumbo ${Math.round(d.rumbo)}°`)
  if (extra.length) l.push(extra.join('  '))
  return l
}

/** Dibuja el sello en la esquina inferior izquierda y devuelve un JPEG. */
export async function sellarFoto(img: ImageBitmap | HTMLVideoElement, ancho: number, alto: number, d: DatosSello, calidad = 0.9): Promise<Blob> {
  const c = document.createElement('canvas')
  c.width = ancho
  c.height = alto
  const g = c.getContext('2d')!
  g.drawImage(img, 0, 0, ancho, alto)
  const tam = Math.max(16, Math.round(Math.min(ancho, alto) / 40))
  const lineas = lineasSello(d)
  g.font = `bold ${tam}px sans-serif`
  g.textBaseline = 'top'
  const margen = Math.round(tam * 0.5)
  const w = Math.max(...lineas.map((t) => g.measureText(t).width)) + margen * 2
  const h = lineas.length * tam * 1.25 + margen * 2
  g.fillStyle = 'rgba(0,0,0,0.55)'
  g.fillRect(0, alto - h, w, h)
  g.fillStyle = '#fff'
  lineas.forEach((t, i) => g.fillText(t, margen, alto - h + margen + i * tam * 1.25))
  return new Promise((ok, mal) => c.toBlob((b) => (b ? ok(b) : mal(new Error('toBlob'))), 'image/jpeg', calidad))
}
