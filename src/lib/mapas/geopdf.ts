import { PDFArray, PDFDict, PDFDocument, PDFHexString, PDFName, PDFNumber, PDFRef, PDFString, type PDFContext, type PDFObject } from 'pdf-lib'
import proj4 from 'proj4'
import { esquinasValidas, type Esquinas } from './crs'
import { husoDe } from '../utm'

export interface GeoPdf {
  /** página (desde 0) donde está el mapa */
  pagina: number
  /** recuadro del mapa dentro de la página, en puntos PDF: [x0, y0, x1, y1] */
  bbox: [number, number, number, number]
  /** pares latitud, longitud */
  gpts: number[]
  /** pares (u, v) en el cuadrado unidad del recuadro, con (0,0) abajo a la izquierda */
  lpts: number[]
  /** polígono visible del mapa (neatline) en el cuadrado unidad, o null si es todo el recuadro */
  recorte: [number, number, number, number] | null
  epsg: number | null
}

type Js = number | string | Js[] | { [k: string]: Js } | null

/** Convierte un objeto PDF a JS plano, resolviendo referencias (sin seguir /Parent, con tope de profundidad). */
function aJs(ctx: PDFContext, o: PDFObject | undefined, prof = 0): Js {
  if (o === undefined || prof > 8) return null
  if (o instanceof PDFRef) return aJs(ctx, ctx.lookup(o), prof + 1)
  if (o instanceof PDFNumber) return o.asNumber()
  if (o instanceof PDFName) return o.decodeText()
  if (o instanceof PDFString || o instanceof PDFHexString) return o.decodeText()
  if (o instanceof PDFArray) return o.asArray().map((x) => aJs(ctx, x, prof + 1))
  if (o instanceof PDFDict) {
    const r: { [k: string]: Js } = {}
    for (const [k, v] of o.entries()) { const n = k.decodeText(); if (n !== 'Parent') r[n] = aJs(ctx, v, prof + 1) }
    return r
  }
  return null
}

const esDict = (x: Js): x is { [k: string]: Js } => !!x && typeof x === 'object' && !Array.isArray(x)
const numeros = (x: Js): number[] | null => (Array.isArray(x) && x.every((n) => typeof n === 'number') ? (x as number[]) : null)

/** ¿El sistema de coordenadas del PDF usa un datum que se puede tratar como WGS84? */
export function datumAceptado(epsg: number | null, wkt: string | null): boolean {
  if (epsg != null) {
    if ([4326, 4674, 3857].includes(epsg)) return true
    if ((epsg >= 32601 && epsg <= 32660) || (epsg >= 32701 && epsg <= 32760)) return true
    if (epsg >= 31978 && epsg <= 31985) return true // SIRGAS 2000 UTM sur
    return false
  }
  return !!wkt && /WGS[_ ]?(19)?84|SIRGAS|GRS[_ ]?(19)?80/i.test(wkt)
}

function msgDatum(epsg: number | null, wkt: string | null): string {
  const datum = wkt?.match(/DATUM\["([^"]+)"/i)?.[1]
  const quien = epsg != null ? `EPSG:${epsg}` : datum ? `datum ${datum}` : 'un sistema que no puedo identificar'
  return `El PDF usa ${quien}. Solo acepto WGS84 y SIRGAS 2000 (UTM o lat/lon); con otros datums, como PSAD56, la posición se correría cientos de metros. Expórtalo de nuevo en WGS84 UTM o SIRGAS.`
}

