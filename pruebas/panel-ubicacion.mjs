// Prueba del panel contraíble y de la ubicación GPS. Uso: node pruebas/panel-ubicacion.mjs
import { chromium } from 'playwright-core'
import piexif from 'piexifjs'
import { spawn } from 'node:child_process'
import fs from 'node:fs'

fs.mkdirSync('pruebas/salida', { recursive: true })
const LAT = -36.822014, LON = -73.027428
const srv = spawn('npx', ['vite', 'preview', '--port', '4177', '--strictPort'], { shell: true, stdio: 'ignore' })
await new Promise((r) => setTimeout(r, 4000))
const browser = await chromium.launch({ channel: 'msedge', args: ['--use-gl=swiftshader', '--enable-unsafe-swiftshader'] })
let fallos = 0
const chequeo = (n, ok, d = '') => { console.log(`${ok ? 'OK  ' : 'FALLA'}  ${n}${d ? ' — ' + d : ''}`); if (!ok) fallos++ }

async function conFoto(page) {
  await page.goto('http://localhost:4177/')
  await page.getByRole('heading', { name: 'Proyectos' }).waitFor()
  await page.getByRole('button', { name: 'Crear proyecto' }).click()
  await page.waitForSelector('.maplibregl-canvas')
  const base = await page.evaluate(() => { const c = document.createElement('canvas'); c.width = 60; c.height = 40; c.getContext('2d').fillRect(0, 0, 60, 40); return c.toDataURL('image/jpeg') })
  const g = { [piexif.GPSIFD.GPSLatitudeRef]: 'S', [piexif.GPSIFD.GPSLatitude]: piexif.GPSHelper.degToDmsRational(-LAT), [piexif.GPSIFD.GPSLongitudeRef]: 'W', [piexif.GPSIFD.GPSLongitude]: piexif.GPSHelper.degToDmsRational(-LON) }
  const foto = Buffer.from(piexif.insert(piexif.dump({ '0th': {}, Exif: { [piexif.ExifIFD.DateTimeOriginal]: '2026:12:08 20:39:15' }, GPS: g }), base).split(',')[1], 'base64')
  await page.setInputFiles('input[type=file]', [{ name: 'a.jpg', mimeType: 'image/jpeg', buffer: foto }])
  await page.waitForFunction(() => document.querySelectorAll('.punto').length === 1)
}
const altoMapa = (page) => page.locator('.zona-mapa').evaluate((e) => e.getBoundingClientRect().height)
const centro = async (loc) => { const b = await loc.boundingBox(); return { x: b.x + b.width / 2, y: b.y + b.height / 2 } }

