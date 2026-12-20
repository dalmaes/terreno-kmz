import proj4 from 'proj4'

/** Esquina como [lon, lat]. */
export type Punto = [number, number]
/** Orden fijo: noroeste, noreste, sureste, suroeste. */
export type Esquinas = [Punto, Punto, Punto, Punto]

/** Definición proj4 de los sistemas de coordenadas que se aceptan. Devuelve null si ya es lon/lat WGS84. */
export function definicionEpsg(codigo: number): string | null {
  if (codigo === 4326) return null
  if (codigo === 3857) return '+proj=merc +a=6378137 +b=6378137 +lat_ts=0 +lon_0=0 +x_0=0 +y_0=0 +k=1 +units=m +nadgrids=@null +no_defs'
  if (codigo >= 32601 && codigo <= 32660) return `+proj=utm +zone=${codigo - 32600} +datum=WGS84 +units=m +no_defs`
  if (codigo >= 32701 && codigo <= 32760) return `+proj=utm +zone=${codigo - 32700} +south +datum=WGS84 +units=m +no_defs`
  // SIRGAS 2000 / UTM sur, zonas 18S a 25S (equivale a WGS84 con diferencia de centímetros)
  if (codigo >= 31978 && codigo <= 31985) return `+proj=utm +zone=${codigo - 31960} +south +ellps=GRS80 +towgs84=0,0,0 +units=m +no_defs`
  // SIRGAS 2000 geográfico
  if (codigo === 4674) return null
  throw new Error(
    codigo === 24878 || codigo === 24879
      ? 'Este mapa usa el datum PSAD56, que desplaza las posiciones cientos de metros. Reproyéctalo a WGS84 UTM (EPSG:32718 o 32719) o SIRGAS en QGIS o ArcGIS y vuelve a cargarlo.'
      : `No reconozco el sistema de coordenadas EPSG:${codigo}. Reproyecta el mapa a WGS84 UTM (por ejemplo EPSG:32719) o a lat/lon (EPSG:4326) y vuelve a cargarlo.`,
  )
}

export function aLonLat(codigo: number, x: number, y: number): Punto {
  const def = definicionEpsg(codigo)
  if (!def) return [x, y]
  const [lon, lat] = proj4(def, 'EPSG:4326', [x, y])
  return [lon, lat]
}

/** Esquinas lon/lat de un rectángulo [minX, minY, maxX, maxY] expresado en un sistema EPSG. */
export function esquinasDeCaja(codigo: number, [minX, minY, maxX, maxY]: number[]): Esquinas {
  return [aLonLat(codigo, minX, maxY), aLonLat(codigo, maxX, maxY), aLonLat(codigo, maxX, minY), aLonLat(codigo, minX, minY)]
}

export function limites(e: Esquinas): [number, number, number, number] {
  const lons = e.map((p) => p[0]), lats = e.map((p) => p[1])
  return [Math.min(...lons), Math.min(...lats), Math.max(...lons), Math.max(...lats)]
}

export function esquinasValidas(e: Esquinas): boolean {
  return e.every(([lon, lat]) => isFinite(lon) && isFinite(lat) && Math.abs(lon) <= 180 && Math.abs(lat) <= 90)
}
