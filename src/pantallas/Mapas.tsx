import { useEffect, useState } from 'react'
import { useLiveQuery } from 'dexie-react-hooks'
import { db, borrarMapa, cambiarVisibilidad } from '../lib/db'
import { ir } from '../ruta'
import { ocupado } from '../actualizar'
import { importarMapas } from '../lib/mapas/importar'

const mb = (n: number) => (n / 1e6 < 0.1 ? '<0,1' : (n / 1e6).toFixed(1).replace('.', ',')) + ' MB'

export function Mapas({ proyectoId }: { proyectoId: number }) {
  const proyecto = useLiveQuery(async () => (await db.proyectos.get(proyectoId)) ?? null, [proyectoId])
  useEffect(() => { if (proyecto === null) ir('#/') }, [proyecto])
  const lista = useLiveQuery(() => db.mapas.where('proyectoId').equals(proyectoId).sortBy('creado').then((l) => l.reverse()), [proyectoId])
  const [procesando, setProcesando] = useState<string | null>(null)
  const [mensaje, setMensaje] = useState<{ tipo: 'ok' | 'error'; texto: string } | null>(null)

  async function cargar(e: React.ChangeEvent<HTMLInputElement>) {
    const archivos = Array.from(e.target.files ?? [])
    e.target.value = ''
    setMensaje(null)
    const agregados: string[] = []
    for (const a of archivos) {
      setProcesando(a.name.toLowerCase().endsWith('.pdf') ? `Dibujando ${a.name}… puede tardar` : `Leyendo ${a.name}…`)
      try { agregados.push(...(await importarMapas(a, proyectoId))) }
      catch (er) { setMensaje({ tipo: 'error', texto: `${a.name}: ${(er as Error).message}` }); setProcesando(null); return }
    }
    setProcesando(null)
    if (agregados.length) setMensaje({ tipo: 'ok', texto: agregados.length === 1 ? `Agregado: ${agregados[0]}.` : `Agregados ${agregados.length} mapas.` })
  }

  async function irAlMapa(id: number) {
    await cambiarVisibilidad(id, true)
    sessionStorage.setItem('enfocar', String(id))
    ir(`#/p/${proyectoId}`)
  }

  async function quitar(id: number, nombre: string) {
    if (confirm(`¿Quitar el mapa «${nombre}» de este teléfono? El archivo original no se borra.`)) await borrarMapa(id)
  }

  return (
    <div className="app pagina">
      <header className="cabecera">
        <button className="volver" onClick={() => ir(`#/p/${proyectoId}`)} aria-label="Volver al proyecto">
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M15 5l-7 7 7 7" /></svg>
          Volver
        </button>
        <h1>Mapas</h1>
        <p>{proyecto ? `Proyecto «${proyecto.nombre}». ` : ''}Imágenes georreferenciadas de fondo, solo de este proyecto. Se guardan en este teléfono y se ven sin señal.</p>
      </header>

      <div className="cuerpo">
        {mensaje && <p className={mensaje.tipo === 'error' ? 'aviso' : 'exito'} role={mensaje.tipo === 'error' ? 'alert' : 'status'}>{mensaje.texto}</p>}
        {lista && lista.length === 0 && !mensaje && (
          <p className="vacio">Carga un GeoPDF, un GeoTIFF (RGB de 8 bits) o un KMZ con imágenes, por ejemplo desde ArcGIS, QGIS o Google Earth.</p>
        )}
        <ul className="lista">
          {lista?.map((m) => (
            <li key={m.id}>
              <label className="interruptor">
                <input type="checkbox" checked={m.visible} onChange={(e) => cambiarVisibilidad(m.id!, e.target.checked)} aria-label={`Mostrar ${m.nombre} en el mapa`} />
              </label>
              <span className="fila txt-fila">
                <span className="txt">
                  <span className="nombre">{m.nombre}</span>
                  <span className="utm">{m.origen} · {m.ancho}×{m.alto} px · {mb(m.imagen.length)}</span>
                </span>
              </span>
              <button className="accion-fila" onClick={() => irAlMapa(m.id!)} aria-label={`Ir al mapa ${m.nombre}`}>Ir</button>
              <button className="quitar" onClick={() => quitar(m.id!, m.nombre)} aria-label={`Quitar mapa ${m.nombre}`}>×</button>
            </li>
          ))}
        </ul>
      </div>

      <div className="acciones pie">
        <label className="btn principal" aria-disabled={!!procesando}>
          {procesando ?? 'Cargar mapa'}
          <input type="file" accept=".tif,.tiff,.pdf,.kmz,.kml,application/pdf,image/tiff,application/vnd.google-earth.kmz,application/vnd.google-earth.kml+xml" multiple className="oculto" onChange={(e) => ocupado(() => cargar(e))} disabled={!!procesando} />
        </label>
      </div>
    </div>
  )
}
