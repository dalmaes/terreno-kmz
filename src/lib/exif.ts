import exifr from 'exifr'

export interface DatosFoto {
  lat: number | null
  lon: number | null
  altitud: number | null
  rumbo: number | null
  fecha: Date | null
}

export async function leerExif(archivo: Blob): Promise<DatosFoto> {
  try {
    const d = await exifr.parse(archivo, { gps: true, tiff: true, exif: true, translateValues: true })
    const num = (v: unknown) => (typeof v === 'number' && isFinite(v) ? v : null)
    return {
      lat: num(d?.latitude),
      lon: num(d?.longitude),
      altitud: num(d?.GPSAltitude),
      rumbo: num(d?.GPSImgDirection),
      fecha: d?.DateTimeOriginal instanceof Date ? d.DateTimeOriginal : null,
    }
  } catch {
    return { lat: null, lon: null, altitud: null, rumbo: null, fecha: null }
  }
}
