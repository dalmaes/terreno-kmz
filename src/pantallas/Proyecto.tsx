import { useEffect, useMemo, useRef, useState } from 'react'
import { useLiveQuery } from 'dexie-react-hooks'
import { db, agregarFoto, vaciarFotos, estadoExport, quitarFoto, renombrarProyecto, marcarExportado, aKmz, archivoVideo, type FotoDb, type Proyecto as ProyectoDb } from '../lib/db'
import { leerExif } from '../lib/exif'
import { leerVideo } from '../lib/video'
import { armarKmz, type FotoKmz } from '../lib/kmz'
import { miniaturaVideo, reducirJpeg } from '../lib/imagen'
import { nombreArchivoSeguro, nombrePorFecha, textoConteo } from '../lib/nombre'
import { aUtm, textoUtmCorto } from '../lib/utm'
import { ir } from '../ruta'
import { ocupado } from '../actualizar'
import { esAndroid, esFoto, esVideo, extensionVideo } from '../lib/selector'
import { flushSync } from 'react-dom'
import { useUbicacion } from '../useUbicacion'
import { Mapa, type CapaMapa } from '../Mapa'

const ANDROID = esAndroid(navigator.userAgent)
const AYUDA_ANDROID = 'En el menú elige «Archivos» y abre la carpeta DCIM › Camera. La galería borra la ubicación.'

const posicionActual = () => new Promise<GeolocationPosition | null>((ok) => {
  if (!navigator.geolocation) return ok(null)
  navigator.geolocation.getCurrentPosition(ok, () => ok(null), { enableHighAccuracy: true, timeout: 15000, maximumAge: 10000 })
})

function useUrls(fotos: FotoKmz[]): string[] {
  const urls = useMemo(
    () => fotos.map((f) => (f.jpeg.length > 4 ? URL.createObjectURL(new Blob([f.jpeg as BlobPart], { type: 'image/jpeg' })) : '')),
    [fotos],
  )
  useEffect(() => () => urls.forEach((u) => u && URL.revokeObjectURL(u)), [urls])
  return urls
}

const Capas = () => (
  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    <path d="M12 3l9 5-9 5-9-5 9-5z" /><path d="M3 13l9 5 9-5" />
  </svg>
)

const Volver = () => (
  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    <path d="M15 5l-7 7 7 7" />
  </svg>
)

const Ubicacion = () => <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" aria-hidden="true"><circle cx="12" cy="12" r="3.5" fill="currentColor" /><circle cx="12" cy="12" r="8" /><path d="M12 1.5v3M12 19.5v3M1.5 12h3M19.5 12h3" /></svg>
const Centrar = () => <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M4 11.5 20 4l-7.5 16-2-6.5z" /></svg>

export function Proyecto({ id }: { id: number }) {
  const proyecto = useLiveQuery(async () => (await db.proyectos.get(id)) ?? null, [id])
  const filas = useLiveQuery(() => db.fotos.where('proyectoId').equals(id).sortBy('id'), [id])
  useEffect(() => { if (proyecto === null) ir('#/') }, [proyecto])
  useEffect(() => { localStorage.setItem('ultimoProyecto', String(id)) }, [id])
  if (!proyecto || !filas) return <div className="app" aria-busy="true" />
  return <Cargado proyecto={proyecto} filas={filas} />
}

