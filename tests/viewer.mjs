import { launch, demo } from './preview.mjs'
import assert from 'node:assert/strict'
const { browser, url, close } = await launch()
const errors = []
function watch(page) {
  page.setDefaultTimeout(60000)
  page.on('pageerror', (error) => errors.push(error.message))
  page.on('console', (m) => {
    if (m.type() === 'error') errors.push(m.text())
  })
}
async function ready(page, mode) {
  await page.waitForSelector('main[aria-busy="false"] canvas[data-mode="' + mode + '"]')
  await page.evaluate(() => document.fonts.ready)
  await page.waitForTimeout(500)
}
async function snap(page, name) {
  await page.screenshot({ path: 'captures/' + name + '.png', timeout: 60000 })
  console.log('Captured', name)
}
// Count changed pixels in the 3D region, excluding the controls.
async function difference(page, a, b) {
  return page.evaluate(
    async ([a, b]) => {
      const canvas = document.createElement('canvas')
      const c = canvas.getContext('2d')
      const read = async (src) => {
        const img = new Image()
        img.src = 'data:image/png;base64,' + src
        await img.decode()
        canvas.width = img.width
        canvas.height = img.height
        c.drawImage(img, 0, 0)
        return c.getImageData(0, 0, img.width, img.height).data
      }
      const x = await read(a),
        y = await read(b)
      let changed = 0
      for (let j = 0; j < x.length; j += 4)
        if (Math.abs(x[j] - y[j]) + Math.abs(x[j + 1] - y[j + 1]) + Math.abs(x[j + 2] - y[j + 2]) > 40)
          changed++
      return changed
    },
    [a.toString('base64'), b.toString('base64')],
  )
}
try {
  const page = await browser.newPage({
    viewport: { width: 1440, height: 900 },
    permissions: ['clipboard-read', 'clipboard-write'],
  })
  watch(page)
  const button = (name) => page.getByRole('button', { name, exact: true })
  const toggle = (name) => page.getByRole('switch', { name })
  const eye = async () => (await page.locator('canvas').getAttribute('data-eye')).split(',').map(Number)
  const crop = async () => {
    await page.waitForTimeout(400)
    return page.screenshot({ clip: { x: 85, y: 155, width: 1270, height: 610 }, timeout: 60000 })
  }
  await page.goto(url + 'viewer')
  await ready(page, 'overview')
  await snap(page, 'aerial')
  const settled = () => page.waitForSelector('main[aria-busy="false"] canvas')
  const top = await eye()
  await button('Zoom in').click()
  await settled()
  assert.notDeepEqual(await eye(), top)
  await button('Reset view').click()
  await settled()
  assert.deepEqual(await eye(), top)
  await page.mouse.move(751, 430)
  await page.mouse.down()
  await page.mouse.move(807, 490)
  await page.mouse.up()
  assert.notDeepEqual(await eye(), top)
  await page.goto(url + demo)
  await ready(page, 'seat')
  assert.equal(page.url(), url + demo)
  await snap(page, 'night')
  const original = await eye()
  // Slow renderers can skip the intermediate frames. Inject input at the
  // start of the flight so the lock is tested even on those renderers.
  const locked = await page.evaluate(
    () =>
      new Promise((resolve, reject) => {
        const canvas = document.querySelector('canvas')
        const observer = new MutationObserver(() => {
          if (!canvas.hasAttribute('data-moving')) return
          observer.disconnect()
          clearTimeout(timeout)
          const arrow = new KeyboardEvent('keydown', { key: 'ArrowRight', cancelable: true })
          window.dispatchEvent(arrow)
          window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', cancelable: true }))
          canvas.dispatchEvent(new WheelEvent('wheel', { deltaY: -120, cancelable: true }))
          resolve(arrow.defaultPrevented)
        })
        const timeout = setTimeout(() => {
          observer.disconnect()
          reject(new Error('Camera flight did not start'))
        }, 5000)
        observer.observe(canvas, { attributeFilter: ['data-moving'] })
        window.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowRight' }))
      }),
  )
  assert(locked)
  await settled()
  const adjacent = await eye()
  const delta = Math.hypot(...original.map((x, i) => x - adjacent[i]))
  assert(delta > 0.3 && delta < 0.9)
  assert.match(page.url(), /seat=34/)
  assert.match(page.url(), /view=seat/)
  await page.keyboard.press('ArrowUp')
  await settled()
  assert((await eye())[1] > original[1])
  await page.keyboard.press('ArrowDown')
  await settled()
  await page.keyboard.press('ArrowLeft')
  await settled()
  assert.deepEqual(await eye(), original)
  console.log('Adjacent seat displacement', delta.toFixed(3), 'm')
  await button('Share view').click()
  assert.equal(await page.evaluate(() => navigator.clipboard.readText()), url + demo)
  await page.reload()
  await ready(page, 'seat')
  assert.equal(page.url(), url + demo)
  assert.deepEqual(await eye(), original)
  assert.equal(await button('Night').getAttribute('aria-pressed'), 'true')
  for (const name of ['Players', 'Crowd'])
    assert.equal(await toggle(name).getAttribute('aria-checked'), 'true')
  console.log('Copied demo link and restored all settings')
  const playing = await crop()
  const anim = await difference(page, playing, await crop())
  assert(anim > 200)
  await toggle('Players').click()
  const stopped = await crop()
  const players = await difference(page, playing, stopped)
  assert(players > 500)
  await toggle('Crowd').click()
  const empty = await crop()
  const crowd = await difference(page, stopped, empty)
  assert(crowd > 25000)
  await button('Day').click()
  const day = await crop()
  const lighting = await difference(page, empty, day)
  assert(lighting > 120000)
  console.log('Changed pixels', { anim, players, crowd, lighting })
  await page.mouse.move(751, 430)
  await page.mouse.down()
  await page.mouse.move(901, 390)
  await page.mouse.up()
  assert((await difference(page, day, await crop())) > 30000)
  async function switchView(action, fromMode, toMode) {
    await page.evaluate(() => {
      const canvas = document.querySelector('canvas')
      const overlay = document.querySelector('.view-fade')
      const main = document.querySelector('main')
      window.viewChanges = []
      const observer = new MutationObserver((changes) => {
        if (!changes.some(({ attributeName }) => attributeName === 'data-mode')) return
        window.viewChanges.push({
          mode: canvas.dataset.mode,
          opacity: Number(getComputedStyle(overlay).opacity),
          busy: main.getAttribute('aria-busy'),
          flying: canvas.hasAttribute('data-moving'),
        })
        observer.disconnect()
      })
      observer.observe(canvas, { attributes: true })
    })
    assert.equal(await page.locator('canvas').getAttribute('data-mode'), fromMode)
    await button(action).click()
    await ready(page, toMode)
    assert.deepEqual(await page.evaluate(() => window.viewChanges), [
      { mode: toMode, opacity: 1, busy: 'true', flying: false },
    ])
  }
  await switchView('Overview', 'seat', 'overview')
  await ready(page, 'overview')
  await page.selectOption('#stand', 'c2')
  await settled()
  await page.selectOption('#Row', '22')
  await page.selectOption('#Seat', '12')
  await switchView('View from seat', 'overview', 'seat')
  assert.match(page.url(), /stand=c2&row=22&seat=12&view=seat&time=day&crowd=off&players=off/)
  await page.close()

  const phone = await browser.newPage({
    viewport: { width: 390, height: 844 },
    hasTouch: true,
    isMobile: true,
    deviceScaleFactor: 2,
  })
  watch(phone)
  await phone.goto(url + 'viewer')
  await ready(phone, 'overview')
  await snap(phone, 'mobile')
  await phone.getByLabel('Change seat').tap()
  await snap(phone, 'picker')
  await phone.getByLabel('Next Seat').tap()
  await phone.getByRole('button', { name: 'View from seat', exact: true }).tap()
  await ready(phone, 'seat')
  assert.match(phone.url(), /seat=34&view=seat/)
  await phone.goto(url + demo)
  await ready(phone, 'seat')
  await snap(phone, 'phone-seat')
  await phone.getByRole('button', { name: 'Overview', exact: true }).tap()
  await ready(phone, 'overview')
  assert.deepEqual(errors, [])
  console.log('Desktop and mobile checks passed')
} finally {
  await close()
}
