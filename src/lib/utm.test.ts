import { describe, it, expect } from 'vitest'
import { aUtm } from './utm'

describe('UTM', () => {
  it('Santiago cae en huso 19S con coordenadas conocidas', () => {
    const u = aUtm(-33.4489, -70.6693)
    expect(u.huso).toBe(19)
    expect(u.hemisferio).toBe('S')
    // valores de referencia calculados aparte con la serie de Redfearn (pruebas/redfearn.mjs)
    expect(u.este).toBeCloseTo(344846.72, 1)
    expect(u.norte).toBeCloseTo(6297700.16, 1)
  })
  it('meridiano central 19S: este = 500000', () => {
    const u = aUtm(-30, -69)
    expect(Math.round(u.este)).toBe(500000)
  })
  it('detecta huso 18S al oeste de -72', () => {
    expect(aUtm(-40, -73).huso).toBe(18)
  })
})
