import { zipSync, strToU8 } from 'fflate'
import { aUtm, textoUtm } from './utm'

export interface FotoKmz {
  nombre: string
  comentario?: string
  fecha: Date
  lat: number
  lon: number
  altitud?: number | null
  precision?: number | null
  rumbo?: number | null
  jpeg: Uint8Array
  /** nombre del archivo de video que se comparte aparte; marca el punto como video */
  video?: string
}

export function esc(s: string): string {
  return s
    .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F]/g, '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
}

// color KML en orden aabbggrr: morado
const ESTILO_VIDEO = '<Style id="video"><IconStyle><color>ffed3a7c</color><scale>1.2</scale><Icon><href>http://maps.google.com/mapfiles/kml/paddle/wht-blank.png</href></Icon></IconStyle></Style>'

export function armarKml(titulo: string, fotos: FotoKmz[]): string {
  const marcas = fotos.map((f, i) => {
    const archivo = `files/foto_${String(i + 1).padStart(3, '0')}.jpg`
    const u = aUtm(f.lat, f.lon)
    const filas: string[] = [
      `<b>${esc(f.nombre)}</b>`,
      f.video ? `Video (se envía aparte): <b>${esc(f.video)}</b>` : '',
      f.comentario ? esc(f.comentario).replace(/\n/g, '<br/>') : '',
      `${f.fecha.toISOString()}`,
      esc(textoUtm(u)),
      f.altitud != null ? `Altitud GPS aprox.: ${Math.round(f.altitud)} m` : '',
      f.precision != null ? `Precisión: ±${Math.round(f.precision)} m` : '',
      f.rumbo != null ? `Rumbo: ${Math.round(f.rumbo)}°` : '',
      f.jpeg.length ? `<img src="${archivo}" width="400"/>` : '',
    ].filter(Boolean)
    const alt = f.altitud != null ? `,${f.altitud}` : ''
    return `<Placemark><name>${esc(f.nombre)}</name>` +
      (f.video ? '<styleUrl>#video</styleUrl>' : '') +
      `<description><![CDATA[${filas.join('<br/>').replace(/]]>/g, ']]&gt;')}]]></description>` +
      `<TimeStamp><when>${f.fecha.toISOString()}</when></TimeStamp>` +
      `<Point><coordinates>${f.lon},${f.lat}${alt}</coordinates></Point></Placemark>`
  })
  return `<?xml version="1.0" encoding="UTF-8"?>\n<kml xmlns="http://www.opengis.net/kml/2.2"><Document><name>${esc(titulo)}</name>${fotos.some((f) => f.video) ? ESTILO_VIDEO : ''}${marcas.join('')}</Document></kml>`
}

export function armarKmz(titulo: string, fotos: FotoKmz[]): Uint8Array {
  const archivos: Record<string, Uint8Array> = { 'doc.kml': strToU8(armarKml(titulo, fotos)) }
  fotos.forEach((f, i) => {
    if (f.jpeg.length) archivos[`files/foto_${String(i + 1).padStart(3, '0')}.jpg`] = f.jpeg
  })
  // los JPEG ya van comprimidos: nivel 0 para ellos, el KML sí se comprime
  const salida: Record<string, [Uint8Array, { level: 0 | 6 }]> = {}
  for (const [k, v] of Object.entries(archivos)) salida[k] = [v, { level: k.endsWith('.kml') ? 6 : 0 }]
  return zipSync(salida)
}
