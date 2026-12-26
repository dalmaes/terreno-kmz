import { useState } from 'react'
import { useLiveQuery } from 'dexie-react-hooks'
import { db, crearProyecto, borrarProyecto, estadoExport } from '../lib/db'
import { ir } from '../ruta'
import { nombrePorFecha, textoConteo } from '../lib/nombre'

export const abrir = (id: number) => ir(`#/p/${id}`)

const instalada = () => matchMedia('(display-mode: standalone)').matches || (navigator as Navigator & { standalone?: boolean }).standalone === true

function textoEstado(e: ReturnType<typeof estadoExport>, exportado?: number): string {
  if (e === 'nunca') return 'sin exportar'
  if (e === 'pendiente') return 'cambios sin exportar'
  return exportado ? `exportado ${nombrePorFecha(new Date(exportado))}` : 'vacío'
}

export function Proyectos() {
  const [nombre, setNombre] = useState('')
  const lista = useLiveQuery(async () => {
    const ps = await db.proyectos.orderBy('actualizado').reverse().toArray()
    return Promise.all(ps.map(async (p) => {
      const suyas = db.fotos.where('proyectoId').equals(p.id!)
      return { p, n: await suyas.count(), v: await suyas.filter((f) => !!f.video).count() }
    }))
  })
  const respaldo = `Proyecto ${nombrePorFecha(new Date()).slice(0, 8)}`

  async function crear(e: React.FormEvent) {
    e.preventDefault()
    const id = await crearProyecto(nombre.trim() || respaldo)
    setNombre('')
    abrir(id)
  }

  async function borrar(id: number, nombreP: string, n: number, v: number) {
    if (confirm(`¿Eliminar el proyecto «${nombreP}» y su contenido (${textoConteo(n - v, v)})? Los originales siguen en la galería del teléfono.`)) await borrarProyecto(id)
  }

  return (
    <div className="app pagina">
      <header className="cabecera">
        <h1>Proyectos</h1>
        <p>Se guardan en este teléfono hasta que tú los borres.</p>
      </header>

      <div className="cuerpo">
        {!instalada() && <p className="aviso" role="note">Para que el teléfono no borre tus proyectos, instala la app: en iPhone, Compartir › Agregar a inicio; en Android, menú ⋮ › Instalar app.</p>}
        {lista && lista.length === 0 && <p className="vacio">Crea un proyecto para empezar a agregar fotos. Cada proyecto genera un KMZ.</p>}
        <ul className="lista">
          {lista?.map(({ p, n, v }) => {
            const e = estadoExport(p, n)
            return (
              <li key={p.id} className={e === 'nunca' || e === 'pendiente' ? 'pendiente' : ''}>
                <button className="fila" onClick={() => abrir(p.id!)}>
                  <span className="txt">
                    <span className="nombre">{p.nombre}</span>
                    <span className="utm">{textoConteo(n - v, v)} · {textoEstado(e, p.exportado)}</span>
                  </span>
                </button>
                <button className="quitar" onClick={() => borrar(p.id!, p.nombre, n, v)} aria-label={`Eliminar proyecto ${p.nombre}`}>×</button>
              </li>
            )
          })}
        </ul>
      </div>

      <form className="acciones pie" onSubmit={crear}>
        <label className="titulo">
          <span>Nombre del proyecto nuevo</span>
          <input value={nombre} onChange={(e) => setNombre(e.target.value)} placeholder={respaldo} autoComplete="off" enterKeyHint="done" />
        </label>
        <button className="btn principal" type="submit">Crear proyecto</button>
      </form>
    </div>
  )
}
