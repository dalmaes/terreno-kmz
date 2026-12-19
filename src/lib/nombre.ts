const d2 = (n: number) => String(n).padStart(2, '0')

/** "26-12-19 17.34": año de 2 dígitos, mes, día, hora y minuto, en hora local del teléfono. */
export function nombrePorFecha(f: Date): string {
  return `${d2(f.getFullYear() % 100)}-${d2(f.getMonth() + 1)}-${d2(f.getDate())} ${d2(f.getHours())}.${d2(f.getMinutes())}`
}

/** Si el nombre ya existe en la lista, agrega " (2)", " (3)", etc. */
export function nombreUnico(base: string, usados: string[]): string {
  if (!usados.includes(base)) return base
  let i = 2
  while (usados.includes(`${base} (${i})`)) i++
  return `${base} (${i})`
}
