// Prueba sin conexión: se abre la app con internet (se guarda en caché), se corta la red, se recarga y se usa. Uso: node pruebas/offline.mjs
import { chromium } from 'playwright-core'
import piexif from 'piexifjs'
import { spawn } from 'node:child_process'
import { unzipSync } from 'fflate'
import fs from 'node:fs'

const srv = spawn('npx', ['vite', 'preview', '--port', '4177', '--strictPort'], { shell: true, stdio: 'ignore' })
await new Promise((r) => setTimeout(r, 4000))
const browser = await chromium.launch({ channel: 'msedge', args: ['--use-gl=swiftshader', '--enable-unsafe-swiftshader'] })
let ok = false
try {
  const ctx = await browser.newContext({ acceptDownloads: true, viewport: { width: 390, height: 844 } })
  const page = await ctx.newPage()
  const errores = []
  page.on('pageerror', (e) => errores.push(e.message))
  await page.addInitScript(() => { navigator.canShare = () => false })
  await page.goto('http://localhost:4177/')
  await page.getByRole('heading', { name: 'Proyectos' }).waitFor()
  await page.evaluate(() => navigator.serviceWorker.ready)
  await page.waitForTimeout(3000) // deja terminar el guardado en caché
  const cacheados = await page.evaluate(async () => (await Promise.all((await caches.keys()).map(async (k) => (await (await caches.open(k)).keys()).length))).reduce((a, b) => a + b, 0))
  console.log('archivos en caché:', cacheados)

  await ctx.setOffline(true)
  await page.goto('http://localhost:4177/') // recarga sin red y sin servidor del que fiarse
  await page.getByRole('heading', { name: 'Proyectos' }).waitFor({ timeout: 15000 })
  await page.getByRole('button', { name: 'Crear proyecto' }).click()
  await page.waitForSelector('.maplibregl-canvas', { timeout: 15000 })
  console.log('abre sin conexión y crea un proyecto: sí | fuente:', await page.evaluate(() => getComputedStyle(document.body).fontFamily.slice(0, 28)))

  const base = await page.evaluate(() => { const c = document.createElement('canvas'); c.width = 600; c.height = 450; c.getContext('2d').fillRect(0, 0, 600, 450); return c.toDataURL('image/jpeg', 0.8) })
  const g = { [piexif.GPSIFD.GPSLatitudeRef]: 'S', [piexif.GPSIFD.GPSLatitude]: piexif.GPSHelper.degToDmsRational(36.822014), [piexif.GPSIFD.GPSLongitudeRef]: 'W', [piexif.GPSIFD.GPSLongitude]: piexif.GPSHelper.degToDmsRational(73.027428) }
  const buf = Buffer.from(piexif.insert(piexif.dump({ '0th': {}, Exif: { [piexif.ExifIFD.DateTimeOriginal]: '2026:12:08 20:39:15' }, GPS: g }), base).split(',')[1], 'base64')
  await page.setInputFiles('input[type=file]', [{ name: 'a.jpg', mimeType: 'image/jpeg', buffer: buf }])
  await page.waitForFunction(() => document.querySelectorAll('.punto').length === 1, null, { timeout: 15000 })
  console.log('importa foto y la pone en el mapa sin conexión: sí')
  const [dl] = await Promise.all([page.waitForEvent('download'), page.getByRole('button', { name: /Compartir KMZ/ }).click()])
  await dl.saveAs('pruebas/salida/offline.kmz')
  const z = unzipSync(new Uint8Array(fs.readFileSync('pruebas/salida/offline.kmz')))
  console.log('genera el KMZ sin conexión:', Object.keys(z).join(', '))
  await page.waitForTimeout(1500)
  await page.screenshot({ path: 'pruebas/salida/offline.png' })
  ok = Object.keys(z).length === 2
} finally {
  await browser.close()
  spawn('taskkill', ['/pid', String(srv.pid), '/t', '/f'], { shell: true, stdio: 'ignore' })
}
console.log(ok ? 'RESULTADO: OK' : 'RESULTADO: FALLO')
process.exit(ok ? 0 : 1)
