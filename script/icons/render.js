// Electron main-process script: rasterize the icon SVGs with Chromium.
// Usage: electron render.js <svg-dir> <out-dir>
// Writes <variant>-<size>.png and <variant>-<size>.rgba (raw RGBA), plus splash.rgba.
const { app, BrowserWindow } = require('electron')
const fs = require('fs')
const path = require('path')

const [svgDir, outDir] = process.argv.slice(2)
const sizes = [16, 24, 32, 48, 64, 128, 256, 512, 1024]
const variants = { prod: 'icon.svg', dev: 'icon-dev.svg', glyph: 'glyph.svg' }

function sized(svg, size) {
  return svg.replace('<svg ', `<svg width="${size}" height="${size}" `)
}

function toDataUrl(svg) {
  return 'data:image/svg+xml;base64,' + Buffer.from(svg).toString('base64')
}

async function rasterize(win, svg, size) {
  return win.webContents.executeJavaScript(`(async () => {
    const img = new Image()
    img.src = ${JSON.stringify(toDataUrl(sized(svg, size)))}
    await img.decode()
    const c = document.createElement('canvas')
    c.width = ${size}; c.height = ${size}
    const ctx = c.getContext('2d')
    ctx.drawImage(img, 0, 0, ${size}, ${size})
    const rgba = ctx.getImageData(0, 0, ${size}, ${size}).data
    let binary = ''
    for (let i = 0; i < rgba.length; i += 0x8000) {
      binary += String.fromCharCode.apply(null, rgba.subarray(i, i + 0x8000))
    }
    return { png: c.toDataURL('image/png'), rgba: btoa(binary) }
  })()`)
}

async function renderSplash(win, svg) {
  // 400x400 installer splash: the icon above the product name on white.
  return win.webContents.executeJavaScript(`(async () => {
    const img = new Image()
    img.src = ${JSON.stringify(toDataUrl(sized(svg, 220)))}
    await img.decode()
    const c = document.createElement('canvas')
    c.width = 400; c.height = 400
    const ctx = c.getContext('2d')
    ctx.fillStyle = '#FFFFFF'
    ctx.fillRect(0, 0, 400, 400)
    ctx.drawImage(img, 90, 60, 220, 220)
    ctx.fillStyle = '#1E293B'
    ctx.font = '600 30px "Segoe UI", sans-serif'
    ctx.textAlign = 'center'
    ctx.fillText('Lab Desktop', 200, 330)
    ctx.fillStyle = '#64748B'
    ctx.font = '400 16px "Segoe UI", sans-serif'
    ctx.fillText('Installing…', 200, 360)
    const rgba = ctx.getImageData(0, 0, 400, 400).data
    let binary = ''
    for (let i = 0; i < rgba.length; i += 0x8000) {
      binary += String.fromCharCode.apply(null, rgba.subarray(i, i + 0x8000))
    }
    return { png: c.toDataURL('image/png'), rgba: btoa(binary) }
  })()`)
}

app.disableHardwareAcceleration()
app.whenReady().then(async () => {
  try {
    fs.mkdirSync(outDir, { recursive: true })
    const win = new BrowserWindow({ show: false, width: 100, height: 100 })
    await win.loadURL('data:text/html,<html><body></body></html>')
    for (const [name, file] of Object.entries(variants)) {
      const svg = fs.readFileSync(path.join(svgDir, file), 'utf8')
      for (const size of sizes) {
        const { png, rgba } = await rasterize(win, svg, size)
        fs.writeFileSync(
          path.join(outDir, `${name}-${size}.png`),
          Buffer.from(png.split(',')[1], 'base64')
        )
        fs.writeFileSync(
          path.join(outDir, `${name}-${size}.rgba`),
          Buffer.from(rgba, 'base64')
        )
      }
    }
    const prodSvg = fs.readFileSync(path.join(svgDir, 'icon.svg'), 'utf8')
    const splash = await renderSplash(win, prodSvg)
    fs.writeFileSync(
      path.join(outDir, 'splash.png'),
      Buffer.from(splash.png.split(',')[1], 'base64')
    )
    fs.writeFileSync(
      path.join(outDir, 'splash.rgba'),
      Buffer.from(splash.rgba, 'base64')
    )
    console.log(
      'rendered',
      Object.keys(variants).length * sizes.length + 1,
      'images to',
      outDir
    )
  } catch (e) {
    console.error(e)
    process.exitCode = 1
  } finally {
    app.quit()
  }
})
