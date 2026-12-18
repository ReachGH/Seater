import { launch } from './preview.mjs'
import { PerspectiveCamera, Vector3 } from 'three'
import { position, rowCount } from '../src/seats.ts'
import assert from 'node:assert/strict'

const { browser, url, close } = await launch()
const errors = []
async function overview(width, height, hasTouch = false) {
  const page = await browser.newPage({ viewport: { width, height }, hasTouch, isMobile: hasTouch })
  page.on('pageerror', (e) => errors.push(e.message))
  await page.goto(url + 'viewer?players=off')
  await page.waitForSelector('canvas[data-mode="overview"]')
  return page
}

async function sitFromFreeView(page, mobile) {
  const previousSeat = 'stand=d1&row=15&seat=33'
  await page.goto(url + `viewer?${previousSeat}&view=${mobile ? 'free' : 'seat'}&time=night&players=off`)
  if (!mobile) await page.getByRole('button', { name: 'Free view' }).click()
  const canvas = page.locator('canvas[data-mode="free"]')
  await page.waitForSelector('main[aria-busy="false"] canvas[data-mode="free"]')
  const lastSeat = page.getByRole('button', { name: /Last seat/ })
  if (mobile) {
    assert(!(await lastSeat.isVisible()))
  } else {
    assert.match(await lastSeat.textContent(), /D1 · Row 15 · Seat 33/)
    assert.match(page.url(), /last=d1\.15\.33/)
    await page.reload()
    await lastSeat.waitFor()
    await canvas.waitFor()
  }
  const readEye = async () =>
    new Vector3().fromArray((await canvas.getAttribute('data-eye')).split(',').map(Number))
  const start = await readEye()
  if (!mobile) {
    const altitude = () => canvas.evaluate((el) => Number(el.dataset.eye.split(',')[1]))
    const moveVertically = async (key, sign) => {
      const before = await altitude()
      await page.keyboard.down(key)
      await page.waitForFunction(
        ([before, sign]) => {
          const y = Number(document.querySelector('canvas').dataset.eye.split(',')[1])
          return (y - before) * sign > 0.4
        },
        [before, sign],
      )
      await page.keyboard.up(key)
    }
    await moveVertically('Space', 1)
    await moveVertically('Shift', -1)
    await page.getByRole('button', { name: 'Reset view' }).click()
    await moveVertically('Space', 1)
    await page.getByRole('button', { name: 'Reset view' }).click()

    // Scroll changes the eye along the sightline. The same fixed-FOV
    // projection must still hit the correct seat afterwards.
    const scroll = async (delta) => {
      const before = await canvas.getAttribute('data-eye')
      await page.mouse.move(720, 450)
      await page.mouse.wheel(0, delta)
      await page.waitForFunction(
        (previous) =>
          document.querySelector('main[aria-busy="false"] canvas')?.dataset.eye &&
          document.querySelector('canvas').dataset.eye !== previous,
        before,
      )
      return readEye()
    }
    const farther = await scroll(70)
    assert(farther.length() > start.length())
    assert(farther.clone().normalize().distanceTo(start.clone().normalize()) < 1e-6)
    const nearer = await scroll(-140)
    assert(nearer.length() < start.length())
    assert(nearer.clone().normalize().distanceTo(start.clone().normalize()) < 1e-6)
  }
  const { width, height } = page.viewportSize()
  const camera = new PerspectiveCamera(mobile ? 78 : 64, width / height, 0.075, 3500)
  camera.position.copy(await readEye())
  camera.lookAt(0, 0, 0)
  camera.updateMatrixWorld()
  function projectSeat(seat) {
    const { point, yaw } = position({ stand: 'd1', row: 15, seat })
    const backrest = new Vector3(0, 0.64, 0.249)
      .applyAxisAngle(new Vector3(0, 1, 0), yaw)
      .add(point)
      .project(camera)
    return { x: ((1 + backrest.x) * width) / 2, y: ((1 - backrest.y) * height) / 2, point }
  }
  const { x, y, point } = projectSeat(33)
  if (mobile) {
    await page.touchscreen.tap(x, y)
  } else {
    const preview = page.locator('.seat-preview')
    const field = { x: width / 2, y: height / 2 }
    const captureSeat = () =>
      page.screenshot({
        clip: { x: Math.floor(x) - 6, y: Math.floor(y) - 6, width: 12, height: 12 },
        style: '.seat-preview { visibility: hidden !important }',
      })
    await page.mouse.move(field.x, field.y)
    await preview.waitFor({ state: 'hidden' })
    const idle = await captureSeat()
    await page.mouse.move(x, y)
    await preview.waitFor()
    assert.equal(await preview.textContent(), 'D1 · Row 15 · Seat 33')
    assert(!(await captureSeat()).equals(idle), 'The occupied seat should highlight only while hovered')
    const other = projectSeat(42)
    await page.mouse.move(other.x, other.y)
    assert.equal(await preview.textContent(), 'D1 · Row 15 · Seat 42')
    assert((await captureSeat()).equals(idle), 'Hovering a different seat should restore the last seat')
    await page.mouse.move(field.x, field.y)
    await preview.waitFor({ state: 'hidden' })
    assert((await captureSeat()).equals(idle), 'Leaving a seat should clear the highlight')
    await page.mouse.move(x, y)
    await preview.waitFor()
    assert.equal(await preview.textContent(), 'D1 · Row 15 · Seat 33')
    assert.match(page.url(), /view=free/)
    await page.mouse.click(x, y)
  }
  const seat = page.locator('main[aria-busy="false"] canvas[data-mode="seat"]')
  await seat.waitFor()
  assert.match(page.url(), /stand=d1&row=15&seat=33&view=seat/)
  assert.deepEqual(
    (await seat.getAttribute('data-eye')).split(',').map(Number),
    point.add(new Vector3(0, 1.21, 0)).toArray(),
  )
  await page.getByRole('button', { name: 'Free view' }).click()
  await page.waitForSelector('main[aria-busy="false"] canvas[data-mode="free"]')
  await lastSeat.click()
  await seat.waitFor()
  assert.match(page.url(), /stand=d1&row=15&seat=33&view=seat/)
  console.log(mobile ? 'Sit from Free view by tap passed' : 'Free view keys, hover and click passed')
}

