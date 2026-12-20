// Prueba de navegador: cargar fotos con GPS, mapa, lista, KMZ y capturas. Uso: node pruebas/e2e.mjs
import { chromium } from 'playwright-core'
import piexif from 'piexifjs'
import { spawn } from 'node:child_process'
import { unzipSync, strFromU8 } from 'fflate'
import fs from 'node:fs'

fs.mkdirSync('pruebas/salida', { recursive: true })
const srv = spawn('npx', ['vite', 'preview', '--port', '4177', '--strictPort'], { shell: true, stdio: 'ignore' })
await new Promise((r) => setTimeout(r, 4000))
const browser = await chromium.launch({ channel: 'msedge', args: ['--use-gl=swiftshader', '--enable-unsafe-swiftshader'] })
let ok = false
try {
  const ctx = await browser.newContext({ acceptDownloads: true, viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true })
  const page = await ctx.newPage()
  const errores = []
  page.on('pageerror', (e) => errores.push(e.message))
  await page.addInitScript(() => { navigator.canShare = () => false })
  page.on('dialog', (d) => d.accept())
  await page.goto('http://localhost:4177/')
  await page.getByRole('heading', { name: 'Proyectos' }).waitFor()
  await page.screenshot({ path: 'pruebas/salida/0-lista-vacia.png' })
  await page.getByLabel('Nombre del proyecto nuevo').fill('Pozos norte')
  await page.getByRole('button', { name: 'Crear proyecto' }).click()
  await page.waitForSelector('.maplibregl-canvas')
  await page.screenshot({ path: 'pruebas/salida/1-vacio.png' })

  const base = await page.evaluate(() => {
    const c = document.createElement('canvas'); c.width = 600; c.height = 450; const g = c.getContext('2d')
    const gr = g.createLinearGradient(0, 0, 600, 450); gr.addColorStop(0, '#6b8f71'); gr.addColorStop(1, '#c9b27c'); g.fillStyle = gr; g.fillRect(0, 0, 600, 450)
    return c.toDataURL('image/jpeg', 0.8)
  })
  const mk = (lat, lon, fecha) => {
    const g = { [piexif.GPSIFD.GPSLatitudeRef]: lat < 0 ? 'S' : 'N', [piexif.GPSIFD.GPSLatitude]: piexif.GPSHelper.degToDmsRational(Math.abs(lat)), [piexif.GPSIFD.GPSLongitudeRef]: lon < 0 ? 'W' : 'E', [piexif.GPSIFD.GPSLongitude]: piexif.GPSHelper.degToDmsRational(Math.abs(lon)) }
    const s = piexif.insert(piexif.dump({ '0th': {}, Exif: { [piexif.ExifIFD.DateTimeOriginal]: fecha }, GPS: g }), base)
    return Buffer.from(s.split(',')[1], 'base64')
  }
  const jpg = (name, buffer) => ({ name, mimeType: 'image/jpeg', buffer })
  await page.setInputFiles('input[type=file]', [
    jpg('a.jpg', mk(-36.822014, -73.027428, '2026:12:08 20:39:15')),
    jpg('b.jpg', mk(-36.815328, -73.0318, '2026:12:08 20:39:15')),
    jpg('c.jpg', mk(-36.785053, -73.019111, '2026:12:19 17:34:02')),
    jpg('sin.jpg', Buffer.from(base.split(',')[1], 'base64')),
  ])
  await page.waitForFunction(() => document.querySelectorAll('.punto').length === 3, null, { timeout: 20000 })
  await page.waitForTimeout(1500)
  await page.screenshot({ path: 'pruebas/salida/2-fotos.png' })

  const log = await page.getByTestId('registro').textContent()
  const aviso = await page.locator('.aviso').innerText()
  console.log('aviso:', aviso)
  const filas = await page.locator('.lista li').count()
  console.log('puntos:', await page.locator('.punto').count(), '| filas:', filas)

  await page.locator('.lista .fila').nth(2).click()
  await page.waitForSelector('.maplibregl-popup img', { timeout: 5000 })
  await page.waitForTimeout(800)
  const activo = await page.locator('.punto.activo').innerText()
  console.log('al tocar la fila 3 se resalta el punto:', activo)
  await page.screenshot({ path: 'pruebas/salida/3-seleccion.png' })
  await page.locator('.punto').first().evaluate((el) => el.click())
  await page.waitForTimeout(600)
  const activo2 = await page.locator('.punto.activo').innerText()
  console.log('al tocar el punto 1 se resalta:', activo2)

  await page.locator('.lista .quitar').nth(1).click()
  await page.waitForFunction(() => document.querySelectorAll('.lista li').length === 2) // el borrado es asíncrono
  const tras = await page.locator('.lista li').count()
  console.log('filas tras quitar una:', tras)

  await page.getByLabel('Nombre del proyecto y del KMZ').fill('Campaña: pozos/norte')
  const [dl] = await Promise.all([page.waitForEvent('download'), page.getByRole('button', { name: /Compartir KMZ/ }).click()])
  console.log('archivo descargado:', dl.suggestedFilename())
  const p = 'pruebas/salida/prueba.kmz'; await dl.saveAs(p)
  const z = unzipSync(new Uint8Array(fs.readFileSync(p)))
  const kml = strFromU8(z['doc.kml'])
  console.log('archivos KMZ:', Object.keys(z).join(', '))
  console.log('nombres KML:', [...kml.matchAll(/<name>([^<]*)<\/name>/g)].map((m) => m[1]).join(' | '))
  // --- persistencia: se cierra y se vuelve a abrir la app ---
  await page.waitForTimeout(900) // el nombre se guarda 0,5 s después de escribirlo
  await page.reload()
  await page.waitForFunction(() => document.querySelectorAll('.punto').length === 2, null, { timeout: 15000 })
  const nombreTras = await page.getByLabel('Nombre del proyecto y del KMZ').inputValue()
  console.log('tras reabrir: puntos 2, nombre:', nombreTras)
  await page.getByRole('button', { name: 'Volver a la lista de proyectos' }).click()
  await page.getByRole('heading', { name: 'Proyectos' }).waitFor()
  const fila = await page.locator('.lista li').first().innerText()
  console.log('en la lista:', JSON.stringify(fila.replace(/\n+/g, ' | ')))
  await page.screenshot({ path: 'pruebas/salida/4-lista.png' })
  // --- navegación solo con botones: no se acumula historial, así que deslizar hacia atrás no cambia de pantalla ---
  const hist0 = await page.evaluate(() => history.length)
  await page.locator('.lista .fila').first().click()
  await page.waitForSelector('.maplibregl-canvas')
  await page.getByRole('button', { name: 'Mapas de fondo' }).click()
  await page.getByRole('heading', { name: 'Mapas' }).waitFor()
  await page.getByRole('button', { name: 'Volver al proyecto' }).click()
  await page.waitForSelector('.maplibregl-canvas')
  const hist1 = await page.evaluate(() => history.length)
  console.log('entradas de historial antes y después de navegar:', hist0, '->', hist1)
  // --- borrar todas las fotos: el proyecto queda, vacío ---
  await page.getByRole('button', { name: 'Borrar todas' }).click()
  await page.waitForFunction(() => document.querySelectorAll('.punto').length === 0 && document.querySelectorAll('.lista li').length === 0)
  const nombreTrasVaciar = await page.getByLabel('Nombre del proyecto y del KMZ').inputValue()
  const hayCompartir = await page.getByRole('button', { name: /Compartir KMZ/ }).count()
  await page.reload()
  await page.getByLabel('Nombre del proyecto y del KMZ').waitFor()
  const trasReabrir = await page.locator('.lista li').count()
  console.log('tras borrar todas: nombre', nombreTrasVaciar, '| botón compartir:', hayCompartir, '| fotos tras reabrir:', trasReabrir)
  await page.getByRole('button', { name: 'Volver a la lista de proyectos' }).click()
  await page.getByRole('heading', { name: 'Proyectos' }).waitFor()
  const filaVacia = await page.locator('.lista li').first().innerText()
  console.log('en la lista tras vaciar:', JSON.stringify(filaVacia.replace(/\n+/g, ' | ')))
  await page.locator('.lista .quitar').first().click()
  await page.waitForFunction(() => document.querySelectorAll('.lista li').length === 0)
  console.log('proyecto eliminado: la lista queda vacía')
  console.log('errores de página:', errores.length ? errores : 'ninguno')
  ok = filas === 3 && tras === 2 && activo === '3' && activo2 === '1' && /sin\.jpg.*SIN COORDENADAS/.test(log) && /sin\.jpg/.test(aviso) &&
    dl.suggestedFilename() === 'Campaña pozos norte.kmz' && /<name>Campaña: pozos\/norte<\/name>/.test(kml) &&
    /<name>26-12-19 17\.34<\/name>/.test(kml) && Object.keys(z).length === 3 && nombreTras === 'Campaña: pozos/norte' && /2 fotos · exportado/.test(fila) && !errores.length &&
    hist1 === hist0 && nombreTrasVaciar === 'Campaña: pozos/norte' && hayCompartir === 0 && trasReabrir === 0 && /^Campaña: pozos\/norte\n0 fotos|0 fotos/.test(filaVacia)
} finally {
  await browser.close()
  spawn('taskkill', ['/pid', String(srv.pid), '/t', '/f'], { shell: true, stdio: 'ignore' })
}
console.log(ok ? 'RESULTADO: OK' : 'RESULTADO: FALLO')
process.exit(ok ? 0 : 1)
