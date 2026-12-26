/**
 * El selector de fotos de Android (el que abre `accept="image/*"`) entrega una copia sin las
 * coordenadas GPS. Sin `accept`, Chrome ofrece "Archivos", que entrega el original.
 */
export const esAndroid = (ua: string) => /android/i.test(ua)

/** Sin `accept`, en Android se puede elegir cualquier archivo: se dejan solo las fotos. */
export const esFoto = (f: { name: string; type: string }) =>
  f.type.startsWith('image/') || /\.(jpe?g|heic|heif|png|webp|tiff?)$/i.test(f.name)
