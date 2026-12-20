import { describe, it, expect } from 'vitest'
import { PDFDocument, PDFName, PDFString } from 'pdf-lib'
import proj4 from 'proj4'
import { leerGeoPdf, ajustarGeoPdf, esquinasDe, datumAceptado } from './geopdf'

const UTM19S = '+proj=utm +zone=19 +south +datum=WGS84 +units=m +no_defs'
const aGps = (e: number, n: number) => { const [lon, lat] = proj4(UTM19S, 'EPSG:4326', [e, n]); return [lat, lon] }

interface Opc { gcs?: Record<string, unknown>; bounds?: number[]; sinMeasure?: boolean; lgi?: boolean; lpts?: number[]; gpts?: number[]; bbox?: number[] }

/** PDF de una página armado según la especificación Adobe (ISO 32000): VP con Measure GEO. */
async function crearPdf(o: Opc = {}): Promise<Uint8Array> {
  const doc = await PDFDocument.create()
  const page = doc.addPage([800, 600])
  const ctx = doc.context
  const E0 = 344000, N0 = 6298000, W = 7000, H = 5000 // mapa de 7×5 km
  const gpts = o.gpts ?? [...aGps(E0, N0 + 0), ...aGps(E0 + W, N0), ...aGps(E0 + W, N0 + H), ...aGps(E0, N0 + H)] // SO, SE, NE, NO
  const lpts = o.lpts ?? [0, 0, 1, 0, 1, 1, 0, 1]
  const gcs = ctx.obj((o.gcs ?? { Type: 'PROJCS', EPSG: 32719, WKT: PDFString.of('PROJCS["WGS 84 / UTM zone 19S",GEOGCS["WGS 84",DATUM["WGS_1984"]]]') }) as never)
  const medida = ctx.obj({ Type: 'Measure', Subtype: 'GEO', GPTS: gpts, LPTS: lpts, GCS: gcs, ...(o.bounds ? { Bounds: o.bounds } : {}) } as never)
  const vp = ctx.obj({ Type: 'Viewport', BBox: o.bbox ?? [50, 50, 750, 550], ...(o.sinMeasure ? {} : { Measure: medida }) } as never)
  if (o.lgi) page.node.set(PDFName.of('LGIDict'), ctx.obj({ Type: 'LGIDict' } as never))
  else page.node.set(PDFName.of('VP'), ctx.obj([vp] as never))
  return doc.save()
}

