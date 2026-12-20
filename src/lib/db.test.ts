import 'fake-indexeddb/auto'
import { describe, it, expect, beforeEach } from 'vitest'
import Dexie from 'dexie'
import { Bd, db, agregarMapa, cambiarVisibilidad, borrarMapa, crearProyecto, renombrarProyecto, borrarProyecto, agregarFoto, vaciarFotos, quitarFoto, marcarExportado, estadoExport } from './db'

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

describe('vaciar fotos', () => {
  it('borra solo las fotos del proyecto y deja proyecto y mapas', async () => {
    const a = await crearProyecto('A'), b = await crearProyecto('B')
    await agregarFoto(a, 'x', foto); await agregarFoto(a, 'y', foto); await agregarFoto(b, 'x', foto)
    await agregarMapa(a, { nombre: 'Zona', origen: 'x', esquinas: [[0, 0], [1, 0], [1, -1], [0, -1]], imagen: new Uint8Array([1]), mime: 'image/png', ancho: 1, alto: 1 })
    await vaciarFotos(a)
    expect(await db.fotos.where('proyectoId').equals(a).count()).toBe(0)
    expect(await db.fotos.where('proyectoId').equals(b).count()).toBe(1)
    expect(await db.proyectos.get(a)).toBeTruthy()
    expect(await db.mapas.where('proyectoId').equals(a).count()).toBe(1)
  })
  it('un proyecto vaciado no figura con cambios sin exportar', async () => {
    const a = await crearProyecto('A')
    await agregarFoto(a, 'x', foto)
    await marcarExportado(a)
    await vaciarFotos(a)
    expect(estadoExport((await db.proyectos.get(a))!, 0)).toBe('al-dia')
  })
})

describe('mapas guardados', () => {
  const esq: [[number, number], [number, number], [number, number], [number, number]] = [[-73.1, -36.7], [-73, -36.7], [-73, -36.8], [-73.1, -36.8]]
  it('guarda, oculta y borra un mapa conservando bytes y esquinas', async () => {
    const pid = await crearProyecto('P')
    const id = await agregarMapa(pid, { nombre: 'Zona', origen: 'GeoTIFF EPSG:32719', esquinas: esq, imagen: new Uint8Array([9, 8, 7]), mime: 'image/jpeg', ancho: 3, alto: 1 })
    let m = (await db.mapas.get(id))!
    expect(m.visible).toBe(true)
    expect(Array.from(m.imagen)).toEqual([9, 8, 7])
    expect(m.esquinas).toEqual(esq)
    await cambiarVisibilidad(id, false)
    expect((await db.mapas.filter((x) => x.visible).toArray()).length).toBe(0)
    await borrarMapa(id)
    expect(await db.mapas.count()).toBe(0)
  })
  it('son de cada proyecto y se borran con él', async () => {
    const a = await crearProyecto('A'), b = await crearProyecto('B')
    await agregarMapa(a, { nombre: 'Zona A', origen: 'x', esquinas: esq, imagen: new Uint8Array([1]), mime: 'image/png', ancho: 1, alto: 1 })
    await agregarMapa(b, { nombre: 'Zona B', origen: 'x', esquinas: esq, imagen: new Uint8Array([2]), mime: 'image/png', ancho: 1, alto: 1 })
    expect((await db.mapas.where('proyectoId').equals(a).toArray()).map((m) => m.nombre)).toEqual(['Zona A'])
    await borrarProyecto(a)
    expect((await db.mapas.toArray()).map((m) => m.nombre)).toEqual(['Zona B'])
  })
  it('migración: los mapas globales pasan al proyecto más reciente', async () => {
    const viejo = new Dexie('migracion')
    viejo.version(2).stores({ proyectos: '++id,actualizado', fotos: '++id,proyectoId,[proyectoId+nombre]', mapas: '++id,creado' })
    await viejo.table('proyectos').bulkAdd([{ nombre: 'Antiguo', creado: 1, actualizado: 1 }, { nombre: 'Reciente', creado: 2, actualizado: 9 }])
    await viejo.table('mapas').add({ nombre: 'Global', creado: 5, visible: true, esquinas: esq, imagen: new Uint8Array([1]), mime: 'image/png', ancho: 1, alto: 1, origen: 'x' })
    viejo.close()
    const nuevo = new Bd('migracion')
    const m = await nuevo.mapas.toArray()
    expect(m.length).toBe(1)
    expect((await nuevo.proyectos.get(m[0].proyectoId))!.nombre).toBe('Reciente')
    nuevo.close()
    await Dexie.delete('migracion')
  })
  it('migración sin proyectos: no quedan mapas huérfanos', async () => {
    const viejo = new Dexie('migracion2')
    viejo.version(2).stores({ proyectos: '++id,actualizado', fotos: '++id,proyectoId,[proyectoId+nombre]', mapas: '++id,creado' })
    await viejo.table('mapas').add({ nombre: 'Global', creado: 5, visible: true, esquinas: esq, imagen: new Uint8Array([1]), mime: 'image/png', ancho: 1, alto: 1, origen: 'x' })
    viejo.close()
    const nuevo = new Bd('migracion2')
    expect(await nuevo.mapas.count()).toBe(0)
    nuevo.close()
    await Dexie.delete('migracion2')
  })
})
