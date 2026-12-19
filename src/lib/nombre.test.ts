import { describe, it, expect } from 'vitest'
import { nombrePorFecha, nombreUnico } from './nombre'

describe('nombre por fecha', () => {
  it('formato yy-MM-dd HH.mm con ceros', () => {
    expect(nombrePorFecha(new Date(2026, 11, 19, 17, 34, 50))).toBe('26-12-19 17.34')
    expect(nombrePorFecha(new Date(2027, 0, 5, 7, 4))).toBe('27-01-05 07.04')
  })
  it('evita nombres repetidos', () => {
    expect(nombreUnico('26-12-19 17.34', [])).toBe('26-12-19 17.34')
    expect(nombreUnico('a', ['a'])).toBe('a (2)')
    expect(nombreUnico('a', ['a', 'a (2)'])).toBe('a (3)')
  })
})

import { nombreArchivoSeguro } from './nombre'
describe('nombre de archivo', () => {
  it('limpia caracteres no permitidos y conserva tildes', () => {
    expect(nombreArchivoSeguro('  Campaña: Pozos/Norte?  ', 'x')).toBe('Campaña Pozos Norte')
    expect(nombreArchivoSeguro('informe.', 'x')).toBe('informe')
  })
  it('usa el respaldo si queda vacío', () => {
    expect(nombreArchivoSeguro('  ***  ', 'Terreno 26-12-19')).toBe('Terreno 26-12-19')
    expect(nombreArchivoSeguro('', 'r')).toBe('r')
  })
  it('limita el largo', () => {
    expect(nombreArchivoSeguro('a'.repeat(200), 'x').length).toBe(80)
  })
})
