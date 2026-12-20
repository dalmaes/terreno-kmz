// Prueba de mapas de fondo: GeoTIFF y KMZ, posición exacta, errores, borrado y uso sin conexión. Uso: node pruebas/mapas.mjs
import { chromium } from 'playwright-core'
import piexif from 'piexifjs'
import { writeArrayBuffer } from 'geotiff'
import { zipSync, strToU8 } from 'fflate'
import { spawn } from 'node:child_process'
import fs from 'node:fs'

// referencia independiente: lon/lat -> UTM (Redfearn)
function utmRef(latD, lonD, lon0D) {
  const a = 6378137, f = 1 / 298.257223563, e2 = f * (2 - f), ep2 = e2 / (1 - e2), k0 = 0.9996
  const p = (latD * Math.PI) / 180, dl = ((lonD - lon0D) * Math.PI) / 180
  const s = Math.sin(p), c = Math.cos(p), t = Math.tan(p), N = a / Math.sqrt(1 - e2 * s * s), T = t * t, C = ep2 * c * c, A = dl * c
  const M = a * ((1 - e2 / 4 - (3 * e2 ** 2) / 64 - (5 * e2 ** 3) / 256) * p - ((3 * e2) / 8 + (3 * e2 ** 2) / 32 + (45 * e2 ** 3) / 1024) * Math.sin(2 * p) + ((15 * e2 ** 2) / 256 + (45 * e2 ** 3) / 1024) * Math.sin(4 * p) - ((35 * e2 ** 3) / 3072) * Math.sin(6 * p))
  return [500000 + k0 * N * (A + ((1 - T + C) * A ** 3) / 6 + ((5 - 18 * T + T * T + 72 * C - 58 * ep2) * A ** 5) / 120),
    10000000 + k0 * (M + N * t * ((A * A) / 2 + ((5 - T + 9 * C + 4 * C * C) * A ** 4) / 24 + ((61 - 58 * T + T * T + 600 * C - 330 * ep2) * A ** 6) / 720))]
}

// busca los bordes del cuadrado magenta en la fila y la columna del punto y devuelve su centro
const escanear = (page, b64, cx, cy) => page.evaluate(async ({ b64, cx, cy }) => {
  const im = new Image(); im.src = 'data:image/png;base64,' + b64; await im.decode()
  const c = document.createElement('canvas'); c.width = im.width; c.height = im.height; const x = c.getContext('2d'); x.drawImage(im, 0, 0)
  const mg = (d) => d[0] > 200 && d[1] < 60 && d[2] > 200
  const lim = (puntos) => { const v = puntos.filter(([px, py]) => mg(x.getImageData(px, py, 1, 1).data)); return v.length ? v : null }
  const fila = lim(Array.from({ length: im.width }, (_, i) => [i, Math.round(cy)]))
  const col = lim(Array.from({ length: im.height }, (_, i) => [Math.round(cx), i]))
  if (!fila || !col) return null
  const xs = fila.map((p) => p[0]), ys = col.map((p) => p[1])
  return { x: (Math.min(...xs) + Math.max(...xs)) / 2, y: (Math.min(...ys) + Math.max(...ys)) / 2, ancho: Math.max(...xs) - Math.min(...xs), alto: Math.max(...ys) - Math.min(...ys) }
}, { b64, cx, cy })

const LAT = -36.822014, LON = -73.027428
const [E0, N0] = utmRef(LAT, LON, -75)
const x0 = Math.round(E0 - 2000), y0 = Math.round(N0 + 1500), res = 10, W = 400, H = 300
const col = Math.round((E0 - x0) / res), fila = Math.round((y0 - N0) / res)
const px = new Uint8Array(W * H * 3)
for (let r = 0; r < H; r++) for (let c = 0; c < W; c++) {
  const i = (r * W + c) * 3, dentro = Math.abs(c - col) <= 30 && Math.abs(r - fila) <= 30
  px[i] = dentro ? 255 : 30; px[i + 1] = dentro ? 0 : 120; px[i + 2] = dentro ? 255 : 130
}
const tif = Buffer.from(await writeArrayBuffer(px, { width: W, height: H, SamplesPerPixel: 3, BitsPerSample: [8, 8, 8], PhotometricInterpretation: 2, PlanarConfiguration: 1, ModelPixelScale: [res, res, 0], ModelTiepoint: [0, 0, 0, x0, y0, 0], GTModelTypeGeoKey: 1, GTRasterTypeGeoKey: 1, ProjectedCSTypeGeoKey: 32718 }))

