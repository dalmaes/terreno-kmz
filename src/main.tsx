import '@fontsource-variable/atkinson-hyperlegible-next'
import './estilos.css'
import { createRoot } from 'react-dom/client'
import { useEffect, useMemo, useRef, useState } from 'react'
import { leerExif } from './lib/exif'
import { armarKmz, FotoKmz } from './lib/kmz'
import { reducirJpeg } from './lib/imagen'
import { nombreArchivoSeguro, nombrePorFecha, nombreUnico } from './lib/nombre'
import { aUtm, textoUtmCorto } from './lib/utm'
import { Mapa } from './Mapa'

function useUrls(fotos: FotoKmz[]): string[] {
  const urls = useMemo(
    () => fotos.map((f) => (f.jpeg.length > 4 ? URL.createObjectURL(new Blob([f.jpeg as BlobPart], { type: 'image/jpeg' })) : '')),
    [fotos],
  )
  useEffect(() => () => urls.forEach((u) => u && URL.revokeObjectURL(u)), [urls])
  return urls
}

const Contorno = () => (
  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" aria-hidden="true">
    <path d="M2 8c3-3 6-3 10 0s7 3 10 0" /><path d="M2 14c3-3 6-3 10 0s7 3 10 0" /><path d="M2 20c3-3 6-3 10 0s7 3 10 0" />
  </svg>
)

function App() {
  const [nombreKmz, setNombreKmz] = useState('')
  const [fotos, setFotos] = useState<FotoKmz[]>([])
  const [seleccion, setSeleccion] = useState<number | null>(null)
  const [avisos, setAvisos] = useState<string[]>([])
  const [procesando, setProcesando] = useState<string | null>(null)
  const [log, setLog] = useState<string[]>([])
  const urls = useUrls(fotos)
  const filas = useRef<(HTMLLIElement | null)[]>([])
  const add = (s: string) => setLog((l) => [...l, s])

  useEffect(() => {
    if (seleccion != null) filas.current[seleccion]?.scrollIntoView({ block: 'nearest' })
  }, [seleccion])

  async function importar(e: React.ChangeEvent<HTMLInputElement>) {
    const archivos = Array.from(e.target.files ?? [])
    e.target.value = ''
    const sinUbicacion: string[] = []
    setAvisos([])
    for (const [i, f] of archivos.entries()) {
      setProcesando(`Procesando foto ${i + 1} de ${archivos.length}…`)
      const d = await leerExif(f)
      add(`${f.name} (${(f.size / 1e6).toFixed(1)} MB): ` + (d.lat != null ? `lat ${d.lat.toFixed(6)} lon ${d.lon!.toFixed(6)} alt ${d.altitud ?? '-'} rumbo ${d.rumbo ?? '-'}` : 'SIN COORDENADAS'))
      if (d.lat == null) { sinUbicacion.push(f.name); continue }
      const jpeg = await reducirJpeg(f)
      add(`  reducida a ${(jpeg.length / 1e6).toFixed(2)} MB`)
      const fecha = d.fecha ?? new Date(f.lastModified)
      setFotos((x) => [...x, { nombre: nombreUnico(nombrePorFecha(fecha), x.map((y) => y.nombre)), fecha, lat: d.lat!, lon: d.lon!, altitud: d.altitud, rumbo: d.rumbo, jpeg }])
    }
    setProcesando(null)
    if (sinUbicacion.length) {
      setAvisos([`${sinUbicacion.length === 1 ? 'Una foto no tiene' : sinUbicacion.length + ' fotos no tienen'} ubicación y no se agregó: ${sinUbicacion.join(', ')}.`])
    }
  }

  function quitar(i: number) {
    setFotos((x) => x.filter((_, j) => j !== i))
    setSeleccion(null)
  }

  const respaldo = `Terreno ${nombrePorFecha(new Date()).slice(0, 8)}`

  async function compartir() {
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

  const hay = fotos.length > 0
  return (
    <div className="app">
      <div className="zona-mapa">
        <Mapa fotos={fotos} urls={urls} seleccion={seleccion} onSeleccion={setSeleccion} />
        <div className="marca"><Contorno />Terreno</div>
      </div>

      <main className="hoja">
        <label className="titulo">
          <span>Nombre del KMZ</span>
          <input value={nombreKmz} onChange={(e) => setNombreKmz(e.target.value)} placeholder={respaldo} enterKeyHint="done" autoComplete="off" />
        </label>

        <div className="cuerpo">
        {avisos.map((a) => <p key={a} className="aviso" role="status">{a}</p>)}

        {!hay && <p className="vacio">Agrega fotos de la galería y aparecen en el mapa con su ubicación.</p>}

        {hay && (
          <ul className="lista">
            {fotos.map((f, i) => (
              <li key={f.nombre} ref={(el) => { filas.current[i] = el }} className={i === seleccion ? 'activa' : ''}>
                <button className="fila" onClick={() => setSeleccion(i)} aria-pressed={i === seleccion}>
                  {urls[i] ? <img src={urls[i]} alt="" /> : <span className="num">{i + 1}</span>}
                  <span className="txt">
                    <span className="nombre">{i + 1}. {f.nombre}</span>
                    <span className="utm">{textoUtmCorto(aUtm(f.lat, f.lon))}</span>
                  </span>
                </button>
                <button className="quitar" onClick={() => quitar(i)} aria-label={`Quitar foto ${f.nombre}`}>×</button>
              </li>
            ))}
          </ul>
        )}

        <details className="detalles">
          <summary>Registro de la prueba</summary>
          <pre data-testid="registro">{log.join('\n')}</pre>
        </details>
        </div>

        <div className="acciones">
          <label className={'btn ' + (hay ? '' : 'principal')} aria-disabled={!!procesando}>
            {procesando ?? 'Agregar fotos'}
            <input type="file" accept="image/*" multiple className="oculto" onChange={importar} disabled={!!procesando} />
          </label>
          {hay && <button className="btn principal" onClick={compartir}>Compartir KMZ ({fotos.length})</button>}
        </div>

      </main>
    </div>
  )
}
createRoot(document.getElementById('root')!).render(<App />)