describe('GeoPDF (estándar Adobe / ISO 32000)', () => {
  it('lee recuadro, puntos de control y EPSG', async () => {
    const g = await leerGeoPdf(await crearPdf())
    expect(g.pagina).toBe(0)
    expect(g.bbox).toEqual([50, 50, 750, 550])
    expect(g.epsg).toBe(32719)
    expect(g.gpts).toHaveLength(8)
    expect(g.recorte).toBeNull()
  })
  it('las esquinas calculadas vuelven a las coordenadas UTM de origen (error < 5 cm)', async () => {
    const g = await leerGeoPdf(await crearPdf())
    const aj = ajustarGeoPdf(g)
    expect(aj.residuoM).toBeLessThan(0.05)
    const esq = esquinasDe(aj, [[0, 1], [1, 1], [1, 0], [0, 0]]) // NO, NE, SE, SO de la imagen
    const esperadas = [[344000, 6303000], [351000, 6303000], [351000, 6298000], [344000, 6298000]]
    esq.forEach(([lon, lat], i) => {
      const [e, n] = proj4('EPSG:4326', UTM19S, [lon, lat])
      expect(e).toBeCloseTo(esperadas[i][0], 1)
      expect(n).toBeCloseTo(esperadas[i][1], 1)
    })
  })
  it('un punto interior (u,v) cae donde corresponde', async () => {
    const aj = ajustarGeoPdf(await leerGeoPdf(await crearPdf()))
    const [lon, lat] = aj.aLonLat(0.5, 0.25)
    const [e, n] = proj4('EPSG:4326', UTM19S, [lon, lat])
    expect(e).toBeCloseTo(344000 + 3500, 1)
    expect(n).toBeCloseTo(6298000 + 1250, 1)
  })
  it('funciona con puntos de control que no son las esquinas', async () => {
    const lpts = [0.25, 0.25, 0.75, 0.25, 0.75, 0.75, 0.25, 0.75]
    const E = (u: number) => 344000 + u * 7000, N = (v: number) => 6298000 + v * 5000
    const gpts = [...aGps(E(0.25), N(0.25)), ...aGps(E(0.75), N(0.25)), ...aGps(E(0.75), N(0.75)), ...aGps(E(0.25), N(0.75))]
    const aj = ajustarGeoPdf(await leerGeoPdf(await crearPdf({ lpts, gpts })))
    const [lon, lat] = aj.aLonLat(0, 0)
    const [e, n] = proj4('EPSG:4326', UTM19S, [lon, lat])
    expect(e).toBeCloseTo(344000, 1)
    expect(n).toBeCloseTo(6298000, 1)
  })
  it('lee el recorte (neatline) cuando es menor que el recuadro', async () => {
    const g = await leerGeoPdf(await crearPdf({ bounds: [0.1, 0.1, 0.9, 0.1, 0.9, 0.8, 0.1, 0.8] }))
    expect(g.recorte).toEqual([0.1, 0.1, 0.9, 0.8])
  })
  it('acepta el sistema como WKT sin EPSG y rechaza PSAD56', async () => {
    const wgs = await leerGeoPdf(await crearPdf({ gcs: { Type: 'GEOGCS', WKT: PDFString.of('GEOGCS["GCS_WGS_1984",DATUM["D_WGS_1984"]]') } }))
    expect(wgs.epsg).toBeNull()
    await expect(leerGeoPdf(await crearPdf({ gcs: { Type: 'PROJCS', EPSG: 24879 } }))).rejects.toThrow(/PSAD56|EPSG:24879/)
    await expect(leerGeoPdf(await crearPdf({ gcs: { Type: 'GEOGCS', WKT: PDFString.of('GEOGCS["GCS_Provisional_S_American_1956",DATUM["D_Provisional_S_American_1956"]]') } }))).rejects.toThrow(/Provisional_S_American_1956/)
  })
  it('explica los PDF sin georreferencia, con OGC o con datos incompletos', async () => {
    await expect(leerGeoPdf(await (async () => { const d = await PDFDocument.create(); d.addPage(); return d.save() })())).rejects.toThrow(/no está georreferenciado/)
    await expect(leerGeoPdf(await crearPdf({ lgi: true }))).rejects.toThrow(/OGC/)
    await expect(leerGeoPdf(await crearPdf({ sinMeasure: true }))).rejects.toThrow(/ninguna con georreferencia/)
    await expect(leerGeoPdf(await crearPdf({ gpts: [-36, -73, -36.1, -73], lpts: [0, 0, 1, 1] }))).rejects.toThrow(/incompleta/)
    await expect(leerGeoPdf(new Uint8Array([1, 2, 3]))).rejects.toThrow(/No pude leer/)
  })
  it('rechaza una georreferencia que no es un mapa plano regular', async () => {
    // el cuarto punto está corrido 3 km: ya no hay una transformación afín que calce
    const gpts = [...aGps(344000, 6298000), ...aGps(351000, 6298000), ...aGps(351000, 6303000), ...aGps(347000, 6306000)]
    const aj = ajustarGeoPdf(await leerGeoPdf(await crearPdf({ gpts })))
    expect(aj.residuoM).toBeGreaterThan(100)
    expect(() => esquinasDe(aj, [[0, 1], [1, 1], [1, 0], [0, 0]])).toThrow(/mapa plano regular/)
  })
  it('datumAceptado', () => {
    expect(datumAceptado(32718, null)).toBe(true)
    expect(datumAceptado(31979, null)).toBe(true)
    expect(datumAceptado(24879, null)).toBe(false)
    expect(datumAceptado(null, 'DATUM["SIRGAS_2000"]')).toBe(true)
    expect(datumAceptado(null, null)).toBe(false)
  })
})
