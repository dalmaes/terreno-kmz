import { useEffect, useRef } from 'react'
import * as maplibregl from 'maplibre-gl'
import 'maplibre-gl/dist/maplibre-gl.css'
import type { FotoKmz } from './lib/kmz'
import { aUtm, textoUtmCorto } from './lib/utm'

const estilo: maplibregl.StyleSpecification = {
  version: 8,
  sources: {
    osm: {
      type: 'raster',
      tiles: ['https://tile.openstreetmap.org/{z}/{x}/{y}.png'],
      tileSize: 256,
      maxzoom: 19,
      attribution: '© colaboradores de OpenStreetMap',
    },
  },
  layers: [
    { id: 'fondo', type: 'background', paint: { 'background-color': '#e6e9e4' } },
    { id: 'osm', type: 'raster', source: 'osm', paint: { 'raster-saturation': -0.55, 'raster-contrast': 0.05 } },
  ],
}

const sinMovimiento = () => window.matchMedia('(prefers-reduced-motion: reduce)').matches

interface Props {
  fotos: FotoKmz[]
  urls: string[]
  seleccion: number | null
  onSeleccion: (i: number | null) => void
}

export function Mapa({ fotos, urls, seleccion, onSeleccion }: Props) {
  const cont = useRef<HTMLDivElement>(null)
  const mapa = useRef<maplibregl.Map | null>(null)
  const marcas = useRef<{ marca: maplibregl.Marker; el: HTMLElement }[]>([])
  const popup = useRef<maplibregl.Popup | null>(null)
  const cb = useRef(onSeleccion)
  cb.current = onSeleccion
  const sel = useRef(seleccion)
  sel.current = seleccion
  const ajustar = useRef<(dur: number) => void>(() => {})

  useEffect(() => {
    const m = new maplibregl.Map({ container: cont.current!, style: estilo, center: [-70.65, -33.45], zoom: 3, attributionControl: { compact: true } })
    m.addControl(new maplibregl.NavigationControl({ showCompass: false }), 'top-right')
    m.addControl(new maplibregl.ScaleControl({ unit: 'metric' }), 'bottom-left')
    m.on('click', () => cb.current(null))
    // si la hoja de abajo cambia de tamaño, se vuelven a encuadrar las fotos
    m.on('resize', () => { if (sel.current == null) ajustar.current(0) })
    popup.current = new maplibregl.Popup({ anchor: 'bottom', offset: 22, maxWidth: '260px', closeButton: false, closeOnClick: false })
    mapa.current = m
    return () => { m.remove(); mapa.current = null }
  }, [])

  // puntos numerados
  useEffect(() => {
    const m = mapa.current
    if (!m) return
    marcas.current.forEach((x) => x.marca.remove())
    marcas.current = []
    const lim = new maplibregl.LngLatBounds()
    fotos.forEach((f, i) => {
      const el = document.createElement('div')
      el.className = 'punto'
      el.textContent = String(i + 1)
      el.setAttribute('role', 'button')
      el.setAttribute('aria-label', `Foto ${i + 1}: ${f.nombre}`)
      el.addEventListener('click', (e) => { e.stopPropagation(); cb.current(i) })
      const marca = new maplibregl.Marker({ element: el }).setLngLat([f.lon, f.lat]).addTo(m)
      marcas.current.push({ marca, el })
      lim.extend([f.lon, f.lat])
    })
    ajustar.current = (dur) => {
      if (fotos.length === 1) m.easeTo({ center: [fotos[0].lon, fotos[0].lat], zoom: 15, duration: dur })
      else if (fotos.length > 1) m.fitBounds(lim, { padding: { top: 70, left: 50, right: 50, bottom: 100 }, maxZoom: 16, duration: dur })
    }
    ajustar.current(sinMovimiento() ? 0 : 600)
  }, [fotos])

  // foto elegida: resalta, abre su ficha y centra
  useEffect(() => {
    const m = mapa.current, p = popup.current
    if (!m || !p) return
    marcas.current.forEach((x, i) => x.el.classList.toggle('activo', i === seleccion))
    if (seleccion == null || !fotos[seleccion]) { p.remove(); return }
    const f = fotos[seleccion]
    const caja = document.createElement('div')
    const t = document.createElement('b')
    t.textContent = f.nombre
    const u = document.createElement('div')
    u.className = 'utm'
    u.textContent = textoUtmCorto(aUtm(f.lat, f.lon))
    caja.append(t, u)
    if (urls[seleccion]) {
      const im = document.createElement('img')
      im.src = urls[seleccion]
      im.alt = `Foto ${f.nombre}`
      caja.appendChild(im)
    }
    p.setLngLat([f.lon, f.lat]).setDOMContent(caja).addTo(m)
    // el punto queda en la parte baja del mapa para que la ficha quepa encima
    const bajar = Math.round(m.getContainer().clientHeight * 0.2)
    m.easeTo({ center: [f.lon, f.lat], zoom: Math.max(m.getZoom(), 15), offset: [0, bajar], duration: sinMovimiento() ? 0 : 500 })
  }, [seleccion, fotos, urls])

  return <div ref={cont} className="mapa" data-testid="mapa" />
}
