import 'fake-indexeddb/auto'
import { describe, it, expect, beforeEach } from 'vitest'
import { db, agregarMapa, cambiarVisibilidad, borrarMapa, crearProyecto, renombrarProyecto, borrarProyecto, agregarFoto, quitarFoto, marcarExportado, estadoExport } from './db'

const foto = { fecha: 1, lat: -33, lon: -70, altitud: null, rumbo: null, precision: null, jpeg: new Uint8Array([1, 2, 3]) }

beforeEach(async () => { await db.fotos.clear(); await db.proyectos.clear(); await db.mapas.clear() })

describe('proyectos guardados', () => {
  it('crea, renombra y lista', async () => {
    const id = await crearProyecto('Pozos norte')
    await renombrarProyecto(id, 'Pozos sur')
    expect((await db.proyectos.get(id))?.nombre).toBe('Pozos sur')
  })
  it('nombres de foto únicos dentro del proyecto, no entre proyectos', async () => {
    const a = await crearProyecto('A'), b = await crearProyecto('B')
    await agregarFoto(a, '26-12-19 17.34', foto)
    await agregarFoto(a, '26-12-19 17.34', foto)
    await agregarFoto(a, '26-12-19 17.34', foto)
    await agregarFoto(b, '26-12-19 17.34', foto)
    const na = (await db.fotos.where('proyectoId').equals(a).sortBy('id')).map((f) => f.nombre)
    expect(na).toEqual(['26-12-19 17.34', '26-12-19 17.34 (2)', '26-12-19 17.34 (3)'])
    expect((await db.fotos.where('proyectoId').equals(b).toArray())[0].nombre).toBe('26-12-19 17.34')
  })
  it('borrar un proyecto borra solo sus fotos', async () => {
    const a = await crearProyecto('A'), b = await crearProyecto('B')
    await agregarFoto(a, 'x', foto); await agregarFoto(b, 'y', foto)
    await borrarProyecto(a)
    expect(await db.proyectos.count()).toBe(1)
    expect((await db.fotos.toArray()).map((f) => f.nombre)).toEqual(['y'])
  })
  it('renombrar con el mismo nombre no marca cambios pendientes', async () => {
    const a = await crearProyecto('A')
    await agregarFoto(a, 'x', foto)
    await new Promise((r) => setTimeout(r, 5))
    await marcarExportado(a)
    await new Promise((r) => setTimeout(r, 5))
    await renombrarProyecto(a, 'A')
    expect(estadoExport((await db.proyectos.get(a))!, 1)).toBe('al-dia')
    await renombrarProyecto(a, 'B')
    expect(estadoExport((await db.proyectos.get(a))!, 1)).toBe('pendiente')
  })
  it('guarda los bytes del JPEG intactos', async () => {
    const a = await crearProyecto('A')
    const id = await agregarFoto(a, 'x', foto)
    expect(Array.from((await db.fotos.get(id))!.jpeg)).toEqual([1, 2, 3])
  })
  it('estado de exportación: nunca, al día y con cambios pendientes', async () => {
    const a = await crearProyecto('A')
    await agregarFoto(a, 'x', foto)
    let p = (await db.proyectos.get(a))!
    expect(estadoExport(p, 1)).toBe('nunca')
    await new Promise((r) => setTimeout(r, 5))
    await marcarExportado(a)
    p = (await db.proyectos.get(a))!
    expect(estadoExport(p, 1)).toBe('al-dia')
    await new Promise((r) => setTimeout(r, 5))
    const id = await agregarFoto(a, 'y', foto)
    expect(estadoExport((await db.proyectos.get(a))!, 2)).toBe('pendiente')
    await quitarFoto(id)
    expect((await db.fotos.where('proyectoId').equals(a).count())).toBe(1)
  })
})

describe('mapas guardados', () => {
  const esq: [[number, number], [number, number], [number, number], [number, number]] = [[-73.1, -36.7], [-73, -36.7], [-73, -36.8], [-73.1, -36.8]]
  it('guarda, oculta y borra un mapa conservando bytes y esquinas', async () => {
    const id = await agregarMapa({ nombre: 'Zona', origen: 'GeoTIFF EPSG:32719', esquinas: esq, imagen: new Uint8Array([9, 8, 7]), mime: 'image/jpeg', ancho: 3, alto: 1 })
    let m = (await db.mapas.get(id))!
    expect(m.visible).toBe(true)
    expect(Array.from(m.imagen)).toEqual([9, 8, 7])
    expect(m.esquinas).toEqual(esq)
    await cambiarVisibilidad(id, false)
    expect((await db.mapas.filter((x) => x.visible).toArray()).length).toBe(0)
    await borrarMapa(id)
    expect(await db.mapas.count()).toBe(0)
  })
  it('no se borran al eliminar un proyecto', async () => {
    const p = await crearProyecto('A')
    await agregarMapa({ nombre: 'Zona', origen: 'x', esquinas: esq, imagen: new Uint8Array([1]), mime: 'image/png', ancho: 1, alto: 1 })
    await borrarProyecto(p)
    expect(await db.mapas.count()).toBe(1)
  })
})
