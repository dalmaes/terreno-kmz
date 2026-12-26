import { describe, expect, it } from 'vitest'
import { leerVideo } from './video'

const bytes = (s: string) => Uint8Array.from(s, (c) => c.charCodeAt(0))
const u32 = (n: number) => new Uint8Array([n >>> 24, n >>> 16, n >>> 8, n])
const unir = (...p: Uint8Array[]) => new Uint8Array(p.flatMap((x) => [...x]))
const caja = (tipo: string, ...p: Uint8Array[]) => { const d = unir(...p); return unir(u32(d.length + 8), bytes(tipo), d) }
const mvhd = caja('mvhd', u32(0), u32(Date.UTC(2026, 11, 19, 12) / 1000 + 2082844800))
const video = (...hijos: Uint8Array[]) => new Blob([unir(caja('ftyp', bytes('qt  ')), caja('mdat', new Uint8Array(5000)), caja('moov', ...hijos)) as BlobPart])

describe('leerVideo', () => {
  it('Android: ubicación en udta/©xyz y fecha en mvhd', async () => {
    const s = '-36.8220-073.0274/'
    const d = await leerVideo(video(mvhd, caja('udta', caja('\u00a9xyz', new Uint8Array([0, s.length, 0x15, 0xc7]), bytes(s)))))
    expect([d.lat, d.lon]).toEqual([-36.822, -73.0274])
    expect(d.fecha!.toISOString()).toBe('2026-12-19T12:00:00.000Z')
  })
  it('iPhone: claves de QuickTime, con altitud y fecha local', async () => {
    const clave = (k: string) => unir(u32(k.length + 8), bytes('mdta'), bytes(k))
    const valor = (i: number, v: string) => { const d = caja('data', u32(1), u32(0), bytes(v)); return unir(u32(d.length + 8), u32(i), d) }
    const meta = caja('meta', caja('hdlr', new Uint8Array(24)),
      caja('keys', u32(0), u32(2), clave('com.apple.quicktime.location.ISO6709'), clave('com.apple.quicktime.creationdate')),
      caja('ilst', valor(1, '-33.4500-070.6600+570.000/'), valor(2, '2026-12-19T09:30:00-0300')))
    const d = await leerVideo(video(mvhd, meta))
    expect([d.lat, d.lon, d.altitud]).toEqual([-33.45, -70.66, 570])
    expect(d.fecha!.toISOString()).toBe('2026-12-19T12:30:00.000Z')
  })
  it('sin ubicación o archivo que no es video: devuelve nulos', async () => {
    expect((await leerVideo(video(mvhd))).lat).toBeNull()
    expect((await leerVideo(new Blob(['hola']))).lat).toBeNull()
  })
})
