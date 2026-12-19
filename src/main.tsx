import { createRoot } from 'react-dom/client'
import { useState } from 'react'
import { leerExif } from './lib/exif'
import { armarKmz, FotoKmz } from './lib/kmz'
import { reducirJpeg } from './lib/imagen'
import { nombreArchivoSeguro, nombrePorFecha, nombreUnico } from './lib/nombre'
import { Mapa } from './Mapa'

function App() {
  const [nombreKmz, setNombreKmz] = useState('')
  const [log, setLog] = useState<string[]>([])
  const [fotos, setFotos] = useState<FotoKmz[]>([])
  const add = (s: string) => setLog((l) => [...l, s])

  async function importar(e: React.ChangeEvent<HTMLInputElement>) {
    for (const f of Array.from(e.target.files ?? [])) {
      const d = await leerExif(f)
      add(`${f.name} (${(f.size / 1e6).toFixed(1)} MB): ` + (d.lat != null ? `lat ${d.lat.toFixed(6)} lon ${d.lon!.toFixed(6)} alt ${d.altitud ?? '-'} rumbo ${d.rumbo ?? '-'}` : 'SIN COORDENADAS'))
      if (d.lat == null) continue
      const jpeg = await reducirJpeg(f)
      add(`  reducida a ${(jpeg.length / 1e6).toFixed(2)} MB`)
      const fecha = d.fecha ?? new Date(f.lastModified)
      setFotos((x) => [...x, { nombre: nombreUnico(nombrePorFecha(fecha), x.map((y) => y.nombre)), fecha, lat: d.lat!, lon: d.lon!, altitud: d.altitud, rumbo: d.rumbo, jpeg }])
    }
    e.target.value = ''
  }

  async function compartir() {
    const respaldo = `Terreno ${nombrePorFecha(new Date()).slice(0, 8)}`
    const archivoNombre = nombreArchivoSeguro(nombreKmz, respaldo)
    const kmz = armarKmz(nombreKmz.trim() || respaldo, fotos)
    const archivo = new File([kmz as BlobPart], `${archivoNombre}.kmz`, { type: 'application/vnd.google-earth.kmz' })
    const ok = !!navigator.canShare?.({ files: [archivo] })
    add('canShare(.kmz): ' + ok)
    if (ok) { try { await navigator.share({ files: [archivo], title: archivoNombre }); add('Compartido') } catch (er) { add('share: ' + (er as Error).message) } }
    else {
      const a = document.createElement('a'); a.href = URL.createObjectURL(archivo); a.download = archivo.name; a.click(); add('Descargado (sin Web Share)')
    }
  }

  return (<div>
    <h3>Prueba de etapa 0</h3>
    <label className="b">1. Importar fotos de galería<input type="file" accept="image/*" multiple hidden onChange={importar} /></label>
    <Mapa fotos={fotos} />
    <label style={{ display: 'block', marginTop: 8 }}>Nombre del KMZ
      <input value={nombreKmz} onChange={(e) => setNombreKmz(e.target.value)} placeholder={`Terreno ${nombrePorFecha(new Date()).slice(0, 8)}`}
        style={{ display: 'block', width: '100%', boxSizing: 'border-box', padding: 12, fontSize: 16, marginTop: 4, border: '1px solid #999', borderRadius: 8 }} />
    </label>
    <button onClick={compartir} disabled={!fotos.length}>2. Generar y compartir KMZ ({fotos.length} puntos)</button>
    <pre>{log.join('\n')}</pre>
  </div>)
}
createRoot(document.getElementById('root')!).render(<App />)
