import { createRoot } from 'react-dom/client'
import { useRef, useState } from 'react'
import { leerExif } from './lib/exif'
import { sellarFoto } from './lib/sello'
import { armarKmz, FotoKmz } from './lib/kmz'
import { reducirJpeg } from './lib/imagen'
import { nombrePorFecha, nombreUnico } from './lib/nombre'

type Pos = { lat: number; lon: number; altitud: number | null; precision: number; t: number }

function App() {
  const [log, setLog] = useState<string[]>([])
  const [fotos, setFotos] = useState<FotoKmz[]>([])
  const [rumbo, setRumbo] = useState<number | null>(null)
  const pos = useRef<Pos | null>(null)
  const video = useRef<HTMLVideoElement>(null)
  const add = (s: string) => setLog((l) => [...l, s])

  async function importar(e: React.ChangeEvent<HTMLInputElement>) {
    for (const f of Array.from(e.target.files ?? [])) {
      const d = await leerExif(f)
      add(`${f.name} (${(f.size / 1e6).toFixed(1)} MB): ` + (d.lat != null ? `lat ${d.lat.toFixed(6)} lon ${d.lon!.toFixed(6)} alt ${d.altitud ?? '-'} rumbo ${d.rumbo ?? '-'}` : 'SIN COORDENADAS'))
      if (d.lat != null) {
        const jpeg = await reducirJpeg(f)
        add(`  reducida a ${(jpeg.length / 1e6).toFixed(2)} MB`)
        const fecha = d.fecha ?? new Date(f.lastModified)
        setFotos((x) => [...x, { nombre: nombreUnico(nombrePorFecha(fecha), x.map((y) => y.nombre)), fecha, lat: d.lat!, lon: d.lon!, altitud: d.altitud, rumbo: d.rumbo, jpeg }])
      }
    }
  }
  async function activar() {
    try {
      navigator.geolocation.watchPosition(
        (p) => { pos.current = { lat: p.coords.latitude, lon: p.coords.longitude, altitud: p.coords.altitude, precision: p.coords.accuracy, t: p.timestamp } },
        (er) => add('GPS error: ' + er.message), { enableHighAccuracy: true, maximumAge: 0 })
      const DOE = DeviceOrientationEvent as unknown as { requestPermission?: () => Promise<string> }
      if (DOE.requestPermission) add('Brújula iOS: ' + (await DOE.requestPermission()))
      const h = (ev: DeviceOrientationEvent) => {
        const w = (ev as unknown as { webkitCompassHeading?: number }).webkitCompassHeading
        if (w != null) setRumbo(w)
        else if (ev.absolute && ev.alpha != null) setRumbo((360 - ev.alpha) % 360)
      }
      window.addEventListener('deviceorientationabsolute', h as EventListener)
      window.addEventListener('deviceorientation', h)
      const s = await navigator.mediaDevices.getUserMedia({ video: { facingMode: 'environment', width: { ideal: 1920 } }, audio: false })
      video.current!.srcObject = s
      await video.current!.play()
      add('Cámara, GPS y brújula pedidos')
    } catch (er) { add('Error: ' + (er as Error).message) }
  }
  async function disparar() {
    const v = video.current!, p = pos.current
    if (!p) return add('Sin posición GPS todavía')
    const b = await sellarFoto(v, v.videoWidth, v.videoHeight, { fecha: new Date(), lat: p.lat, lon: p.lon, altitud: p.altitud, precision: p.precision, rumbo })
    const jpeg = new Uint8Array(await b.arrayBuffer())
    const ahora = new Date()
    setFotos((x) => [...x, { nombre: nombreUnico(nombrePorFecha(ahora), x.map((y) => y.nombre)), fecha: ahora, lat: p.lat, lon: p.lon, altitud: p.altitud, precision: p.precision, rumbo, jpeg }])
    add(`Foto sellada ${(jpeg.length / 1e6).toFixed(2)} MB, precisión ±${Math.round(p.precision)} m, edad GPS ${Math.round((Date.now() - p.t) / 1000)} s`)
  }
  async function compartir() {
    const kmz = armarKmz('Prueba terreno', fotos)
    const archivo = new File([kmz as BlobPart], 'prueba.kmz', { type: 'application/vnd.google-earth.kmz' })
    const ok = !!navigator.canShare?.({ files: [archivo] })
    add('canShare(.kmz): ' + ok)
    if (ok) { try { await navigator.share({ files: [archivo], title: 'Prueba KMZ' }); add('Compartido') } catch (er) { add('share: ' + (er as Error).message) } }
    else {
      const a = document.createElement('a'); a.href = URL.createObjectURL(archivo); a.download = 'prueba.kmz'; a.click(); add('Descargado (sin Web Share)')
    }
  }
  return (<div>
    <h3>Prueba de etapa 0</h3>
    <label className="b">1. Importar fotos de galería<input type="file" accept="image/*" multiple hidden onChange={importar} /></label>
    <button onClick={activar}>2. Activar cámara, GPS y brújula</button>
    <video ref={video} playsInline muted />
    <div>Rumbo: {rumbo != null ? Math.round(rumbo) + '°' : '-'}</div>
    <button onClick={disparar}>Tomar foto sellada</button>
    <button onClick={compartir}>3. Generar y compartir KMZ ({fotos.length} puntos)</button>
    <pre>{log.join('\n')}</pre>
  </div>)
}
createRoot(document.getElementById('root')!).render(<App />)
