import '@fontsource-variable/atkinson-hyperlegible-next'
import './estilos.css'
import { createRoot } from 'react-dom/client'
import { useEffect, useState } from 'react'
import { db } from './lib/db'
import { Proyectos } from './pantallas/Proyectos'
import { Proyecto } from './pantallas/Proyecto'
import { Mapas } from './pantallas/Mapas'

type Ruta = { pantalla: 'proyectos' } | { pantalla: 'mapas' } | { pantalla: 'proyecto'; id: number }

function useRuta(): Ruta {
  const [hash, setHash] = useState(location.hash)
  useEffect(() => {
    const f = () => setHash(location.hash)
    window.addEventListener('hashchange', f)
    return () => window.removeEventListener('hashchange', f)
  }, [])
  const m = hash.match(/^#\/p\/(\d+)$/)
  if (m) return { pantalla: 'proyecto', id: Number(m[1]) }
  return hash === '#/mapas' ? { pantalla: 'mapas' } : { pantalla: 'proyectos' }
}

function App() {
  const r = useRuta()
  if (r.pantalla === 'proyecto') return <Proyecto id={r.id} />
  return r.pantalla === 'mapas' ? <Mapas /> : <Proyectos />
}

// al abrir la app sin ruta, se vuelve al último proyecto (si todavía existe)
async function iniciar() {
  navigator.storage?.persist?.().catch(() => {}) // pide que el teléfono no borre los datos por falta de espacio
  const ultimo = Number(localStorage.getItem('ultimoProyecto'))
  if (!location.hash && ultimo && (await db.proyectos.get(ultimo))) location.replace(`#/p/${ultimo}`)
  createRoot(document.getElementById('root')!).render(<App />)
}
iniciar()
