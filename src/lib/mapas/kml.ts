import { XMLParser } from 'fast-xml-parser'
import { unzipSync, strFromU8 } from 'fflate'
import { esquinasValidas, type Esquinas } from './crs'

export interface ImagenKml {
  nombre: string
  esquinas: Esquinas
  imagen: Uint8Array
  mime: string
}

const MIME: Record<string, string> = { png: 'image/png', jpg: 'image/jpeg', jpeg: 'image/jpeg', gif: 'image/gif', webp: 'image/webp' }

const parser = new XMLParser({
  ignoreAttributes: true,
  removeNSPrefix: false,
  isArray: (n) => n === 'GroundOverlay' || n === 'Folder' || n === 'Document',
})

function recolectar(nodo: unknown, salida: Record<string, unknown>[]): void {
  if (!nodo || typeof nodo !== 'object') return
  const o = nodo as Record<string, unknown>
  for (const g of (o.GroundOverlay as Record<string, unknown>[] | undefined) ?? []) salida.push(g)
  for (const k of ['Document', 'Folder'] as const) for (const h of (o[k] as unknown[] | undefined) ?? []) recolectar(h, salida)
}

const num = (v: unknown) => (v === undefined || v === '' ? NaN : Number(v))

/** Rota las esquinas alrededor del centro, en grados contra el reloj (como KML). */
function rotar(e: Esquinas, grados: number): Esquinas {
  if (!grados) return e
  const lon0 = e.reduce((a, p) => a + p[0], 0) / 4, lat0 = e.reduce((a, p) => a + p[1], 0) / 4
  const c = Math.cos((lat0 * Math.PI) / 180), r = (grados * Math.PI) / 180
  const [cos, sin] = [Math.cos(r), Math.sin(r)]
  return e.map(([lon, lat]) => {
    const x = (lon - lon0) * c, y = lat - lat0
    return [lon0 + (x * cos - y * sin) / c, lat0 + x * sin + y * cos]
  }) as Esquinas
}

function esquinasDe(g: Record<string, unknown>): Esquinas | null {
  const caja = g.LatLonBox as Record<string, unknown> | undefined
  if (caja) {
    const [n, s, e, w, rot] = [num(caja.north), num(caja.south), num(caja.east), num(caja.west), num(caja.rotation)]
    if ([n, s, e, w].some((x) => !isFinite(x))) return null
    return rotar([[w, n], [e, n], [e, s], [w, s]], isFinite(rot) ? rot : 0)
  }
  const quad = g['gx:LatLonQuad'] as Record<string, unknown> | undefined
  if (quad) {
    // orden KML: abajo-izquierda, abajo-derecha, arriba-derecha, arriba-izquierda
    const p = String(quad.coordinates ?? '').trim().split(/\s+/).map((t) => t.split(',').map(Number))
    if (p.length !== 4 || p.some((q) => q.length < 2 || q.some((x) => !isFinite(x)))) return null
    return [[p[3][0], p[3][1]], [p[2][0], p[2][1]], [p[1][0], p[1][1]], [p[0][0], p[0][1]]]
  }
  return null
}

/** Imágenes georreferenciadas (GroundOverlay) de un KMZ o KML. */
export function leerImagenesKml(bytes: Uint8Array, esKmz: boolean): ImagenKml[] {
  let kml: string
  let archivos: Record<string, Uint8Array> = {}
  if (esKmz) {
    const z = unzipSync(bytes)
    const normal = (n: string) => n.replace(/\\/g, '/').replace(/^\.\//, '')
    for (const [n, d] of Object.entries(z)) archivos[normal(n)] = d
    const docs = Object.keys(archivos).filter((n) => n.toLowerCase().endsWith('.kml'))
    const principal = docs.find((n) => n.toLowerCase() === 'doc.kml') ?? docs[0]
    if (!principal) throw new Error('El KMZ no contiene un archivo KML.')
    kml = strFromU8(archivos[principal])
  } else {
    kml = strFromU8(bytes)
  }
  const raiz = (parser.parse(kml) as { kml?: unknown }).kml
  const nodos: Record<string, unknown>[] = []
  recolectar(raiz, nodos)
  // un KML puede traer GroundOverlay directamente bajo <kml>
  for (const g of ((raiz as Record<string, unknown>)?.GroundOverlay as Record<string, unknown>[] | undefined) ?? []) if (!nodos.includes(g)) nodos.push(g)

  const salida: ImagenKml[] = []
  const remotas: string[] = []
  nodos.forEach((g, i) => {
    const href = String((g.Icon as Record<string, unknown> | undefined)?.href ?? '').trim()
    const esq = esquinasDe(g)
    if (!href || !esq || !esquinasValidas(esq)) return
    if (/^https?:/i.test(href)) { remotas.push(href); return }
    const clave = decodeURIComponent(href).replace(/\\/g, '/').replace(/^\.\//, '')
    const dato = archivos[clave] ?? archivos[Object.keys(archivos).find((n) => n.toLowerCase() === clave.toLowerCase()) ?? '']
    if (!dato) return
    const ext = clave.split('.').pop()?.toLowerCase() ?? ''
    if (!MIME[ext]) return
    salida.push({ nombre: String(g.name ?? `Imagen ${i + 1}`), esquinas: esq, imagen: dato, mime: MIME[ext] })
  })
  if (!salida.length) {
    throw new Error(
      remotas.length
        ? 'Las imágenes de este KML están en internet y no dentro del archivo. Guárdalo como KMZ desde Google Earth (Guardar lugar como…) para que incluya las imágenes.'
        : 'No encontré imágenes georreferenciadas en el archivo. Si trae solo puntos, líneas o polígonos, esas capas se agregarán en una próxima versión.',
    )
  }
  return salida
}