try {
  const page = await overview(1440, 900)
  const eye = () => page.locator('canvas').getAttribute('data-eye')
  const settled = () => page.waitForSelector('main[aria-busy="false"] canvas')
  const start = await eye()
  const initial = page.url()
  const hover = async (x, y, expectedStand) => {
    await page.mouse.move(x, y)
    if (expectedStand)
      // Two consecutive samples can belong to the same stand. Wait for the
      // debounced URL to reflect the row and seat displayed by the picker too.
      await page.waitForFunction(
        (stand) => {
          const params = new URLSearchParams(location.search)
          return (
            params.get('stand') === stand &&
            ['stand', 'Row', 'Seat'].every(
              (id) => document.getElementById(id).value === params.get(id.toLowerCase()),
            )
          )
        },
        expectedStand,
        { timeout: 5000 },
      )
    else await page.waitForTimeout(250)
    return page.url()
  }
  // Roof and pitch must not select the chairs behind them.
  assert.equal(await hover(810, 536), initial)
  assert.equal(await hover(850, 450), initial)
  // Send a continuous sweep with no pause for a hover timeout.
  const changes = await page.evaluate(async () => {
    const canvas = document.querySelector('canvas')
    const values = new Set()
    for (let i = 0; i < 16; i++) {
      canvas.dispatchEvent(
        new PointerEvent('pointermove', {
          pointerType: 'mouse',
          clientX: 690 + i * 4,
          clientY: 310,
        }),
      )
      await new Promise((resolve) => setTimeout(resolve, 18))
      values.add(['stand', 'Row', 'Seat'].map((id) => document.getElementById(id).value).join('-'))
    }
    return values.size
  })
  console.log('Distinct picker values during continuous movement', changes)
  assert(changes >= 5)
  const first = await hover(730, 310, 'a3')
  console.log('Hover', first)
  assert.notEqual(first, initial)
  assert.equal(await eye(), start)
  assert.equal(await page.locator('.pin span').isVisible(), true)
  const selection = new URL(first).searchParams
  for (const key of ['stand', 'row', 'seat']) {
    const id = key === 'stand' ? key : key[0].toUpperCase() + key.slice(1)
    assert.equal(await page.locator('#' + id).inputValue(), selection.get(key))
  }
  await page.screenshot({ path: 'captures/hover.png' })
  // Zooming must reproject the same chair under its new screen position.
  await page.getByRole('button', { name: 'Zoom in' }).click()
  await settled()
  const zoomed = await eye()
  const marker = await page
    .locator('.pin')
    .evaluate((el) => [
      (parseFloat(el.style.left) * innerWidth) / 100,
      (parseFloat(el.style.top) * innerHeight) / 100,
    ])
  await hover(962, 357, 'b1')
  const reselected = await hover(marker[0], marker[1], 'a3')
  assert.equal(reselected, first)
  assert.equal(await eye(), zoomed)
  await page.getByRole('button', { name: 'Zoom out' }).click()
  await settled()
  const second = await hover(962, 357, 'b1')
  console.log('Hover', second)
  assert.notEqual(second, first)
  assert.equal(await eye(), start)
  await page.mouse.down()
  await page.mouse.move(1010, 390)
  await page.mouse.up()
  assert.equal(page.url(), second)
  assert.notEqual(await eye(), start)
  await page.getByRole('button', { name: 'Reset view' }).click()
  await settled()
  assert.equal(await eye(), start)
  const chosen = await hover(730, 310, 'a3')
  assert.equal(chosen, first)
  await page.mouse.click(730, 310)
  assert.equal(await page.locator('.ticket-trigger b').innerText(), '1')
  await page.getByRole('button', { name: 'View from seat', exact: true }).click()
  await settled()
  await page.waitForSelector('canvas[data-mode="seat"]')
  assert.equal(page.url(), chosen.replace('view=overview', 'view=seat'))
  for (const id of ['stand', 'Row', 'Seat']) assert(await page.locator('#' + id).isVisible())
  const seated = await eye()
  await page.getByLabel('Next Seat').click()
  await page.waitForFunction((old) => document.querySelector('canvas').dataset.eye !== old, seated)
  await settled()
  await page.selectOption('#stand', 'b1')
  await settled()
  await page.selectOption('#Row', '54')
  await settled()
  for (const end of ['a1', 'c1']) {
    await page.selectOption('#stand', end)
    await settled()
    assert.equal(await page.locator('#Row option').count(), 32)
    assert.equal(await page.locator('#Row').inputValue(), String(rowCount(end)))
  }
  await page.selectOption('#stand', 'b1')
  await settled()
  await page.selectOption('#Row', '11')
  await settled()
  await page.selectOption('#Seat', '33')
  await settled()
  // Project an actual opposite-side chair rather than sampling a fixed pixel,
  // which may lie on a railing or in the gap between tiers.
  const camera = new PerspectiveCamera(64, 1440 / 900, 0.075, 3500)
  camera.position.copy(position({ stand: 'b1', row: 11, seat: 33 }).point).add(new Vector3(0, 1.21, 0))
  camera.lookAt(0, 0, 0)
  camera.updateMatrixWorld()
  const aim = position({ stand: 'd1', row: 15, seat: 33 })
    .point.add(new Vector3(0, 0.62, 0))
    .project(camera)
  const px = (aim.x + 1) * 720,
    py = (1 - aim.y) * 450
  await page.mouse.move(px, py)
  await page.waitForSelector('.seat-preview', { timeout: 5000 })
  const preview = await page.locator('.seat-preview').textContent()
  console.log('First-person hover', preview)
  assert.equal(preview, 'D1 · Row 15 · Seat 33')
  const pin = page.locator('.seat-preview')
  const anchor = await pin.evaluate((el) => [
    el.style.left,
    el.style.top,
    el.style.getPropertyValue('--pin-offset'),
  ])
  let sameSeatMoves = 0
  for (const [x, y] of [
    [px - 1, py],
    [px + 1, py],
    [px, py - 1],
    [px, py + 1],
  ]) {
    await page.mouse.move(x, y)
    if (!(await pin.isVisible()) || (await pin.textContent()) !== preview) continue
    assert.deepEqual(
      await pin.evaluate((el) => [el.style.left, el.style.top, el.style.getPropertyValue('--pin-offset')]),
      anchor,
    )
    sameSeatMoves++
  }
  assert(sameSeatMoves > 0)
  await page.mouse.move(px, py)
  assert.match(page.url(), /stand=b1&row=11&seat=33&view=seat/)
  await page.screenshot({ path: 'captures/seat-picker.png' })
  await page.mouse.click(px, py)
  const [stand, row, seat] = preview.toLowerCase().split(/ · (?:row|seat) /)
  await page.waitForURL('**/*stand=' + stand + '&row=' + row + '&seat=' + seat + '&view=seat*', {
    timeout: 5000,
  })
  await settled()
  await page.getByLabel('Open stand map').click()
  assert(await page.locator('.plan').isVisible())
  await page.getByLabel('Collapse picker').click()
  assert(await page.locator('#Seat').isVisible())
  // Oblique D3 view. The chair's projected floor center is over 120 px
  // left of its backrest. The label must point to the actual yellow pixels.
  await page.setViewportSize({ width: 1907, height: 944 })
  await page.goto(url + 'viewer?stand=d3&row=11&seat=9&view=seat&time=night&crowd=off&players=on')
  await page.waitForSelector('canvas[data-mode="seat"]')
  const d3Eye = await eye()
  await page.mouse.move(1360, 450)
  await page.mouse.down()
  await page.mouse.move(644, 462)
  await page.mouse.up()
  await page.mouse.move(915, 563)
  await page.waitForSelector('.seat-preview.near')
  await page.waitForTimeout(400)
  const pickerValues = () =>
    page.locator('aside select').evaluateAll((fields) => fields.map((field) => field.value))
  assert.equal(await pin.textContent(), 'D3 · Row 12 · Seat 11')
  assert.deepEqual(await pickerValues(), ['d3', '12', '11'])
  assert.equal(await eye(), d3Eye)
  assert.match(page.url(), /stand=d3&row=11&seat=9&view=seat/)
  const shot = await page.screenshot({ path: 'captures/d3-side.png' })
  const check = await pin.evaluate(async (el, base64) => {
    const img = new Image()
    img.src = 'data:image/png;base64,' + base64
    await img.decode()
    const canvas = document.createElement('canvas')
    canvas.width = img.width
    canvas.height = img.height
    const ctx = canvas.getContext('2d')
    ctx.drawImage(img, 0, 0)
    const y = Math.round(parseFloat(el.style.top)) + 20
    const line = ctx.getImageData(0, y, canvas.width, 1).data
    const xs = []
    for (let x = 0; x < canvas.width; x++) {
      const i = x * 4
      if (line[i] > 130 && line[i + 1] > 100 && line[i + 2] < 80) xs.push(x)
    }
    const pinX = parseFloat(el.style.left) + parseFloat(el.style.getPropertyValue('--pin-offset'))
    return {
      offset: Math.abs(pinX - (xs[0] + xs.at(-1)) / 2),
      width: xs.length,
      adjacentRed: ctx.getImageData(755, 600, 1, 1).data[0],
    }
  }, shot.toString('base64'))
  console.log('D3 backrest and neighboring chair', check)
  assert(check.width > 140 && check.offset < 15)
  assert(check.adjacentRed < 125)
  await page.mouse.move(80, 120)
  assert.deepEqual(await pickerValues(), ['d3', '11', '9'])
  await page.mouse.click(915, 563)
  await page.waitForURL('**/*stand=d3&row=12&seat=11&view=seat*', { timeout: 5000 })
  await settled()
  assert.notEqual(await eye(), d3Eye)
  await page.setViewportSize({ width: 1440, height: 900 })
  // View the chair directly ahead from above. Sample both the cushion and
  // the rear of its backrest, well away from the floating marker.
  for (const time of ['day', 'night']) {
    const crowd = time === 'day' ? 'off' : 'on'
    await page.goto(url + `viewer?stand=b1&row=11&seat=33&view=seat&players=off&time=${time}&crowd=${crowd}`)
    await page.waitForSelector('canvas[data-mode="seat"]')
    await page.mouse.move(720, 630)
    await page.mouse.down()
    await page.mouse.move(720, 350)
    await page.mouse.up()
    await page.mouse.move(720, 480)
    await page.waitForSelector('.seat-preview.near')
    assert.equal(await pin.textContent(), 'B1 · Row 10 · Seat 33')
    await page.waitForTimeout(400)
    const shot = await page.screenshot({ path: 'captures/seat-glow-' + time + '.png' })
    const yellow = async (image) =>
      page.evaluate(async (base64) => {
        const img = new Image()
        img.src = 'data:image/png;base64,' + base64
        await img.decode()
        const canvas = document.createElement('canvas')
        canvas.width = img.width
        canvas.height = img.height
        const ctx = canvas.getContext('2d')
        ctx.drawImage(img, 0, 0)
        return [450, 565].map((y) => {
          const pixels = ctx.getImageData(630, y, 140, 40).data
          let count = 0
          // Check yellow hue in both bright sunlight and dimmer night lighting.
          for (let i = 0; i < pixels.length; i += 4) {
            const r = pixels[i],
              g = pixels[i + 1],
              b = pixels[i + 2]
            if (r > 130 && g > 100 && g > 0.65 * r && g < 1.15 * r && b < 0.52 * g) count++
          }
          return count / (140 * 40)
        })
      }, image.toString('base64'))
    const coverage = await yellow(shot)
    console.log(time, 'yellow coverage of cushion and backrest', coverage)
    assert(coverage.every((fraction) => fraction > 0.95))
    await page.mouse.move(720, 580)
    assert.equal(await pin.textContent(), 'B1 · Row 10 · Seat 33')
    await page.mouse.move(120, 40)
    await page.waitForTimeout(250)
    assert((await yellow(await page.screenshot())).every((fraction) => fraction < 0.05))
  }
  await sitFromFreeView(page, false)
  await page.close()

  const phone = await overview(390, 844, true)
  const before = phone.url()
  await phone.touchscreen.tap(147, 367)
  await phone.waitForURL((u) => u.href !== before, { timeout: 5000 })
  console.log('Tap', phone.url())
  assert.notEqual(phone.url(), before)
  assert.match(phone.url(), /view=overview/)
  await phone.getByRole('button', { name: 'View seat', exact: true }).tap()
  await phone.waitForSelector('canvas[data-mode="seat"]')
  for (const id of ['stand', 'Row', 'Seat']) assert(await phone.locator('#' + id).isVisible())
  const previous = await phone.locator('#Row').inputValue()
  await phone.getByLabel('Next Row').tap()
  assert.equal(Number(await phone.locator('#Row').inputValue()), Number(previous) + 1)
  await phone.getByLabel('Open stand map').tap()
  await phone.getByRole('button', { name: 'Stand C1' }).tap()
  assert.equal(await phone.locator('#stand').inputValue(), 'c1')
  assert.equal(await phone.locator('.plan .selected text').textContent(), 'C1')
  assert.match(phone.url(), /stand=c1/)
  await sitFromFreeView(phone, true)
  assert.deepEqual(errors, [])
  console.log('Hover, orbit, click and touch selection passed')
} finally {
  await close()
}
