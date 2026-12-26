/**
 * El selector de fotos de Android (el que abre `accept="image/*"`) entrega una copia sin las
 * coordenadas GPS. Sin `accept`, Chrome ofrece "Archivos", que entrega el original.
 */
export const esAndroid = (ua: string) => /android/i.test(ua)

export const esVideo = (f: { name: string; type: string }) =>
  f.type.startsWith('video/') || /\.(mp4|mov|m4v|3gp)$/i.test(f.name)

/** Extensión con la que se comparte el video. */
export const extensionVideo = (f: { name: string; type: string }) =>
  /\.(mp4|mov|m4v|3gp)$/i.exec(f.name)?.[0].toLowerCase() ?? (f.type === 'video/quicktime' ? '.mov' : '.mp4')

/** Sin `accept`, en Android se puede elegir cualquier archivo: se dejan solo las fotos. */
export const esFoto = (f: { name: string; type: string }) =>
  f.type.startsWith('image/') || /\.(jpe?g|heic|heif|png|webp|tiff?)$/i.test(f.name)
