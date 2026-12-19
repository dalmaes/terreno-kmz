import { useEffect, useRef } from 'react'
import * as maplibregl from 'maplibre-gl'
import 'maplibre-gl/dist/maplibre-gl.css'
import type { FotoKmz } from './lib/kmz'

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
    { id: 'fondo', type: 'background', paint: { 'background-color': '#e8e8e4' } },
    { id: 'osm', type: 'raster', source: 'osm' },
  ],
}

export function Mapa({ fotos }: { fotos: FotoKmz[] }) {
  const cont = useRef<HTMLDivElement>(null)
  const mapa = useRef<maplibregl.Map | null>(null)
  const marcas = useRef<maplibregl.Marker[]>([])
  const urls = useRef<string[]>([])

  useEffect(() => {
    mapa.current = new maplibregl.Map({ container: cont.current!, style: estilo, center: [-70.65, -33.45], zoom: 3 })
    mapa.current.addControl(new maplibregl.NavigationControl({ showCompass: false }), 'top-right')
    mapa.current.addControl(new maplibregl.ScaleControl({ unit: 'metric' }), 'bottom-left')
    return () => { mapa.current?.remove(); mapa.current = null }
  }, [])

  useEffect(() => {
    const m = mapa.current
    if (!m) return
    marcas.current.forEach((x) => x.remove())
    urls.current.forEach((u) => URL.revokeObjectURL(u))
    marcas.current = []
    urls.current = []
    const lim = new maplibregl.LngLatBounds()
    fotos.forEach((f) => {
      const caja = document.createElement('div')
      const t = document.createElement('b')
      t.textContent = f.nombre
      caja.appendChild(t)
      if (f.jpeg.length > 4) {
        const u = URL.createObjectURL(new Blob([f.jpeg as BlobPart], { type: 'image/jpeg' }))
        urls.current.push(u)
        const im = document.createElement('img')
        im.src = u
        im.style.cssText = 'display:block;width:220px;max-width:60vw;margin-top:6px'
        caja.appendChild(im)
      }
      const marca = new maplibregl.Marker({ color: '#1f6f50' })
        .setLngLat([f.lon, f.lat])
        .setPopup(new maplibregl.Popup({ offset: 28, maxWidth: '260px' }).setDOMContent(caja))
        .addTo(m)
      marcas.current.push(marca)
      lim.extend([f.lon, f.lat])
    })
    if (fotos.length === 1) m.easeTo({ center: [fotos[0].lon, fotos[0].lat], zoom: 15 })
    else if (fotos.length > 1) m.fitBounds(lim, { padding: 50, maxZoom: 16, duration: 600 })
  }, [fotos])

  return <div ref={cont} data-testid="mapa" style={{ height: 340, margin: '8px 0', borderRadius: 8, overflow: 'hidden' }} />
}
