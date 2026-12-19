import proj4 from 'proj4'

export interface Utm {
  huso: number
  hemisferio: 'N' | 'S'
  este: number
  norte: number
}

export function husoDe(lon: number): number {
  return Math.min(60, Math.max(1, Math.floor((lon + 180) / 6) + 1))
}

export function aUtm(lat: number, lon: number): Utm {
  const huso = husoDe(lon)
  const sur = lat < 0
  const def = `+proj=utm +zone=${huso} ${sur ? '+south ' : ''}+datum=WGS84 +units=m +no_defs`
  const [este, norte] = proj4('EPSG:4326', def, [lon, lat])
  return { huso, hemisferio: sur ? 'S' : 'N', este, norte }
}

export function textoUtm(u: Utm): string {
  return `${u.huso}${u.hemisferio} E ${Math.round(u.este)} N ${Math.round(u.norte)} (WGS84)`
}

/** Versión corta para listas: "18S 675930 E 5923056 N". */
export function textoUtmCorto(u: Utm): string {
  return `${u.huso}${u.hemisferio} ${Math.round(u.este)} E ${Math.round(u.norte)} N`
}
