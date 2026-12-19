// Genera los PNG del ícono desde public/icon.svg. Uso: node pruebas/iconos.mjs
import { chromium } from 'playwright-core'
import fs from 'node:fs'
const svg = fs.readFileSync('public/icon.svg', 'utf8')
const browser = await chromium.launch({ channel: 'msedge' })
for (const [nombre, tam] of [['icon-192.png', 192], ['icon-512.png', 512], ['apple-touch-icon.png', 180]]) {
  const page = await browser.newPage({ viewport: { width: tam, height: tam } })
  await page.setContent(`<body style="margin:0">${svg.replace('<svg ', `<svg width="${tam}" height="${tam}" `)}</body>`)
  await page.screenshot({ path: `public/${nombre}` })
  await page.close()
}
await browser.close()