/** Lee la georreferencia (estándar Adobe/ISO 32000, la que escriben ArcGIS y QGIS) de un PDF. */
export async function leerGeoPdf(bytes: Uint8Array): Promise<GeoPdf> {
  let doc: PDFDocument
  try { doc = await PDFDocument.load(bytes, { ignoreEncryption: true, updateMetadata: false, throwOnInvalidObject: false }) }
  catch { throw new Error('No pude leer el PDF. Puede estar dañado o protegido con contraseña.') }
  const ctx = doc.context
  let hayOgc = false
  let hayVp = false
  let mejor: { area: number; info: GeoPdf; wkt: string | null } | null = null

  doc.getPages().forEach((pagina, i) => {
    if (pagina.node.get(PDFName.of('LGIDict'))) hayOgc = true
    const vps = aJs(ctx, pagina.node.get(PDFName.of('VP')))
    if (!Array.isArray(vps)) return
    for (const vp of vps) {
      if (!esDict(vp)) continue
      hayVp = true
      const medida = vp.Measure
      if (!esDict(medida) || medida.Subtype !== 'GEO') continue
      const bbox = numeros(vp.BBox), gpts = numeros(medida.GPTS), lpts = numeros(medida.LPTS)
      if (!bbox || bbox.length !== 4 || !gpts || !lpts) continue
      const gcs = esDict(medida.GCS) ? medida.GCS : {}
      const epsg = typeof gcs.EPSG === 'number' ? gcs.EPSG : null
      const wkt = typeof gcs.WKT === 'string' ? gcs.WKT : null
      const b = numeros(medida.Bounds)
      let recorte: GeoPdf['recorte'] = null
      if (b && b.length >= 6 && b.length % 2 === 0) {
        const us = b.filter((_, k) => k % 2 === 0), vs = b.filter((_, k) => k % 2 === 1)
        const r: [number, number, number, number] = [Math.max(0, Math.min(...us)), Math.max(0, Math.min(...vs)), Math.min(1, Math.max(...us)), Math.min(1, Math.max(...vs))]
        if (r[2] - r[0] > 0.01 && r[3] - r[1] > 0.01 && !(r[0] <= 0 && r[1] <= 0 && r[2] >= 1 && r[3] >= 1)) recorte = r
      }
      const x0 = Math.min(bbox[0], bbox[2]), x1 = Math.max(bbox[0], bbox[2]), y0 = Math.min(bbox[1], bbox[3]), y1 = Math.max(bbox[1], bbox[3])
      const area = (x1 - x0) * (y1 - y0)
      if (!mejor || area > mejor.area) mejor = { area, wkt, info: { pagina: i, bbox: [x0, y0, x1, y1], gpts, lpts, recorte, epsg } }
    }
  })

  if (!mejor) {
    if (hayOgc) throw new Error('Este GeoPDF usa la georreferencia OGC (la de MAPublisher y otros), que por ahora no soporto. Expórtalo desde ArcGIS o QGIS con georreferencia ISO 32000 (también llamada «Adobe»).')
    throw new Error(hayVp
      ? 'El PDF tiene áreas de vista pero ninguna con georreferencia. Necesito un GeoPDF exportado desde ArcGIS o QGIS con georreferencia activada.'
      : 'Este PDF no está georreferenciado. Necesito un GeoPDF exportado desde ArcGIS o QGIS con georreferencia activada.')
  }
  const { info, wkt } = mejor as { area: number; info: GeoPdf; wkt: string | null }
  if (info.gpts.length < 6 || info.gpts.length !== info.lpts.length || info.gpts.length % 2) {
    throw new Error('La georreferencia del PDF está incompleta: necesito al menos 3 puntos de control.')
  }
  if (!datumAceptado(info.epsg, wkt)) throw new Error(msgDatum(info.epsg, wkt))
  for (let k = 0; k < info.gpts.length; k += 2) {
    if (Math.abs(info.gpts[k]) > 90 || Math.abs(info.gpts[k + 1]) > 180) throw new Error('Las coordenadas de la georreferencia del PDF no son latitud y longitud válidas.')
  }
  return info
}

export interface Ajuste {
  /** (u, v) del cuadrado unidad del recuadro -> [lon, lat] */
  aLonLat: (u: number, v: number) => [number, number]
  /** mayor desviación de los puntos de control respecto al ajuste, en metros */
  residuoM: number
  /** distancia entre las esquinas del recuadro, en metros (para juzgar el residuo) */
  diagonalM: number
}