try {
  // ---------- panel ----------
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 1, isMobile: true, hasTouch: true, permissions: ['geolocation'], geolocation: { latitude: LAT, longitude: LON, accuracy: 120 } })
  const page = await ctx.newPage()
  const errores = []
  page.on('pageerror', (e) => errores.push(e.message))
  await conFoto(page)
  await page.waitForTimeout(1000)
  const alto0 = await altoMapa(page)
  await page.getByRole('button', { name: 'Contraer el panel de fotos' }).click()
  await page.waitForTimeout(600)
  const alto1 = await altoMapa(page)
  chequeo('al tocar la manilla el panel se contrae', await page.locator('.hoja.contraida').count() === 1)
  chequeo('el mapa gana espacio', alto1 > alto0 + 200, `${Math.round(alto0)} px -> ${Math.round(alto1)} px`)
  chequeo('contraído: no se ve la lista ni los botones, sí el nombre y las fotos', !(await page.locator('.cuerpo').isVisible()) && !(await page.getByRole('button', { name: /Compartir KMZ/ }).isVisible()) && /1 foto/.test(await page.locator('.mini').innerText()), await page.locator('.mini').innerText())
  chequeo('contraído: se siguen viendo los botones Proyectos y Mapas', await page.getByRole('button', { name: 'Volver a la lista de proyectos' }).isVisible() && await page.getByRole('button', { name: 'Mapas de fondo' }).isVisible())
  await page.screenshot({ path: 'pruebas/salida/panel-contraido.png' })
  await page.getByRole('button', { name: 'Abrir el panel de fotos' }).click()
  await page.waitForTimeout(600)
  chequeo('al tocar de nuevo se abre', await page.locator('.hoja.contraida').count() === 0 && await page.locator('.cuerpo').isVisible())
  // arrastre con el dedo
  const m = await centro(page.locator('.manilla'))
  chequeo('la flecha del panel se ve', await page.locator('.manilla svg').isVisible())
  await page.mouse.move(m.x, m.y); await page.mouse.down(); await page.mouse.move(m.x, m.y + 30, { steps: 4 })
  const sigue = await page.locator('.hoja').evaluate((e) => e.style.transform)
  chequeo('mientras se arrastra el panel sigue al dedo', /translateY\((2\d|3\d)/.test(sigue), sigue)
  await page.mouse.move(m.x, m.y + 70, { steps: 6 }); await page.mouse.up()
  await page.waitForTimeout(500)
  chequeo('arrastrar hacia abajo contrae', await page.locator('.hoja.contraida').count() === 1)
  const m2 = await centro(page.locator('.manilla'))
  chequeo('contraído: la flecha apunta hacia arriba', (await page.locator('.manilla svg').evaluate((e) => getComputedStyle(e).transform)) !== 'none')
  // se puede arrastrar desde la barra baja entera, no solo desde la línea
  const barra = await centro(page.locator('.mini'))
  await page.mouse.move(barra.x, barra.y); await page.mouse.down(); await page.mouse.move(barra.x, barra.y - 70, { steps: 6 }); await page.mouse.up()
  await page.waitForTimeout(500)
  chequeo('arrastrar hacia arriba abre', await page.locator('.hoja.contraida').count() === 0 && (await page.locator('.hoja').evaluate((e) => e.style.transform)) === '')
  await page.keyboard.press('Tab')
  await page.locator('.manilla').focus(); await page.keyboard.press('Enter'); await page.waitForTimeout(500)
  chequeo('con el teclado también se contrae', await page.locator('.hoja.contraida').count() === 1)
  await page.locator('.manilla').focus(); await page.keyboard.press('Enter'); await page.waitForTimeout(500)

  // ---------- ubicación ----------
  chequeo('antes de activar no hay punto de ubicación', await page.locator('.yo').count() === 0)
  await page.getByRole('button', { name: 'Mostrar mi ubicación' }).click()
  await page.waitForSelector('.yo', { timeout: 10000 })
  await page.waitForTimeout(1500)
  chequeo('el botón queda activado', (await page.getByRole('button', { name: 'Mostrar mi ubicación' }).getAttribute('aria-pressed')) === 'true')
  const yo = await centro(page.locator('.yo')), punto = await centro(page.locator('.punto'))
  chequeo('el punto de ubicación coincide con la foto tomada en el mismo lugar (±2 px)', Math.abs(yo.x - punto.x) <= 2 && Math.abs(yo.y - punto.y) <= 2, `yo (${yo.x.toFixed(1)}, ${yo.y.toFixed(1)}) foto (${punto.x.toFixed(1)}, ${punto.y.toFixed(1)})`)
  // círculo de precisión (120 m): el interior se ve más azul que el exterior
  const shot = await page.screenshot({ path: 'pruebas/salida/ubicacion.png' })
  const px = await page.evaluate(async ({ b64, x, y }) => {
    const im = new Image(); im.src = 'data:image/png;base64,' + b64; await im.decode()
    const c = document.createElement('canvas'); c.width = im.width; c.height = im.height; const g = c.getContext('2d'); g.drawImage(im, 0, 0)
    const f = (xx, yy) => Array.from(g.getImageData(Math.round(xx), Math.round(yy), 1, 1).data.slice(0, 3))
    return { dentro: f(x + 32, y + 8), fuera: f(Math.min(x + 170, im.width - 5), y + 8) }
  }, { b64: shot.toString('base64'), x: yo.x, y: yo.y })
  const azul = (c) => c[2] - c[0]
  chequeo('se dibuja el círculo de precisión alrededor del punto', azul(px.dentro) > azul(px.fuera) + 8, `dentro RGB ${px.dentro} fuera RGB ${px.fuera}`)
  chequeo('hay un botón para centrar en mí', await page.getByRole('button', { name: 'Centrar el mapa en mí' }).count() === 1)
  // el mapa no sigue a la persona: se mueve la posición lejos y el mapa se queda
  await ctx.setGeolocation({ latitude: LAT + 0.01, longitude: LON, accuracy: 20 })
  await page.waitForTimeout(2500)
  const yo2 = await centro(page.locator('.yo'))
  const fuera = yo2.y < 0 || yo2.y > 844 || Math.abs(yo2.y - yo.y) > 50
  chequeo('al moverse la persona el punto se mueve y el mapa no la sigue solo', fuera, `antes y=${yo.y.toFixed(0)}, ahora y=${yo2.y.toFixed(0)}`)
  await page.getByRole('button', { name: 'Centrar el mapa en mí' }).click()
  await page.waitForTimeout(1200)
  const yo3 = await centro(page.locator('.yo'))
  chequeo('«Centrar» lleva el mapa a la persona', yo3.y > 150 && yo3.y < 600 && Math.abs(yo3.x - 195) < 15, `(${yo3.x.toFixed(0)}, ${yo3.y.toFixed(0)})`)
  await page.getByRole('button', { name: 'Mostrar mi ubicación' }).click()
  await page.waitForTimeout(400)
  chequeo('otro toque apaga la ubicación', await page.locator('.yo').count() === 0 && await page.getByRole('button', { name: 'Centrar el mapa en mí' }).count() === 0)
  chequeo('sin errores de página', errores.length === 0, errores.join(' | '))
  await ctx.close()

  // ---------- sin permiso ----------
  const ctx2 = await browser.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true })
  const page2 = await ctx2.newPage()
  await page2.addInitScript(() => { navigator.geolocation.watchPosition = (_ok, err) => { setTimeout(() => err({ code: 1, message: 'denied' }), 50); return 1 }; navigator.geolocation.clearWatch = () => {} })
  await conFoto(page2)
  await page2.getByRole('button', { name: 'Mostrar mi ubicación' }).click()
  await page2.getByText('No hay permiso de ubicación').waitFor({ timeout: 5000 })
  chequeo('sin permiso: avisa cómo resolverlo y no deja un punto', await page2.locator('.yo').count() === 0)
  await ctx2.close()
} finally {
  await browser.close()
  spawn('taskkill', ['/pid', String(srv.pid), '/t', '/f'], { shell: true, stdio: 'ignore' })
}
console.log(fallos ? `RESULTADO: FALLO (${fallos})` : 'RESULTADO: OK')
process.exit(fallos ? 1 : 0)
