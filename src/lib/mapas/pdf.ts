import { leerGeoPdf, ajustarGeoPdf, esquinasDe } from './geopdf'
import type { Esquinas } from './crs'

const MAX_LADO = 3000
const MAX_PIXELES = 12e6 // iPhone limita el tamaño de un canvas (unos 16 millones de píxeles)

export interface MapaPdf {
  esquinas: Esquinas
  jpeg: Uint8Array
  ancho: number
  alto: number
  origen: string
}

/** Dibuja el mapa de un GeoPDF y calcula dónde queda sobre la Tierra. Carga las librerías pesadas solo cuando se usa. */
export async function leerMapaPdf(bytes: Uint8Array): Promise<MapaPdf> {
  const info = await leerGeoPdf(bytes)
  const ajuste = ajustarGeoPdf(info)

  const pdfjs = await import('pdfjs-dist/legacy/build/pdf.mjs')
  const { default: urlTrabajador } = await import('pdfjs-dist/legacy/build/pdf.worker.min.mjs?url')
  pdfjs.GlobalWorkerOptions.workerSrc = urlTrabajador

  const tarea = pdfjs.getDocument({ data: bytes.slice(), useSystemFonts: true })
  const doc = await tarea.promise
  try {
    const pagina = await doc.getPage(info.pagina + 1)
    const [bx0, by0, bx1, by1] = info.bbox
    const [u0, v0, u1, v1] = info.recorte ?? [0, 0, 1, 1]
    const aPdf = (u: number, v: number): [number, number] => [bx0 + u * (bx1 - bx0), by0 + v * (by1 - by0)]

    // tamaño del recorte en puntos, con la rotación de la página ya aplicada
    const base = pagina.getViewport({ scale: 1 })
    const esq = [aPdf(u0, v0), aPdf(u1, v0), aPdf(u1, v1), aPdf(u0, v1)].map(([x, y]) => base.convertToViewportPoint(x, y))
    const minX = Math.min(...esq.map((p) => p[0])), maxX = Math.max(...esq.map((p) => p[0]))
    const minY = Math.min(...esq.map((p) => p[1])), maxY = Math.max(...esq.map((p) => p[1]))
    const wPt = maxX - minX, hPt = maxY - minY
    const k = Math.min(MAX_LADO / Math.max(wPt, hPt), Math.sqrt(MAX_PIXELES / (wPt * hPt)))
    const ancho = Math.max(1, Math.round(wPt * k)), alto = Math.max(1, Math.round(hPt * k))

    const vista = pagina.getViewport({ scale: k, offsetX: -minX * k, offsetY: -minY * k })
    const canvas = document.createElement('canvas')
    canvas.width = ancho
    canvas.height = alto
    await pagina.render({ canvas, viewport: vista, background: '#ffffff' }).promise

    // esquinas de la imagen (arriba-izq, arriba-der, abajo-der, abajo-izq) -> (u, v) del PDF
    const uv = ([[0, 0], [ancho, 0], [ancho, alto], [0, alto]] as [number, number][]).map(([px, py]) => {
      const [x, y] = vista.convertToPdfPoint(px, py)
      return [(x - bx0) / (bx1 - bx0), (y - by0) / (by1 - by0)] as [number, number]
    })
    const esquinas = esquinasDe(ajuste, uv)

    const blob: Blob = await new Promise((ok, mal) => canvas.toBlob((b) => (b ? ok(b) : mal(new Error('No pude codificar la imagen del PDF.'))), 'image/jpeg', 0.88))
    return { esquinas, jpeg: new Uint8Array(await blob.arrayBuffer()), ancho, alto, origen: info.epsg ? `GeoPDF EPSG:${info.epsg}` : 'GeoPDF' }
  } finally {
    await tarea.destroy()
  }
}
