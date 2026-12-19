import '@fontsource-variable/atkinson-hyperlegible-next'
import './estilos.css'
import { createRoot } from 'react-dom/client'
import { useEffect, useState } from 'react'
import { db } from './lib/db'
import { Proyectos } from './pantallas/Proyectos'
import { Proyecto } from './pantallas/Proyecto'

function useRuta(): number | null {
  const [hash, setHash] = useState(location.hash)
  useEffect(() => {
    const f = () => setHash(location.hash)
    window.addEventListener('hashchange', f)
    return () => window.removeEventListener('hashchange', f)
  }, [])
  const m = hash.match(/^#\/p\/(\d+)$/)
  return m ? Number(m[1]) : null
}

function App() {
  const id = useRuta()
  return id == null ? <Proyectos /> : <Proyecto id={id} />
}

// al abrir la app sin ruta, se vuelve al último proyecto (si todavía existe)
async function iniciar() {
  navigator.storage?.persist?.().catch(() => {}) // pide que el teléfono no borre los datos por falta de espacio
  const ultimo = Number(localStorage.getItem('ultimoProyecto'))
  if (!location.hash && ultimo && (await db.proyectos.get(ultimo))) location.replace(`#/p/${ultimo}`)
  createRoot(document.getElementById('root')!).render(<App />)
}
iniciar()
