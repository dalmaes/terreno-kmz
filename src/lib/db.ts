import Dexie, { type Table } from 'dexie'
import { nombreArchivoSeguro, nombreUnico } from './nombre'
import type { FotoKmz } from './kmz'
import type { Esquinas } from './mapas/crs'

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
  /** JPEG reducido (1600 px). El original queda en la galería del teléfono. En videos es la miniatura (puede ir vacía). */
  jpeg: Uint8Array
  /** Solo en videos: copia completa, para compartirla con el nombre del punto. */
  video?: Blob
  extension?: string
  /** El video no traía ubicación y se usó la del teléfono al agregarlo. */
  ubicacionAlAgregar?: boolean
}

export const archivoVideo = (f: FotoDb) => nombreArchivoSeguro(f.nombre, 'Video') + (f.extension ?? '.mp4')

/** Mapa raster georreferenciado de un proyecto, se ve como fondo también sin señal. */
export interface MapaDb {
  id?: number
  proyectoId: number
  nombre: string
  origen: string
  creado: number
  visible: boolean
  /** [lon, lat] de las esquinas noroeste, noreste, sureste y suroeste */
  esquinas: Esquinas
  imagen: Uint8Array
  mime: string
  ancho: number
  alto: number
}

export class Bd extends Dexie {
  proyectos!: Table<Proyecto, number>
  fotos!: Table<FotoDb, number>
  mapas!: Table<MapaDb, number>
  constructor(nombre = 'terreno-kmz') {
    super(nombre)
    this.version(1).stores({
      proyectos: '++id,actualizado',
      fotos: '++id,proyectoId,[proyectoId+nombre]',
    })
    this.version(2).stores({
      proyectos: '++id,actualizado',
      fotos: '++id,proyectoId,[proyectoId+nombre]',
      mapas: '++id,creado',
    })
    // v3: los mapas pasan de globales a por proyecto
    this.version(3).stores({
      proyectos: '++id,actualizado',
      fotos: '++id,proyectoId,[proyectoId+nombre]',
      mapas: '++id,creado,proyectoId',
    }).upgrade(async (tx) => {
      // los mapas que ya existían eran de todos: quedan en el proyecto más reciente (sin proyectos, no hay dónde ponerlos)
      const proyectos = await tx.table('proyectos').orderBy('actualizado').reverse().limit(1).toArray()
      const destino = proyectos[0]?.id as number | undefined
      const mapas = tx.table('mapas')
      if (destino === undefined) await mapas.clear()
      else await mapas.toCollection().modify({ proyectoId: destino })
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
  await db.transaction('rw', db.fotos, db.mapas, db.proyectos, async () => {
    await db.fotos.where('proyectoId').equals(id).delete()
    await db.mapas.where('proyectoId').equals(id).delete()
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

/** Borra todas las fotos del proyecto (por ejemplo para empezar el KMZ del día siguiente). Conserva el proyecto y sus mapas. */
export async function vaciarFotos(proyectoId: number): Promise<void> {
  await db.transaction('rw', db.fotos, db.proyectos, async () => {
    await db.fotos.where('proyectoId').equals(proyectoId).delete()
    await db.proyectos.update(proyectoId, { actualizado: Date.now() })
  })
}

export async function marcarExportado(id: number): Promise<void> {
  const t = Date.now()
  await db.proyectos.update(id, { exportado: t })
}

export function aKmz(f: FotoDb): FotoKmz {
  return { nombre: f.nombre, fecha: new Date(f.fecha), lat: f.lat, lon: f.lon, altitud: f.altitud, precision: f.precision, rumbo: f.rumbo, jpeg: f.jpeg,
    ...(f.video ? { video: archivoVideo(f), comentario: f.ubicacionAlAgregar ? 'Ubicación del teléfono al agregar el video, no del archivo.' : undefined } : {}) }
}

export type EstadoExport = 'nunca' | 'pendiente' | 'al-dia'
export function estadoExport(p: Proyecto, fotos: number): EstadoExport {
  if (fotos === 0) return 'al-dia' // sin fotos no hay nada que exportar
  if (!p.exportado) return 'nunca'
  return p.exportado >= p.actualizado ? 'al-dia' : 'pendiente'
}

export async function agregarMapa(proyectoId: number, m: Omit<MapaDb, 'id' | 'proyectoId' | 'creado' | 'visible'>): Promise<number> {
  return db.mapas.add({ ...m, proyectoId, creado: Date.now(), visible: true })
}
export async function cambiarVisibilidad(id: number, visible: boolean): Promise<void> {
  await db.mapas.update(id, { visible })
}
export async function borrarMapa(id: number): Promise<void> {
  await db.mapas.delete(id)
}
