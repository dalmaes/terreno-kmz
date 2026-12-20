import { useCallback, useEffect, useRef, useState } from 'react'

export interface Posicion { lat: number; lon: number; precision: number }
export type EstadoUbicacion = 'apagada' | 'buscando' | 'activa' | 'denegada' | 'sin-senal' | 'no-disponible'

/** Seguimiento de la posición del teléfono. Solo funciona con la pantalla encendida y la app abierta. */
export function useUbicacion() {
  const [pos, setPos] = useState<Posicion | null>(null)
  const [estado, setEstado] = useState<EstadoUbicacion>('apagada')
  /** sube cada vez que el mapa debe centrarse en la persona (primera posición o botón «Centrar») */
  const [centrar, setCentrar] = useState(0)
  const vigilia = useRef<number | null>(null)
  const primera = useRef(false)

  const detener = useCallback(() => {
    if (vigilia.current != null) navigator.geolocation.clearWatch(vigilia.current)
    vigilia.current = null
    primera.current = false
    setPos(null)
    setEstado('apagada')
  }, [])

  const activar = useCallback(() => {
    if (vigilia.current != null) return
    if (!navigator.geolocation) { setEstado('no-disponible'); return }
    setEstado('buscando')
    primera.current = false
    vigilia.current = navigator.geolocation.watchPosition(
      (p) => {
        setPos({ lat: p.coords.latitude, lon: p.coords.longitude, precision: p.coords.accuracy })
        setEstado('activa')
        if (!primera.current) { primera.current = true; setCentrar((n) => n + 1) }
      },
      (e) => {
        if (e.code === 1) { // permiso negado: se deja de intentar
          if (vigilia.current != null) navigator.geolocation.clearWatch(vigilia.current)
          vigilia.current = null
          setPos(null)
          setEstado('denegada')
        } else setEstado('sin-senal') // sigue intentando; el punto anterior se mantiene
      },
      { enableHighAccuracy: true, maximumAge: 2000, timeout: 20000 },
    )
  }, [])

  useEffect(() => () => { if (vigilia.current != null) navigator.geolocation.clearWatch(vigilia.current) }, [])

  return { pos, estado, centrar, activar, detener, pedirCentrar: () => setCentrar((n) => n + 1) }
}
