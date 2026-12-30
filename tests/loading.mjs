// Run after npm run build. Compare medians on the same machine and browser.
import { launch } from './preview.mjs'
import { events } from '../src/catalog.ts'

const { browser, url, close } = await launch()
const samples = new Map(events.map(event => [event.id, []]))
try {
  for (let round = 0; round < 3; round++) {
    for (const [id, times] of samples) {
      const page = await browser.newPage({ viewport: { width: 1440, height: 950 } })
      await page.addInitScript(() => {
        // Approximate the first frame by the next animation callback after
        // WebGL starts drawing. This does not measure physical display time.
        const gl = WebGL2RenderingContext.prototype
        const methods = ['drawArrays', 'drawElements', 'drawArraysInstanced', 'drawElementsInstanced']
        const originals = methods.map(method => gl[method])
        methods.forEach((method, index) => {
          gl[method] = function (...args) {
            methods.forEach((name, i) => { gl[name] = originals[i] })
            requestAnimationFrame(() => performance.mark('venue-frame'))
            return originals[index].apply(this, args)
          }
        })
      })
      await page.goto(url + 'events/' + id)
      await page.waitForFunction(() => performance.getEntriesByName('venue-frame').length > 0)
      times.push(await page.evaluate(() => Math.round(performance.getEntriesByName('venue-frame')[0].startTime)))
      await page.close()
    }
  }
  for (const [id, times] of samples) {
    const median = [...times].sort((a, b) => a - b)[1]
    console.log(id, times, 'median', median, 'ms')
  }
} finally {
  await close()
}