function Cargado({ proyecto, filas }: { proyecto: ProyectoDb; filas: FotoDb[] }) {
  const id = proyecto.id!
  const [nombre, setNombre] = useState(proyecto.nombre)
  const [seleccion, setSeleccion] = useState<number | null>(null)
  const [avisos, setAvisos] = useState<string[]>([])
  const [procesando, setProcesando] = useState<string | null>(null)
  const [log, setLog] = useState<string[]>([])
  const fotos = useMemo(() => filas.map(aKmz), [filas])
  const urls = useUrls(fotos)
  const mapasVisibles = useLiveQuery(() => db.mapas.where('proyectoId').equals(id).filter((m) => m.visible).toArray(), [id])
  const capas = useMemo<CapaMapa[]>(
    () => (mapasVisibles ?? []).map((m) => ({ id: m.id!, url: URL.createObjectURL(new Blob([m.imagen as BlobPart], { type: m.mime })), esquinas: m.esquinas })),
    [mapasVisibles],
  )
  useEffect(() => () => capas.forEach((c) => URL.revokeObjectURL(c.url)), [capas])
  const [enfocar] = useState<number | null>(() => {
    const v = sessionStorage.getItem('enfocar')
    sessionStorage.removeItem('enfocar')
    return v ? Number(v) : null
  })
  const gps = useUbicacion()
  const [contraida, setContraida] = useState(() => sessionStorage.getItem('panelContraido') === '1')
  const hoja = useRef<HTMLElement>(null)
  const arrastre = useRef<number | null>(null)
  const fijarPanel = (c: boolean) => { setContraida(c); sessionStorage.setItem('panelContraido', c ? '1' : '0') }
  const sinAnimar = () => matchMedia('(prefers-reduced-motion: reduce)').matches
  const alternar = () => (contraida ? expandir() : contraer())

  /** El panel vuelve a su sitio si se soltó antes de tiempo. */
  function volverAlLugar() {
    const h = hoja.current
    if (!h) return
    h.style.transition = sinAnimar() ? 'none' : 'transform 160ms ease-out'
    h.style.transform = ''
  }

  /** Baja el panel hasta donde quedaría contraído y recién ahí cambia el diseño, para que no haya saltos. */
  function contraer() {
    const h = hoja.current
    if (!h) return
    const alto = h.offsetHeight
    h.classList.add('contraida'); const altoContraido = h.offsetHeight; h.classList.remove('contraida') // medida sin pintar
    const termina = () => { flushSync(() => fijarPanel(true)); h.style.transition = ''; h.style.transform = '' }
    if (sinAnimar()) { termina(); return }
    h.style.transition = 'transform 200ms ease-out'
    h.style.transform = `translateY(${alto - altoContraido}px)`
    setTimeout(termina, 210)
  }

  /** Abre el panel: parte desde la barra baja y sube hasta su tamaño. */
  function expandir() {
    const h = hoja.current
    if (!h) return
    const altoContraido = h.offsetHeight
    flushSync(() => fijarPanel(false))
    if (sinAnimar()) return
    h.style.transition = 'none'
    h.style.transform = `translateY(${h.offsetHeight - altoContraido}px)`
    void h.offsetHeight
    h.style.transition = 'transform 220ms ease-out'
    h.style.transform = 'translateY(0)'
    setTimeout(() => { h.style.transition = ''; h.style.transform = '' }, 240)
  }

  function alBajar(e: React.PointerEvent<HTMLDivElement>) { arrastre.current = e.clientY; e.currentTarget.setPointerCapture(e.pointerId) }
  function alMover(e: React.PointerEvent<HTMLDivElement>) {
    const y0 = arrastre.current, h = hoja.current
    if (y0 == null || !h || contraida) return
    const dy = e.clientY - y0
    h.style.transition = 'none'
    h.style.transform = dy > 0 ? `translateY(${dy}px)` : '' // sigue al dedo hacia abajo
  }
  function alSoltar(e: React.PointerEvent<HTMLDivElement>) {
    const y0 = arrastre.current
    arrastre.current = null
    if (y0 == null) return
    const dy = e.clientY - y0
    if (contraida) { if (dy < -24 || Math.abs(dy) <= 10) expandir(); return }
    if (dy > 50 || Math.abs(dy) <= 10) contraer()
    else volverAlLugar()
  }
  const itemes = useRef<(HTMLLIElement | null)[]>([])
  const add = (s: string) => setLog((l) => [...l, s])

  // el nombre se guarda solo, medio segundo después de dejar de escribir
  useEffect(() => {
    const t = nombre.trim()
    if (!t || t === proyecto.nombre) return
    const h = setTimeout(() => { renombrarProyecto(id, t) }, 500)
    return () => clearTimeout(h)
  }, [nombre]) // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    if (seleccion != null) itemes.current[seleccion]?.scrollIntoView({ block: 'nearest' })
  }, [seleccion])

  async function importar(e: React.ChangeEvent<HTMLInputElement>) {
    const archivos = Array.from(e.target.files ?? []).filter((f) => esFoto(f) || esVideo(f))
    e.target.value = ''
    const sinUbicacion: string[] = []
    setAvisos([])
    try {
    for (const [i, f] of archivos.entries()) {
      setProcesando(`Procesando ${i + 1} de ${archivos.length}…`)
      if (esVideo(f)) { if (!(await importarVideo(f))) sinUbicacion.push(f.name); continue }
      const d = await leerExif(f)
      add(`${f.name} (${(f.size / 1e6).toFixed(1)} MB): ` + (d.lat != null ? `lat ${d.lat.toFixed(6)} lon ${d.lon!.toFixed(6)} alt ${d.altitud ?? '-'} rumbo ${d.rumbo ?? '-'}` : 'SIN COORDENADAS'))
      if (d.lat == null) { sinUbicacion.push(f.name); continue }
      const jpeg = await reducirJpeg(f)
      add(`  reducida a ${(jpeg.length / 1e6).toFixed(2)} MB`)
      const fecha = d.fecha ?? new Date(f.lastModified)
      await agregarFoto(id, nombrePorFecha(fecha), { fecha: fecha.getTime(), lat: d.lat, lon: d.lon!, altitud: d.altitud, rumbo: d.rumbo, precision: null, jpeg })
    }
    } catch (er) {
      setAvisos([`No se pudo guardar un archivo: ${(er as Error).message}. Revisa el espacio libre del teléfono.`])
      return
    } finally {
      setProcesando(null)
    }
    if (sinUbicacion.length) {
      setAvisos([`${sinUbicacion.length === 1 ? 'Un archivo no tiene' : sinUbicacion.length + ' archivos no tienen'} ubicación y no se agregó: ${sinUbicacion.join(', ')}.`, ...(ANDROID ? [AYUDA_ANDROID] : [])])
    }
  }

  /** Devuelve false si no hay ubicación y el video no se agregó. */
  async function importarVideo(f: File): Promise<boolean> {
    const d = await leerVideo(f)
    let { lat, lon, altitud } = d
    let precision: number | null = null
    let ubicacionAlAgregar = false
    add(`${f.name} (${(f.size / 1e6).toFixed(1)} MB, video): ` + (lat != null ? `lat ${lat.toFixed(6)} lon ${lon!.toFixed(6)}` : 'SIN COORDENADAS'))
    if (lat == null) {
      if (!confirm(`El video ${f.name} no trae ubicación. ¿Marcarlo donde estás ahora? Acepta solo si sigues en el lugar donde lo grabaste.`)) return false
      const p = await posicionActual()
      if (!p) { add('  no se obtuvo la posición del teléfono'); return false }
      ;({ latitude: lat, longitude: lon, altitude: altitud, accuracy: precision } = p.coords)
      ubicacionAlAgregar = true
    }
    const jpeg = await miniaturaVideo(f)
    add(`  miniatura: ${jpeg.length ? 'sí' : 'no'}`)
    const fecha = d.fecha ?? new Date(f.lastModified)
    await agregarFoto(id, `Video ${nombrePorFecha(fecha)}`, { fecha: fecha.getTime(), lat, lon: lon!, altitud, rumbo: null, precision, jpeg, video: f, extension: extensionVideo(f), ubicacionAlAgregar })
    return true
  }

  async function compartirVideos() {
    const archivos = filas.filter((f) => f.video).map((f) => new File([f.video!], archivoVideo(f), { type: f.video!.type || 'video/mp4' }))
    if (navigator.canShare?.({ files: archivos })) {
      try { await navigator.share({ files: archivos }); add('Videos compartidos') }
      catch (er) { add('share: ' + (er as Error).message) }
      return
    }
    for (const archivo of archivos) {
      const a = document.createElement('a'); a.href = URL.createObjectURL(archivo); a.download = archivo.name; a.click()
    }
    add('Videos descargados (sin Web Share)')
  }

  async function quitar(i: number) {
    const f = filas[i]
    if (!confirm(`¿Quitar ${f.video ? 'el video' : 'la foto'} ${f.nombre} del proyecto? El original sigue en tu galería.`)) return
    setSeleccion(null)
    await quitarFoto(f.id!)
  }

  async function vaciar() {
    const n = fotos.length
    const aviso = estadoExport(proyecto, n) !== 'al-dia' ? 'Todavía no compartes el KMZ con estos puntos. ' : ''
    if (!confirm(`${aviso}¿Borrar ${textoConteo(n - videos, videos)} del proyecto «${proyecto.nombre}»? El nombre y los mapas de fondo se mantienen. Las originales siguen en tu galería.`)) return
    setSeleccion(null)
    await vaciarFotos(id)
  }

  const videos = filas.filter((f) => f.video).length
  const conteo = textoConteo(filas.length - videos, videos)

  const respaldo = `Proyecto ${nombrePorFecha(new Date()).slice(0, 8)}`

  async function compartir() {
    const titulo = nombre.trim() || respaldo
    if (nombre.trim()) await renombrarProyecto(id, nombre.trim()) // guarda el nombre antes de exportar
    const archivoNombre = nombreArchivoSeguro(titulo, respaldo)
    const kmz = armarKmz(titulo, fotos)
    const archivo = new File([kmz as BlobPart], `${archivoNombre}.kmz`, { type: 'application/vnd.google-earth.kmz' })
    const ok = !!navigator.canShare?.({ files: [archivo] })
    add('canShare(.kmz): ' + ok)
    if (ok) {
      try { await navigator.share({ files: [archivo], title: archivoNombre }); add('Compartido'); await marcarExportado(id) }
      catch (er) { add('share: ' + (er as Error).message) }
    } else {
      const a = document.createElement('a'); a.href = URL.createObjectURL(archivo); a.download = archivo.name; a.click()
      add('Descargado (sin Web Share)'); await marcarExportado(id)
    }
  }

  const hay = fotos.length > 0
  return (
    <div className="app">
      <div className="zona-mapa">
        <Mapa fotos={fotos} urls={urls} mapas={capas} enfocar={enfocar} seleccion={seleccion} onSeleccion={setSeleccion} ubicacion={gps.pos} centrar={gps.centrar} />
        <div className="barra">
          <button className="chip" onClick={() => ir('#/')} aria-label="Volver a la lista de proyectos"><Volver />Proyectos</button>
          <button className="chip" onClick={() => ir(`#/p/${id}/mapas`)} aria-label="Mapas de fondo"><Capas />Mapas</button>
        </div>
        <div className="herramientas">
          <button className={'boton-mapa' + (gps.estado !== 'apagada' ? ' encendido' : '')} onClick={gps.estado === 'apagada' || gps.estado === 'denegada' || gps.estado === 'no-disponible' ? gps.activar : gps.detener} aria-pressed={gps.estado === 'buscando' || gps.estado === 'activa' || gps.estado === 'sin-senal'} aria-label="Mostrar mi ubicación"><Ubicacion /></button>
          {gps.estado === 'activa' && <button className="boton-mapa" onClick={gps.pedirCentrar} aria-label="Centrar el mapa en mí"><Centrar /></button>}
        </div>
        {(gps.estado === 'buscando' || gps.estado === 'sin-senal' || gps.estado === 'denegada' || gps.estado === 'no-disponible') && (
          <p className="estado-gps" role="status">{
            gps.estado === 'buscando' ? 'Buscando señal GPS…' :
            gps.estado === 'sin-senal' ? 'Sin señal GPS por ahora' :
            gps.estado === 'denegada' ? 'No hay permiso de ubicación. Permítelo en los ajustes del teléfono.' :
            'Este navegador no tiene ubicación.'}</p>
        )}
      </div>

      <main ref={hoja} className={'hoja' + (contraida ? ' contraida' : '')}>
        <div
          className="cabeza"
          onPointerDown={alBajar}
          onPointerMove={alMover}
          onPointerUp={alSoltar}
          onPointerCancel={() => { arrastre.current = null; volverAlLugar() }}
        >
          <button
            className="manilla"
            aria-label={contraida ? 'Abrir el panel de fotos' : 'Contraer el panel de fotos'}
            aria-expanded={!contraida}
            onClick={(e) => { if (e.detail === 0) alternar() }} // con teclado; con el dedo lo resuelve el área de arriba
          >
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M6 9l6 6 6-6" /></svg>
          </button>
          <p className="mini">{nombre.trim() || respaldo} · {conteo}</p>
        </div>
        <label className="titulo">
          <span>Nombre del proyecto y del KMZ</span>
          <input value={nombre} onChange={(e) => setNombre(e.target.value)} onBlur={() => { if (!nombre.trim()) setNombre(proyecto.nombre) }} placeholder={respaldo} enterKeyHint="done" autoComplete="off" />
        </label>

        {hay && (
          <div className="resumen"><span>{conteo}</span><button className="peligro" onClick={vaciar}>Borrar todas</button></div>
        )}

        <div className="cuerpo">
          {avisos.map((a) => <p key={a} className="aviso" role="status">{a}</p>)}
          {!hay && <p className="vacio">Agrega fotos o videos de la galería y aparecen en el mapa con su ubicación.</p>}
          {!hay && ANDROID && <p className="vacio">{AYUDA_ANDROID}</p>}
          {hay && (
            <ul className="lista">
              {fotos.map((f, i) => (
                <li key={filas[i].id} ref={(el) => { itemes.current[i] = el }} className={i === seleccion ? 'activa' : ''}>
                  <button className="fila" onClick={() => setSeleccion(i)} aria-pressed={i === seleccion}>
                    {urls[i] ? <img src={urls[i]} alt="" className={f.video ? 'video' : ''} /> : <span className={f.video ? 'num video' : 'num'}>{i + 1}</span>}
                    <span className="txt">
                      <span className="nombre">{i + 1}. {f.nombre}</span>
                      <span className="utm">{textoUtmCorto(aUtm(f.lat, f.lon))}</span>
                    </span>
                  </button>
                  <button className="quitar" onClick={() => quitar(i)} aria-label={`Quitar ${f.video ? '' : 'foto '}${f.nombre}`}>×</button>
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
            {procesando ?? 'Agregar fotos o videos'}
            <input type="file" accept={ANDROID ? undefined : 'image/*,video/*'} multiple className="oculto" onChange={(e) => ocupado(() => importar(e))} disabled={!!procesando} />
          </label>
          {hay && (
            <div className="compartir">
              <button className="btn principal" onClick={() => ocupado(compartir)}>Compartir KMZ ({fotos.length})</button>
              {videos > 0 && <button className="btn" onClick={() => ocupado(compartirVideos)}>Compartir videos ({videos})</button>}
            </div>
          )}
        </div>
      </main>
    </div>
  )
}
