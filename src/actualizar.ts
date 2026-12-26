/**
 * Actualización sola: busca una versión nueva al abrir la app y al volver a ella, y recarga
 * cuando no hay nada a medias (importando, compartiendo, eligiendo un archivo o escribiendo).
 */
import { registerSW } from 'virtual:pwa-register'

let tareas = 0
let eligiendo = false

/** Mientras corre la tarea no se recarga la app. */
export async function ocupado<T>(tarea: () => Promise<T>): Promise<T> {
  tareas++
  try { return await tarea() } finally { tareas-- }
}

export function actualizarSola() {
  let pendiente = false
  let registro: ServiceWorkerRegistration | undefined
  const esArchivo = (e: Event) => e.target instanceof HTMLInputElement && e.target.type === 'file'
  // el selector de archivos saca la app de pantalla: al volver no se puede recargar o se pierde lo elegido
  document.addEventListener('click', (e) => { if (esArchivo(e)) eligiendo = true }, true)
  for (const ev of ['change', 'cancel']) document.addEventListener(ev, (e) => { if (esArchivo(e)) eligiendo = false }, true)

  const aplicar = () => {
    const escribiendo = document.activeElement instanceof HTMLInputElement && document.activeElement.type === 'text'
    if (pendiente && !tareas && !eligiendo && !escribiendo) { pendiente = false; void actualizar(true) }
  }
  const actualizar = registerSW({
    immediate: true,
    onNeedRefresh() { pendiente = true; setTimeout(aplicar, 1000) },
    onRegisteredSW(_url, r) { registro = r },
  })
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState !== 'visible') return
    registro?.update().catch(() => {}) // sin señal no pasa nada
    aplicar()
  })
  setInterval(aplicar, 5000)
}
