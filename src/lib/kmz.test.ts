import { describe, it, expect } from 'vitest'
import { unzipSync, strFromU8 } from 'fflate'
import { armarKmz, esc } from './kmz'

const foto = (nombre: string, comentario?: string) => ({
  nombre, comentario, fecha: new Date('2026-12-19T12:00:00Z'),
  lat: -33.45, lon: -70.66, altitud: 570, precision: 4.2, rumbo: 120,
  jpeg: new Uint8Array([0xff, 0xd8, 0xff, 0xd9]),
})

describe('KMZ', () => {
  it('escapa texto peligroso', () => {
    expect(esc('a<b>&"c')).toBe('a&lt;b&gt;&amp;&quot;c')
  })
  it('estructura doc.kml + files/*.jpg y tildes', () => {
    const z = unzipSync(armarKmz('Campaña ñandú', [foto('Pozo <1>', 'Nivel ]]> ok'), foto('Pozo 2')]))
    expect(Object.keys(z).sort()).toEqual(['doc.kml', 'files/foto_001.jpg', 'files/foto_002.jpg'])
    const kml = strFromU8(z['doc.kml'])
    expect(kml).toContain('Campaña ñandú')
    expect(kml).toContain('<name>Pozo &lt;1&gt;</name>')
    expect(kml).not.toMatch(/\]\]>[^<]*\]\]>/)
    expect(kml).toContain('-70.66,-33.45,570')
    expect(kml).toContain('files/foto_002.jpg')
  })
})
