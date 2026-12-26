import { describe, expect, it } from 'vitest'
import { esAndroid, esFoto } from './selector'

describe('selector de fotos', () => {
  it('distingue Android de iPhone', () => {
    expect(esAndroid('Mozilla/5.0 (Linux; Android 10; K) Chrome/140 Mobile Safari/537.36')).toBe(true)
    expect(esAndroid('Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X)')).toBe(false)
  })
  it('acepta fotos aunque el teléfono no informe el tipo', () => {
    expect(esFoto({ name: 'IMG_1.HEIC', type: '' })).toBe(true)
    expect(esFoto({ name: 'sin-extension', type: 'image/jpeg' })).toBe(true)
    expect(esFoto({ name: 'informe.pdf', type: 'application/pdf' })).toBe(false)
  })
})
