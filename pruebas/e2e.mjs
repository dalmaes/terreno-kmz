// Prueba de navegador: cargar fotos con GPS y comprobar mapa y KMZ. Uso: node pruebas/e2e.mjs
import { chromium } from 'playwright-core'
import piexif from 'piexifjs'
import { spawn } from 'node:child_process'
import { unzipSync, strFromU8 } from 'fflate'
import fs from 'node:fs'

const srv = spawn('npx', ['vite', 'preview', '--port', '4177', '--strictPort'], { shell: true, stdio: 'ignore' })
await new Promise((r) => setTimeout(r, 4000))
const browser = await chromium.launch({ channel: 'msedge', args: ['--use-gl=swiftshader', '--enable-unsafe-swiftshader'] })
let ok = false
try {
  const ctx = await browser.newContext({ acceptDownloads: true })
  const page = await ctx.newPage()
  const errores = []
  page.on('pageerror', (e) => errores.push(e.message))
  await page.addInitScript(() => { navigator.canShare = () => false })
  await page.goto('http://localhost:4177/')
  const base = await page.evaluate(() => { const c = document.createElement('canvas'); c.width = 400; c.height = 300; const g = c.getContext('2d'); g.fillStyle = '#c33'; g.fillRect(0, 0, 400, 300); return c.toDataURL('image/jpeg', 0.8) })
  const mk = (lat, lon, fecha) => {
    const g = { [piexif.GPSIFD.GPSLatitudeRef]: lat < 0 ? 'S' : 'N', [piexif.GPSIFD.GPSLatitude]: piexif.GPSHelper.degToDmsRational(Math.abs(lat)), [piexif.GPSIFD.GPSLongitudeRef]: lon < 0 ? 'W' : 'E', [piexif.GPSIFD.GPSLongitude]: piexif.GPSHelper.degToDmsRational(Math.abs(lon)) }
    const x = { [piexif.ExifIFD.DateTimeOriginal]: fecha }
    const s = piexif.insert(piexif.dump({ '0th': {}, Exif: x, GPS: g }), base)
    return Buffer.from(s.split(',')[1], 'base64')
  }
  const archivos = [
    { name: 'a.jpg', mimeType: 'image/jpeg', buffer: mk(-36.822014, -73.027428, '2026:12:08 20:39:15') },
    { name: 'b.jpg', mimeType: 'image/jpeg', buffer: mk(-36.785053, -73.019111, '2026:12:08 20:39:15') },
    { name: 'sin.jpg', mimeType: 'image/jpeg', buffer: Buffer.from(base.split(',')[1], 'base64') },
  ]
  await page.setInputFiles('input[type=file]', archivos)
  await page.waitForFunction(() => document.querySelectorAll('.maplibregl-marker').length === 2, null, { timeout: 15000 })
  const log = await page.locator('pre').innerText()
  console.log(log)
  const nombres = await page.evaluate(() => [...document.querySelectorAll('.maplibregl-marker')].length)
  console.log('marcadores:', nombres, '| sin coordenadas avisado:', /sin\.jpg.*SIN COORDENADAS/.test(log))
  await page.locator('.maplibregl-marker').first().click()
  await page.waitForSelector('.maplibregl-popup img', { timeout: 5000 })
  const popup = await page.locator('.maplibregl-popup').innerText()
  console.log('popup:', JSON.stringify(popup))
  await page.getByPlaceholder(/Terreno/).fill('Campaña: pozos/norte')
  const [dl] = await Promise.all([page.waitForEvent('download'), page.getByText('2. Generar').click()])
  console.log('archivo descargado:', dl.suggestedFilename())
  const p = 'pruebas/salida/prueba.kmz'; fs.mkdirSync('pruebas/salida', { recursive: true }); await dl.saveAs(p)
  const z = unzipSync(new Uint8Array(fs.readFileSync(p)))
  const kml = strFromU8(z['doc.kml'])
  console.log('archivos KMZ:', Object.keys(z).join(', '))
  console.log('nombres KML:', [...kml.matchAll(/<name>([^<]*)<\/name>/g)].map((m) => m[1]).join(' | '))
  console.log('errores de página:', errores.length ? errores : 'ninguno')
  ok = nombres === 2 && dl.suggestedFilename() === 'Campaña pozos norte.kmz' && /<name>Campaña: pozos\/norte<\/name>/.test(kml) && /<name>26-12-08 20\.39<\/name>/.test(kml) && Object.keys(z).length === 3 && !errores.length
} finally {
  await browser.close()
  spawn('taskkill', ['/pid', String(srv.pid), '/t', '/f'], { shell: true, stdio: 'ignore' })
}
console.log(ok ? 'RESULTADO: OK' : 'RESULTADO: FALLO')
process.exit(ok ? 0 : 1)
