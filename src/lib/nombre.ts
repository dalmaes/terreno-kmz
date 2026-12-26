const d2 = (n: number) => String(n).padStart(2, '0')

/** "26-12-19 17.34": año de 2 dígitos, mes, día, hora y minuto, en hora local del teléfono. */
export function nombrePorFecha(f: Date): string {
  return `${d2(f.getFullYear() % 100)}-${d2(f.getMonth() + 1)}-${d2(f.getDate())} ${d2(f.getHours())}.${d2(f.getMinutes())}`
}

/** "3 fotos, 1 video" */
export function textoConteo(fotos: number, videos: number): string {
  const f = fotos === 1 ? '1 foto' : `${fotos} fotos`
  const v = videos === 1 ? '1 video' : `${videos} videos`
  return !videos ? f : !fotos ? v : `${f}, ${v}`
}

/** Si el nombre ya existe en la lista, agrega " (2)", " (3)", etc. */
export function nombreUnico(base: string, usados: string[]): string {
  if (!usados.includes(base)) return base
  let i = 2
  while (usados.includes(`${base} (${i})`)) i++
  return `${base} (${i})`
}

/** Nombre de archivo seguro (Windows, Android e iOS): sin \ / : * ? " < > | ni caracteres de control, sin punto final, máx. 80. */
export function nombreArchivoSeguro(nombre: string, respaldo: string): string {
  const limpio = nombre
    // eslint-disable-next-line no-control-regex
    .replace(/[\\/:*?"<>|\u0000-\u001F]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .replace(/[. ]+$/, '')
    .slice(0, 80)
    .trim()
  return limpio || respaldo
}
