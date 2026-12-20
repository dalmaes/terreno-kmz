import { describe, it, expect } from 'vitest'
import { writeArrayBuffer } from 'geotiff'
import { leerGeoTiff } from './geotiff'
import { aUtm } from '../utm'

/** Referencia independiente (serie de Redfearn, ver pruebas/redfearn.mjs): de lon/lat a UTM */
function redfearn(latD: number, lonD: number, lon0D: number): [number, number] {
  const a = 6378137, f = 1 / 298.257223563, e2 = f * (2 - f), ep2 = e2 / (1 - e2), k0 = 0.9996
  const p = (latD * Math.PI) / 180, dl = ((lonD - lon0D) * Math.PI) / 180
  const s = Math.sin(p), c = Math.cos(p), t = Math.tan(p)
  const N = a / Math.sqrt(1 - e2 * s * s), T = t * t, C = ep2 * c * c, A = dl * c
  const M = a * ((1 - e2 / 4 - (3 * e2 ** 2) / 64 - (5 * e2 ** 3) / 256) * p - ((3 * e2) / 8 + (3 * e2 ** 2) / 32 + (45 * e2 ** 3) / 1024) * Math.sin(2 * p) + ((15 * e2 ** 2) / 256 + (45 * e2 ** 3) / 1024) * Math.sin(4 * p) - ((35 * e2 ** 3) / 3072) * Math.sin(6 * p))
  const E = 500000 + k0 * N * (A + ((1 - T + C) * A ** 3) / 6 + ((5 - 18 * T + T * T + 72 * C - 58 * ep2) * A ** 5) / 120)
  const No = 10000000 + k0 * (M + N * t * ((A * A) / 2 + ((5 - T + 9 * C + 4 * C * C) * A ** 4) / 24 + ((61 - 58 * T + T * T + 600 * C - 330 * ep2) * A ** 6) / 720))
  return [E, No]
}

async function crearTiff(opts: { w: number; h: number; epsg: number; geografico?: boolean; x0: number; y0: number; res: number; bits?: number }) {
  const { w, h } = opts
  const px = new Uint8Array(w * h * 3)
  for (let i = 0; i < w * h; i++) { px[i * 3] = 200; px[i * 3 + 1] = (i % w) * (255 / w); px[i * 3 + 2] = 40 }
  return writeArrayBuffer(px, {
    width: w, height: h, SamplesPerPixel: 3, BitsPerSample: [opts.bits ?? 8, opts.bits ?? 8, opts.bits ?? 8], PhotometricInterpretation: 2, PlanarConfiguration: 1,
    ModelPixelScale: [opts.res, opts.res, 0], ModelTiepoint: [0, 0, 0, opts.x0, opts.y0, 0],
    GTModelTypeGeoKey: opts.geografico ? 2 : 1, GTRasterTypeGeoKey: 1,
    ...(opts.geografico ? { GeographicTypeGeoKey: opts.epsg } : { ProjectedCSTypeGeoKey: opts.epsg }),
  }) as ArrayBuffer
}

describe('GeoTIFF', () => {
  it('UTM 19S: las esquinas coinciden con la referencia independiente', async () => {
    const x0 = 344000, y0 = 6298000, res = 10, w = 200, h = 100
    const r = await leerGeoTiff(await crearTiff({ w, h, epsg: 32719, x0, y0, res }))
    expect(r.epsg).toBe(32719)
    expect([r.ancho, r.alto]).toEqual([200, 100])
    const esperadas: [number, number][] = [[x0, y0], [x0 + w * res, y0], [x0 + w * res, y0 - h * res], [x0, y0 - h * res]]
    r.esquinas.forEach(([lon, lat], i) => {
      const [E, N] = redfearn(lat, lon, -69)
      expect(E).toBeCloseTo(esperadas[i][0], 1)
      expect(N).toBeCloseTo(esperadas[i][1], 1)
    })
    expect(aUtm(r.esquinas[0][1], r.esquinas[0][0]).huso).toBe(19)
  })
  it('lat/lon: se usan tal cual', async () => {
    const r = await leerGeoTiff(await crearTiff({ w: 50, h: 40, epsg: 4326, geografico: true, x0: -73.1, y0: -36.7, res: 0.001 }))
    expect(r.esquinas[0][0]).toBeCloseTo(-73.1, 6)
    expect(r.esquinas[0][1]).toBeCloseTo(-36.7, 6)
    expect(r.esquinas[2][0]).toBeCloseTo(-73.05, 6)
    expect(r.esquinas[2][1]).toBeCloseTo(-36.74, 6)
  })
  it('reduce las imágenes grandes al lado máximo pedido', async () => {
    const r = await leerGeoTiff(await crearTiff({ w: 400, h: 200, epsg: 32719, x0: 344000, y0: 6298000, res: 5 }), 100)
    expect([r.ancho, r.alto]).toEqual([100, 50])
    expect(r.rgb.length).toBe(100 * 50 * 3)
    expect([r.anchoOriginal, r.altoOriginal]).toEqual([400, 200])
  })
  it('rechaza PSAD56 y EPSG desconocidos con un mensaje claro', async () => {
    await expect(leerGeoTiff(await crearTiff({ w: 10, h: 10, epsg: 24879, x0: 344000, y0: 6298000, res: 10 }))).rejects.toThrow(/PSAD56/)
    await expect(leerGeoTiff(await crearTiff({ w: 10, h: 10, epsg: 2100, x0: 1, y0: 1, res: 10 }))).rejects.toThrow(/EPSG:2100/)
  })
  it('rechaza un TIFF común, sin etiquetas de georreferencia', async () => {
    await expect(leerGeoTiff(tiffSinGeo())).rejects.toThrow(/georreferencia/)
  })
})

/** TIFF RGB de 2×2 armado a mano: solo las etiquetas básicas, sin punto de anclaje ni escala. */
function tiffSinGeo(): ArrayBuffer {
  const b = new ArrayBuffer(140), v = new DataView(b)
  v.setUint16(0, 0x4949, true); v.setUint16(2, 42, true); v.setUint32(4, 8, true)
  const entradas: [number, number, number, number][] = [
    [256, 3, 1, 2], [257, 3, 1, 2], [258, 3, 3, 122], [259, 3, 1, 1], [262, 3, 1, 2],
    [273, 4, 1, 128], [277, 3, 1, 3], [278, 3, 1, 2], [279, 4, 1, 12],
  ]
  v.setUint16(8, entradas.length, true)
  entradas.forEach(([tag, tipo, n, valor], i) => {
    const o = 10 + i * 12
    v.setUint16(o, tag, true); v.setUint16(o + 2, tipo, true); v.setUint32(o + 4, n, true)
    if (tipo === 3 && n === 1) v.setUint16(o + 8, valor, true); else v.setUint32(o + 8, valor, true)
  })
  for (let i = 0; i < 3; i++) v.setUint16(122 + i * 2, 8, true)
  for (let i = 0; i < 12; i++) v.setUint8(128 + i, 100 + i)
  return b
}
