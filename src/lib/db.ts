import Dexie, { type Table } from 'dexie'
import { nombreUnico } from './nombre'
import type { FotoKmz } from './kmz'

export interface Proyecto {
  id?: number
  nombre: string
  creado: number
  actualizado: number
  /** última vez que se creó/compartió el KMZ; sirve para avisar de cambios sin exportar */
  exportado?: number
}

export interface FotoDb {
  id?: number
  proyectoId: number
  nombre: string
  fecha: number
  lat: number
  lon: number
  altitud: number | null
  rumbo: number | null
  precision: number | null
  /** JPEG reducido (1600 px). El original queda en la galería del teléfono. */
  jpeg: Uint8Array
}

class Bd extends Dexie {
  proyectos!: Table<Proyecto, number>
  fotos!: Table<FotoDb, number>
  constructor(nombre = 'terreno-kmz') {
    super(nombre)
    this.version(1).stores({
      proyectos: '++id,actualizado',
      fotos: '++id,proyectoId,[proyectoId+nombre]',
    })
  }
}

export const db = new Bd()

export async function crearProyecto(nombre: string): Promise<number> {
  const t = Date.now()
  return db.proyectos.add({ nombre, creado: t, actualizado: t })
}

export async function renombrarProyecto(id: number, nombre: string): Promise<void> {
  const p = await db.proyectos.get(id)
  if (!p || p.nombre === nombre) return // guardar el mismo nombre no cuenta como cambio
  await db.proyectos.update(id, { nombre, actualizado: Date.now() })
}

export async function borrarProyecto(id: number): Promise<void> {
  await db.transaction('rw', db.fotos, db.proyectos, async () => {
    await db.fotos.where('proyectoId').equals(id).delete()
    await db.proyectos.delete(id)
  })
}

/** Agrega una foto; si el nombre ya existe en el proyecto le pone " (2)", " (3)"… */
export async function agregarFoto(proyectoId: number, nombreBase: string, d: Omit<FotoDb, 'id' | 'proyectoId' | 'nombre'>): Promise<number> {
  return db.transaction('rw', db.fotos, db.proyectos, async () => {
    const claves = await db.fotos.where('[proyectoId+nombre]').between([proyectoId, nombreBase], [proyectoId, nombreBase + '\uffff']).keys()
    const nombre = nombreUnico(nombreBase, claves.map((k) => (k as unknown as [number, string])[1]))
    const id = await db.fotos.add({ ...d, proyectoId, nombre })
    await db.proyectos.update(proyectoId, { actualizado: Date.now() })
    return id
  })
}

export async function quitarFoto(id: number): Promise<void> {
  await db.transaction('rw', db.fotos, db.proyectos, async () => {
    const f = await db.fotos.get(id)
    if (!f) return
    await db.fotos.delete(id)
    await db.proyectos.update(f.proyectoId, { actualizado: Date.now() })
  })
}

export async function marcarExportado(id: number): Promise<void> {
  const t = Date.now()
  await db.proyectos.update(id, { exportado: t })
}

export function aKmz(f: FotoDb): FotoKmz {
  return { nombre: f.nombre, fecha: new Date(f.fecha), lat: f.lat, lon: f.lon, altitud: f.altitud, precision: f.precision, rumbo: f.rumbo, jpeg: f.jpeg }
}

export type EstadoExport = 'nunca' | 'pendiente' | 'al-dia'
export function estadoExport(p: Proyecto, fotos: number): EstadoExport {
  if (!p.exportado) return fotos === 0 ? 'al-dia' : 'nunca'
  return p.exportado >= p.actualizado ? 'al-dia' : 'pendiente'
}
