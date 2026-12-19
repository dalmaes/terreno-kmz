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
