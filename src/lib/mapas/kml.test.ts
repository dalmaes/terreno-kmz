import { describe, it, expect } from 'vitest'
import { zipSync, strToU8 } from 'fflate'
import { leerImagenesKml } from './kml'

const PNG = Uint8Array.from(atob('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg=='), (c) => c.charCodeAt(0))
const kmz = (kml: string, extra: Record<string, Uint8Array> = { 'files/mapa.png': PNG }) => zipSync({ 'doc.kml': strToU8(kml), ...extra })
const envolver = (x: string) => `<?xml version="1.0"?><kml xmlns="http://www.opengis.net/kml/2.2" xmlns:gx="http://www.google.com/kml/ext/2.2"><Document><Folder>${x}</Folder></Document></kml>`

describe('imágenes de KMZ/KML', () => {
  it('GroundOverlay con LatLonBox sin rotación', () => {
    const r = leerImagenesKml(kmz(envolver('<GroundOverlay><name>Zona norte</name><Icon><href>files/mapa.png</href></Icon><LatLonBox><north>-36.7</north><south>-36.8</south><east>-73.0</east><west>-73.1</west></LatLonBox></GroundOverlay>')), true)
    expect(r).toHaveLength(1)
    expect(r[0].nombre).toBe('Zona norte')
    expect(r[0].mime).toBe('image/png')
    expect(r[0].esquinas).toEqual([[-73.1, -36.7], [-73, -36.7], [-73, -36.8], [-73.1, -36.8]])
    expect(r[0].imagen.length).toBe(PNG.length)
  })
  it('rotación de 90° gira las esquinas alrededor del centro', () => {
    const r = leerImagenesKml(kmz(envolver('<GroundOverlay><Icon><href>files/mapa.png</href></Icon><LatLonBox><north>1</north><south>-1</south><east>2</east><west>-2</west><rotation>90</rotation></LatLonBox></GroundOverlay>')), true)
    const [nw] = r[0].esquinas
    // contra el reloj: la esquina noroeste (-2, 1) pasa al suroeste (-1, -2) en este plano ecuatorial
    expect(nw[0]).toBeCloseTo(-1, 3)
    expect(nw[1]).toBeCloseTo(-2, 3)
  })
  it('gx:LatLonQuad: reordena a NO, NE, SE, SO', () => {
    const q = '<gx:LatLonQuad><coordinates>-73.1,-36.8 -73.0,-36.8 -73.0,-36.7 -73.1,-36.7</coordinates></gx:LatLonQuad>'
    const r = leerImagenesKml(kmz(envolver(`<GroundOverlay><Icon><href>files/mapa.png</href></Icon>${q}</GroundOverlay>`)), true)
    expect(r[0].esquinas).toEqual([[-73.1, -36.7], [-73, -36.7], [-73, -36.8], [-73.1, -36.8]])
  })
  it('varias imágenes y rutas con mayúsculas distintas', () => {
    const o = (n: string, f: string) => `<GroundOverlay><name>${n}</name><Icon><href>${f}</href></Icon><LatLonBox><north>1</north><south>0</south><east>1</east><west>0</west></LatLonBox></GroundOverlay>`
    const r = leerImagenesKml(kmz(envolver(o('a', 'files/mapa.png') + o('b', 'Files/MAPA.PNG')), { 'files/mapa.png': PNG }), true)
    expect(r.map((x) => x.nombre)).toEqual(['a', 'b'])
  })
  it('KML con imágenes en internet: explica qué hacer', () => {
    const k = envolver('<GroundOverlay><Icon><href>https://ejemplo.cl/x.png</href></Icon><LatLonBox><north>1</north><south>0</south><east>1</east><west>0</west></LatLonBox></GroundOverlay>')
    expect(() => leerImagenesKml(strToU8(k), false)).toThrow(/Guárdalo como KMZ/)
  })
  it('KMZ sin imágenes: mensaje claro', () => {
    expect(() => leerImagenesKml(kmz(envolver('<Placemark><name>solo punto</name><Point><coordinates>-73,-36</coordinates></Point></Placemark>')), true)).toThrow(/No encontré imágenes/)
  })
  it('descarta esquinas imposibles', () => {
    const k = envolver('<GroundOverlay><Icon><href>files/mapa.png</href></Icon><LatLonBox><north>95</north><south>0</south><east>1</east><west>0</west></LatLonBox></GroundOverlay>')
    expect(() => leerImagenesKml(kmz(k), true)).toThrow(/No encontré imágenes/)
  })
})
