import assert from 'node:assert/strict'
import { launch } from './preview.mjs'

// Use the production renderer. Instrument only this browser tab so the app
// doesn't need profiling hooks or a continuous frame loop.
const { browser, url, close } = await launch()
try {
  const page = await browser.newPage({ viewport: { width: 1280, height: 800 } })
  await page.addInitScript(() => {
    const gl = WebGL2RenderingContext.prototype
    window.sample = { triangles: 0, bytes: 0 }
    for (const name of ['drawArraysInstanced', 'drawElementsInstanced', 'bufferSubData']) {
      const original = gl[name]
      gl[name] = function (...args) {
        if (name === 'bufferSubData') {
          window.sample.bytes += (args[4] || args[2].length) * args[2].BYTES_PER_ELEMENT
        } else if (args[0] === this.TRIANGLES) {
          const count = name === 'drawArraysInstanced' ? args[2] : args[1]
          window.sample.triangles += (count / 3) * args.at(-1)
        }
        return original.apply(this, args)
      }
    }
  })
  await page.goto(url + 'stadium?stand=b1&row=11&seat=33&view=seat&time=night&crowd=off&players=off')
  await page.waitForSelector('canvas[data-mode="seat"]')
  await page.waitForFunction(() => window.sample.triangles > 0)
  const samples = await page.evaluate(async () => {
    const canvas = document.querySelector('canvas')
    const gl = canvas.getContext('webgl2')
    // Force completion before reading the clock, including on software WebGL.
    const sync = () => gl.readPixels(640, 400, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, new Uint8Array(4))
    sync()
    const moves = []
    for (let i = 0; i < 10; i++) {
      const previousEye = canvas.dataset.eye
      const key = i % 2 ? 'ArrowLeft' : 'ArrowRight'
      window.sample = { triangles: 0, bytes: 0 }
      const start = performance.now()
      window.dispatchEvent(new KeyboardEvent('keydown', { key }))
      while (!window.sample.triangles || previousEye === canvas.dataset.eye) {
        if (performance.now() - start > 10000) throw Error('No frame after changing seat')
        await new Promise(requestAnimationFrame)
      }
      sync()
      moves.push({ ...window.sample, ms: Math.round(performance.now() - start) })
    }
    return moves
  })
  console.table(samples)
  const times = samples.map((s) => s.ms).sort((a, b) => a - b)
  console.log('Median seat change (ms)', (times[4] + times[5]) / 2)
  // Timings vary with hardware. Check workload, including other visible
  // instances, to catch a full bowl upload or expensive distant chairs.
  for (const s of samples) {
    assert(s.triangles > 0 && s.triangles < 300000)
    assert(s.bytes > 0 && s.bytes < 100000)
  }
} finally {
  await close()
}