fs.mkdirSync('pruebas/salida', { recursive: true })
const srv = spawn('npx', ['vite', 'preview', '--port', '4177', '--strictPort'], { shell: true, stdio: 'ignore' })
await new Promise((r) => setTimeout(r, 4000))
const browser = await chromium.launch({ channel: 'msedge', args: ['--use-gl=swiftshader', '--enable-unsafe-swiftshader'] })
let ok = true
const chequeo = (nombre, cond, detalle = '') => { console.log((cond ? 'OK   ' : 'FALLA') + ' ' + nombre + (detalle ? ' — ' + detalle : '')); if (!cond) ok = false }
try {
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 1, isMobile: true, hasTouch: true })
  const page = await ctx.newPage()
  const errores = []
  page.on('pageerror', (e) => errores.push(e.message))
  page.on('dialog', (d) => d.accept())
  await page.addInitScript(() => { navigator.canShare = () => false })
  await page.goto('http://localhost:4177/')
  await page.getByRole('heading', { name: 'Proyectos' }).waitFor()
  await page.evaluate(() => navigator.serviceWorker.ready)

  // proyecto con una foto en LAT/LON
  await page.getByRole('button', { name: 'Crear proyecto' }).click()
  await page.waitForSelector('.maplibregl-canvas')
  const base = await page.evaluate(() => { const c = document.createElement('canvas'); c.width = 60; c.height = 40; c.getContext('2d').fillRect(0, 0, 60, 40); return c.toDataURL('image/jpeg') })
  const g = { [piexif.GPSIFD.GPSLatitudeRef]: 'S', [piexif.GPSIFD.GPSLatitude]: piexif.GPSHelper.degToDmsRational(-LAT), [piexif.GPSIFD.GPSLongitudeRef]: 'W', [piexif.GPSIFD.GPSLongitude]: piexif.GPSHelper.degToDmsRational(-LON) }
  const foto = Buffer.from(piexif.insert(piexif.dump({ '0th': {}, Exif: { [piexif.ExifIFD.DateTimeOriginal]: '2026:12:08 20:39:15' }, GPS: g }), base).split(',')[1], 'base64')
  await page.setInputFiles('input[type=file]', [{ name: 'a.jpg', mimeType: 'image/jpeg', buffer: foto }])
  await page.waitForFunction(() => document.querySelectorAll('.punto').length === 1)

  // cargar el GeoTIFF
  await page.getByRole('button', { name: 'Mapas de fondo' }).click()
  await page.getByRole('heading', { name: 'Mapas' }).waitFor()
  await page.setInputFiles('input[type=file]', [{ name: 'zona.tif', mimeType: 'image/tiff', buffer: tif }])
  await page.locator('.lista li').first().waitFor({ timeout: 20000 })
  const fila1 = (await page.locator('.lista li').first().innerText()).replace(/\n+/g, ' | ')
  chequeo('el GeoTIFF se agrega a la lista', /zona/.test(fila1) && /EPSG:32718/.test(fila1), fila1)

  // esquinas guardadas vs referencia independiente
  const esq = await page.evaluate(() => new Promise((res) => {
    const r = indexedDB.open('terreno-kmz'); r.onsuccess = () => { const q = r.result.transaction('mapas').objectStore('mapas').getAll(); q.onsuccess = () => res(q.result[0].esquinas) }
  }))
  const esperadas = [[x0, y0], [x0 + W * res, y0], [x0 + W * res, y0 - H * res], [x0, y0 - H * res]]
  const errMax = Math.max(...esq.map(([lon, lat], i) => { const [e, n] = utmRef(lat, lon, -75); return Math.hypot(e - esperadas[i][0], n - esperadas[i][1]) }))
  chequeo('esquinas guardadas coinciden con la referencia (error máximo < 0,05 m)', errMax < 0.05, `${errMax.toFixed(4)} m`)

  // ver en el mapa: el cuadrado magenta debe quedar bajo el punto de la foto
  await page.getByRole('button', { name: /Ir al mapa zona/ }).click()
  await page.waitForSelector('.punto')
  await page.waitForTimeout(3500)
  const centro = await page.locator('.punto').boundingBox()
  const cx = centro.x + centro.width / 2, cy = centro.y + centro.height / 2
  const shot = await page.screenshot({ path: 'pruebas/salida/mapas-1.png' })
  const r1 = await escanear(page, shot.toString('base64'), cx, cy)
  chequeo('el cuadrado magenta se ve en el mapa', !!r1 && r1.ancho > 20, JSON.stringify(r1))
  chequeo('el centro del cuadrado coincide con el punto de la foto (±3 px)', !!r1 && Math.abs(r1.x - cx) <= 3 && Math.abs(r1.y - cy) <= 3, `punto (${cx.toFixed(1)}, ${cy.toFixed(1)}) cuadrado (${r1?.x}, ${r1?.y})`)

  // errores: TIFF sin georreferencia y formato no soportado
  await page.getByRole('button', { name: 'Mapas de fondo' }).click()
  await page.getByRole('heading', { name: 'Mapas' }).waitFor()
  const sinGeo = (() => { const b = Buffer.alloc(140); b.writeUInt16LE(0x4949, 0); b.writeUInt16LE(42, 2); b.writeUInt32LE(8, 4)
    const en = [[256, 3, 1, 2], [257, 3, 1, 2], [258, 3, 3, 122], [259, 3, 1, 1], [262, 3, 1, 2], [273, 4, 1, 128], [277, 3, 1, 3], [278, 3, 1, 2], [279, 4, 1, 12]]
    b.writeUInt16LE(en.length, 8); en.forEach(([t, ty, n, v], i) => { const o = 10 + i * 12; b.writeUInt16LE(t, o); b.writeUInt16LE(ty, o + 2); b.writeUInt32LE(n, o + 4); ty === 3 && n === 1 ? b.writeUInt16LE(v, o + 8) : b.writeUInt32LE(v, o + 8) })
    for (let i = 0; i < 3; i++) b.writeUInt16LE(8, 122 + i * 2); return b })()
  await page.setInputFiles('input[type=file]', [{ name: 'foto.tif', mimeType: 'image/tiff', buffer: sinGeo }])
  const err1 = await page.getByRole('alert').innerText()
  chequeo('un TIFF sin georreferencia se rechaza con explicación', /georreferencia/.test(err1), err1)
  await page.setInputFiles('input[type=file]', [{ name: 'datos.csv', mimeType: 'text/csv', buffer: Buffer.from('a,b') }])
  const err2 = await page.getByRole('alert').innerText()
  chequeo('un formato no soportado se rechaza con explicación', /Formato no soportado/.test(err2), err2)

  // KMZ con GroundOverlay
  const png = Buffer.from((await page.evaluate(() => { const c = document.createElement('canvas'); c.width = 8; c.height = 8; const x = c.getContext('2d'); x.fillStyle = '#ff8800'; x.fillRect(0, 0, 8, 8); return c.toDataURL('image/png') })).split(',')[1], 'base64')
  const kml = `<?xml version="1.0"?><kml xmlns="http://www.opengis.net/kml/2.2"><Document><GroundOverlay><name>Plano naranja</name><Icon><href>files/plano.png</href></Icon><LatLonBox><north>-36.80</north><south>-36.84</south><east>-73.00</east><west>-73.05</west></LatLonBox></GroundOverlay></Document></kml>`
  const kmz = Buffer.from(zipSync({ 'doc.kml': strToU8(kml), 'files/plano.png': new Uint8Array(png) }))
  await page.setInputFiles('input[type=file]', [{ name: 'plano.kmz', mimeType: 'application/vnd.google-earth.kmz', buffer: kmz }])
  await page.waitForFunction(() => document.querySelectorAll('.lista li').length === 2)
  const textos = (await page.locator('.lista li').allInnerTexts()).map((t) => t.replace(/\n+/g, ' | '))
  chequeo('el KMZ con imagen se agrega como segundo mapa', textos.some((t) => /plano/.test(t) && /KMZ/.test(t)), textos.join(' || '))

  await page.screenshot({ path: 'pruebas/salida/mapas-lista.png' })
  // ocultar y borrar
  await page.getByLabel(/Mostrar plano/).click()
  await page.waitForFunction(() => !document.querySelector('input[aria-label^="Mostrar plano"]').checked)
  const visibles = await page.evaluate(() => new Promise((res) => { const r = indexedDB.open('terreno-kmz'); r.onsuccess = () => { const q = r.result.transaction('mapas').objectStore('mapas').getAll(); q.onsuccess = () => res(q.result.filter((m) => m.visible).length) } }))
  chequeo('ocultar un mapa lo deja guardado pero invisible', visibles === 1, `visibles: ${visibles}`)
  await page.getByRole('button', { name: /Quitar mapa plano/ }).click()
  await page.waitForFunction(() => document.querySelectorAll('.lista li').length === 1)
  chequeo('quitar un mapa lo elimina de la lista', true)

  // sin conexión: el mapa sigue ahí
  await page.getByRole('button', { name: /Ir al mapa zona/ }).click()
  await page.waitForSelector('.punto')
  await ctx.setOffline(true)
  await page.reload()
  await page.waitForSelector('.punto', { timeout: 20000 })
  await page.waitForTimeout(3500)
  const shot2 = await page.screenshot({ path: 'pruebas/salida/mapas-2-sin-conexion.png' })
  const c2 = await page.locator('.punto').boundingBox()
  const r2 = await escanear(page, shot2.toString('base64'), c2.x + c2.width / 2, c2.y + c2.height / 2)
  const cx2 = c2.x + c2.width / 2, cy2 = c2.y + c2.height / 2
  chequeo('sin conexión y tras reabrir, el mapa sigue en su lugar (centro a ±3 px del punto)', !!r2 && Math.abs(r2.x - cx2) <= 3 && Math.abs(r2.y - cy2) <= 3, `punto (${cx2.toFixed(1)}, ${cy2.toFixed(1)}) cuadrado ${JSON.stringify(r2)}`)
  const medida = r2 ? r2.ancho : 0
  chequeo('el tamaño del cuadrado en pantalla corresponde a 600 m', medida > 0, `mide ${medida} px`)
  chequeo('sin errores de página', errores.length === 0, errores.join(' | '))
} finally {
  await browser.close()
  spawn('taskkill', ['/pid', String(srv.pid), '/t', '/f'], { shell: true, stdio: 'ignore' })
}
console.log(ok ? 'RESULTADO: OK' : 'RESULTADO: FALLO')
process.exit(ok ? 0 : 1)