function resolver3(A: number[][], b: number[]): number[] {
  const M = A.map((f, i) => [...f, b[i]])
  for (let c = 0; c < 3; c++) {
    let p = c
    for (let r = c + 1; r < 3; r++) if (Math.abs(M[r][c]) > Math.abs(M[p][c])) p = r
    if (Math.abs(M[p][c]) < 1e-12) throw new Error('Los puntos de control del PDF están alineados y no definen un mapa.')
    ;[M[c], M[p]] = [M[p], M[c]]
    for (let r = c + 1; r < 3; r++) { const f = M[r][c] / M[c][c]; for (let k = c; k < 4; k++) M[r][k] -= f * M[c][k] }
  }
  const x = [0, 0, 0]
  for (let r = 2; r >= 0; r--) { let s = M[r][3]; for (let k = r + 1; k < 3; k++) s -= M[r][k] * x[k]; x[r] = s / M[r][r] }
  return x
}

/** Ajusta una transformación afín (u,v) -> UTM a partir de los puntos de control, y la devuelve a lon/lat. */
export function ajustarGeoPdf(info: Pick<GeoPdf, 'gpts' | 'lpts'>): Ajuste {
  const n = info.gpts.length / 2
  const lons = Array.from({ length: n }, (_, i) => info.gpts[2 * i + 1])
  const lats = Array.from({ length: n }, (_, i) => info.gpts[2 * i])
  const lonC = lons.reduce((a, b) => a + b, 0) / n, latC = lats.reduce((a, b) => a + b, 0) / n
  const def = `+proj=utm +zone=${husoDe(lonC)} ${latC < 0 ? '+south ' : ''}+datum=WGS84 +units=m +no_defs`
  const aUtm = (lon: number, lat: number) => proj4('EPSG:4326', def, [lon, lat]) as [number, number]
  const deUtm = (e: number, nn: number) => proj4(def, 'EPSG:4326', [e, nn]) as [number, number]
  const P = lons.map((lon, i) => ({ u: info.lpts[2 * i], v: info.lpts[2 * i + 1], ...(([e, nn]) => ({ e, n: nn }))(aUtm(lon, lats[i])) }))

  // mínimos cuadrados: E = a0 + a1·u + a2·v  y  N = b0 + b1·u + b2·v
  const A = [[0, 0, 0], [0, 0, 0], [0, 0, 0]], bE = [0, 0, 0], bN = [0, 0, 0]
  for (const p of P) {
    const f = [1, p.u, p.v]
    for (let i = 0; i < 3; i++) { for (let j = 0; j < 3; j++) A[i][j] += f[i] * f[j]; bE[i] += f[i] * p.e; bN[i] += f[i] * p.n }
  }
  const cE = resolver3(A, bE), cN = resolver3(A, bN)
  const eN = (u: number, v: number): [number, number] => [cE[0] + cE[1] * u + cE[2] * v, cN[0] + cN[1] * u + cN[2] * v]
  const residuoM = Math.max(...P.map((p) => { const [e, nn] = eN(p.u, p.v); return Math.hypot(e - p.e, nn - p.n) }))
  const [e0, n0] = eN(0, 0), [e1, n1] = eN(1, 1)
  return { aLonLat: (u, v) => deUtm(...eN(u, v)), residuoM, diagonalM: Math.hypot(e1 - e0, n1 - n0) }
}

/** Esquinas lon/lat para cuatro puntos (u,v) dados en orden arriba-izq, arriba-der, abajo-der, abajo-izq de la imagen. */
export function esquinasDe(aj: Ajuste, uv: [number, number][]): Esquinas {
  if (aj.residuoM > Math.max(2, aj.diagonalM * 0.002)) {
    throw new Error(`La georreferencia de este PDF no es la de un mapa plano regular (desviación de ${aj.residuoM.toFixed(0)} m en los puntos de control); probablemente usa una proyección que aún no soporto. Expórtalo en WGS84 UTM.`)
  }
  const e = uv.map(([u, v]) => aj.aLonLat(u, v)) as Esquinas
  if (!esquinasValidas(e)) throw new Error('Las coordenadas calculadas del PDF no caen sobre la Tierra. Revisa su georreferencia.')
  return e
}
