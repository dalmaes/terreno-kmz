/** Primer cuadro del video como JPEG. Si el navegador no logra leerlo, devuelve vacío. */
export async function miniaturaVideo(archivo: Blob, maxLado = 800): Promise<Uint8Array> {
  const url = URL.createObjectURL(archivo)
  const v = document.createElement('video')
  v.muted = true
  v.playsInline = true
  v.preload = 'auto'
  try {
    await new Promise<void>((ok, mal) => {
      const t = setTimeout(() => mal(new Error('sin cuadro')), 8000)
      v.onerror = () => { clearTimeout(t); mal(new Error('video')) }
      v.onloadedmetadata = () => { v.currentTime = Math.min(0.5, (v.duration || 1) / 2) }
      v.onseeked = () => { clearTimeout(t); ok() }
      v.src = url
      v.load()
    })
    const k = Math.min(1, maxLado / Math.max(v.videoWidth, v.videoHeight))
    const c = document.createElement('canvas')
    c.width = Math.round(v.videoWidth * k)
    c.height = Math.round(v.videoHeight * k)
    c.getContext('2d')!.drawImage(v, 0, 0, c.width, c.height)
    const b = await new Promise<Blob | null>((ok) => c.toBlob(ok, 'image/jpeg', 0.8))
    return b ? new Uint8Array(await b.arrayBuffer()) : new Uint8Array()
  } catch {
    return new Uint8Array()
  } finally {
    v.removeAttribute('src')
    URL.revokeObjectURL(url)
  }
}

/** Reduce una foto a un JPEG liviano respetando la orientación EXIF. Al re-codificar se pierde el EXIF, pero el KMZ ya lleva las coordenadas en el KML. */
export async function reducirJpeg(archivo: Blob, maxLado = 1600, calidad = 0.82): Promise<Uint8Array> {
  const bmp = await createImageBitmap(archivo, { imageOrientation: 'from-image' })
  const k = Math.min(1, maxLado / Math.max(bmp.width, bmp.height))
  const w = Math.round(bmp.width * k), h = Math.round(bmp.height * k)
  const c = document.createElement('canvas')
  c.width = w
  c.height = h
  c.getContext('2d')!.drawImage(bmp, 0, 0, w, h)
  bmp.close()
  const b: Blob = await new Promise((ok, mal) => c.toBlob((x) => (x ? ok(x) : mal(new Error('toBlob'))), 'image/jpeg', calidad))
  return new Uint8Array(await b.arrayBuffer())
}
