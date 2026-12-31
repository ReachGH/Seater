import assert from 'node:assert/strict'
import { PerspectiveCamera, Quaternion, Vector3 } from 'three'
import { bowl, count, position, rows, span, stands } from '../src/seats.ts'
import { riverPose, riverSections } from '../src/riverLayout.ts'
import { launch } from './preview.mjs'

const { browser, url, close } = await launch()
const errors = []
const riverstage = 'events/late-night-live'
const derby = 'events/phnom-penh-derby'
const watch = (page) => page.on('pageerror', (error) => errors.push(error.message))

async function venueBox(page, area) {
  const canvas = page.locator('.full-venue-viewport canvas[data-mode="overview"]:not([data-moving])'
    + (area ? '[data-area="' + area + '"]' : ''))
  await canvas.waitFor()
  await page.evaluate(() => document.fonts.ready)
  return canvas.boundingBox()
}

async function riverChair(page, seat, area) {
  const { box, perspective } = await venueProjection(page, area)
  const { point, yaw } = riverPose(seat)
  point.add(new Vector3(0.13 * Math.sin(yaw), 0.55, 0.13 * Math.cos(yaw))).project(perspective)
  return { x: box.x + (point.x + 1) * box.width / 2, y: box.y + (1 - point.y) * box.height / 2 }
}

async function venueProjection(page, stand) {
  const box = await venueBox(page, stand)
  const { eye, rotation, fov } = await page.locator('.full-venue-viewport canvas').evaluate((canvas) => ({ ...canvas.dataset }))
  const perspective = new PerspectiveCamera(Number(fov), box.width / box.height, 0.075, 3500)
  perspective.position.fromArray(eye.split(',').map(Number))
  perspective.quaternion.fromArray(rotation.split(',').map(Number))
  perspective.updateMatrixWorld()
  return { box, perspective }
}

async function stadiumChair(page, seat) {
  const { box, perspective } = await venueProjection(page, seat.stand)
  const point = position(seat).point.add(new Vector3(0, 0.55, 0)).project(perspective)
  return { x: box.x + (point.x + 1) * box.width / 2, y: box.y + (1 - point.y) * box.height / 2 }
}

async function checkMiddleSectionFrame(page) {
  const { perspective } = await venueProjection(page, 'b1')
  const center = stands.indexOf('b1') * span
  const middle = rows.filter((row) => row.tier === 1)
  for (const angle of [center - span / 2, center + span / 2]) {
    for (const row of [middle[0], middle.at(-1)]) {
      const corner = bowl(angle, row.d, row.h + 0.5).project(perspective)
      assert(Math.abs(corner.x) < 0.9 && Math.abs(corner.y) < 0.9, 'All four section corners should be inside the view')
    }
  }
}

async function glowPixels(page, canvas) {
  const png = (await canvas.screenshot()).toString('base64')
  return page.evaluate(async (source) => {
    const image = new Image()
    image.src = 'data:image/png;base64,' + source
    await image.decode()
    const sample = document.createElement('canvas')
    sample.width = 60
    sample.height = 60
    const context = sample.getContext('2d')
    context.drawImage(image, image.width * 0.35, image.height * 0.3,
      image.width * 0.3, image.height * 0.4, 0, 0, 60, 60)
    const data = context.getImageData(0, 0, 60, 60).data
    let count = 0
    for (let i = 0; i < data.length; i += 4) {
      if (data[i + 1] > 180 && data[i + 1] > data[i + 2] * 1.25 && data[i] < 110) count++
    }
    return count
  }, png)
}

async function checkSeatGlow(page, touch = false) {
  const toggle = page.getByRole('button', { name: 'Show selected seat', exact: true })
  if (touch) await toggle.tap()
  else await toggle.click()
  const canvas = page.locator('.preview-viewport canvas')
  const deadline = Date.now() + 3000
  let green = await glowPixels(page, canvas)
  while (green <= 100 && Date.now() < deadline) green = await glowPixels(page, canvas)
  assert(green > 100, 'The selected chair should render a visible green glow')
  const back = page.getByRole('button', { name: 'Back to seat view', exact: true })
  if (touch) await back.tap()
  else await back.click()
  await toggle.waitFor()
}

try {
  const page = await browser.newPage({ viewport: { width: 1440, height: 950 } })
  watch(page)
  const button = (name) => page.getByRole('button', { name, exact: true })
  const choose = (seat) => page.locator('.list-grid button').nth(seat - 1).click()
  const receipt = () => page.locator('.confirmation').innerText()
  const order = page.locator('.order-card')
  await page.goto(url)
  assert.equal(await page.locator('.event-card').count(), 3)
  for (const image of await page.locator('.event-card img').all()) {
    await image.evaluate((element) => element.decode())
  }
  await page.getByRole('link', { name: 'Choose seats for Griffith University Graduation' }).click()
  await venueBox(page, 'venue')
  assert.equal(await page.locator('.map-section').count(), 30)
  await button('Section 25').click()
  await venueBox(page, '25')
  await button('Choose by seat number').click()
  const arenaRow = page.locator('.seat-list select').last()
  await arenaRow.selectOption('1')
  assert.equal(await page.locator('.list-grid button').count(), 2)
  await arenaRow.selectOption('10')
  assert.equal(await page.locator('.list-grid button').count(), 8)
  await button('Explore 3D').click()
  await button('Graduates').click()
  await button('Crowd').click()
  await button('Section 17A').click()
  await venueBox(page, '17A')
  await button('Choose by seat number').click()
  await page.locator('.list-grid button:enabled').first().click()
  await order.locator('.seat-view-button').click()
  await page.locator('canvas[data-mode="preview"]').waitFor()
  assert.match(await page.locator('.picker-header').innerText(), /17A/)
  await button('Back to seats').click()
  await button('Review order').click()
  assert.equal(await page.locator('.review-total strong').innerText(), 'AUD $25')
  await page.goto(url)
  await page.getByRole('link', { name: 'Choose seats for Late Night Live' }).click()
  assert.match(page.url(), /\/events\/late-night-live$/)
  const mapSeat = await riverChair(page, { stand: 'centre', row: 3, seat: 5 })
  for (const name of ['Crowd', 'Musicians']) {
    assert.equal(await button(name).getAttribute('aria-pressed'), 'false')
    await button(name).click()
    assert.equal(await button(name).getAttribute('aria-pressed'), 'true')
  }
  assert.equal(await page.getByLabel('Row', { exact: true }).count(), 0)
  assert.equal(await button('Review order').isDisabled(), true)
  await page.mouse.click(mapSeat.x, mapSeat.y)
  assert.equal(await order.locator('li').count(), 1)
  assert.match(await order.innerText(), /Centre · Row 3 · Seat 5/)
  await button('Choose by seat number').click()
  assert.match(await page.getByLabel('Seat number key').innerText(), /Available\s+Selected\s+Sold out/)
  assert(await button('Centre · Row 3 · Seat 4 · Unavailable').isDisabled())
  const secondSeat = button('Centre · Row 3 · Seat 6 · AUD $52')
  await secondSeat.click()
  assert.equal(await order.locator('li').count(), 2)
  assert.match(await order.innerText(), /AUD \$104/)
  await secondSeat.click()
  assert.equal(await order.locator('li').count(), 1)
  await secondSeat.click()

  await button('Explore 3D').click()
  const river = await venueBox(page, 'centre')
  const drag = { x: river.x + river.width * 0.45, y: river.y + river.height * 0.5 }
  await page.mouse.move(drag.x, drag.y)
  await page.mouse.down()
  await page.mouse.move(drag.x + 75, drag.y + 30, { steps: 5 })
  await page.mouse.up()
  assert.equal(await order.locator('li').count(), 2)
  await button('Zoom in').click()
  await button('Reset zoom').waitFor()
  const riverCanvas = await page.locator('.full-venue-viewport canvas').elementHandle()
  const riverEye = await riverCanvas.getAttribute('data-eye')
  const riverViewport = await page.locator('.full-venue-viewport').boundingBox()
  const ticketRows = order.locator('.selected-seats')
  const ticketLayout = await ticketRows.boundingBox()
  await button('See your 3D view for Centre · Row 3 · Seat 5').click()
  assert.equal(await button('See your 3D view for Centre · Row 3 · Seat 5').getAttribute('aria-pressed'), 'true')
  assert.equal(await button('Musicians').getAttribute('aria-pressed'), 'true')
  await button('Crowd').click()
  assert.equal(await button('Crowd').getAttribute('aria-pressed'), 'false')
  await page.locator('.preview-viewport canvas').waitFor()
  assert(await page.locator('.preview-viewport canvas').evaluate((canvas, picker) => canvas === picker, riverCanvas))
  assert.deepEqual(await page.locator('.preview-viewport').boundingBox(), riverViewport)
  assert.match(await page.locator('.picker-header').innerText(), /Centre · Row 3 · Seat 5/)
  assert.deepEqual(await ticketRows.boundingBox(), ticketLayout)
  await checkSeatGlow(page)
  const previewHistoryLength = await page.evaluate(() => history.length)
  await button('See your 3D view for Centre · Row 3 · Seat 6').click()
  assert.match(await page.locator('.picker-header').innerText(), /Centre · Row 3 · Seat 6/)
  assert.equal(await page.evaluate(() => history.length), previewHistoryLength)
  assert.deepEqual(await ticketRows.boundingBox(), ticketLayout)
  await button('Back to seats').click()
  await button('Reset zoom').waitFor()
  assert(await page.locator('.full-venue-viewport canvas').evaluate((canvas, picker) => canvas === picker, riverCanvas))
  assert.equal(await riverCanvas.getAttribute('data-eye'), riverEye)
  await riverCanvas.dispose()
  await button('Reset zoom').click()
  assert.equal(await order.locator('li').count(), 2)

  await button('Section Left').click()
  await button('Choose by seat number').click()
  assert(await page.locator('.list-grid button').nth(4).isDisabled(), 'Seats in another section must be blocked')
  await page.getByLabel('Section', { exact: true }).selectOption('centre')
  await page.getByLabel('Row', { exact: true }).selectOption('4')
  assert(await page.locator('.list-grid button').nth(4).isDisabled(), 'Seats in another row must be blocked')
  await page.getByLabel('Row', { exact: true }).selectOption('3')
  assert(await page.locator('.list-grid button').nth(7).isDisabled(), 'A seat with a gap must be blocked')
  await choose(7)
  assert.match(await order.innerText(), /AUD \$156/)
  await page.reload()
  await button('Review order').click()
  assert.equal(await page.locator('dialog[open] li').count(), 3)
  await page.getByRole('dialog').getByRole('button', { name: 'See your 3D view for Centre · Row 3 · Seat 5' }).click()
  await page.locator('.preview-viewport canvas').waitFor()
  await page.goBack()
  await page.getByRole('dialog').waitFor()
  assert.equal(page.url(), url + riverstage)
  assert(await page.getByRole('dialog').getByRole('button', { name: 'Remove Centre · Row 3 · Seat 6' }).isDisabled())
  await page.getByRole('dialog').getByRole('button', { name: 'Remove Centre · Row 3 · Seat 7' }).press('Enter')
  assert.equal(await page.locator('.review-total strong').innerText(), 'AUD $104')
  assert.equal(await page.locator('dialog :focus').getAttribute('aria-label'), 'Remove Centre · Row 3 · Seat 6')
  await button('Confirm demo booking').click()
  const riverReference = await receipt()
  assert.match(riverReference, /^ST-/)
  assert.equal(await page.locator('dialog :focus').innerText(), 'Booking confirmed')

  await page.goto(url + derby)
  assert.equal(await button('Review order').isDisabled(), true)
  await button('Choose by seat number').click()
  await choose(33)
  assert.match(await order.innerText(), /B1 · Row 11 · Seat 33/)
  await button('Review order').click()
  await page.getByRole('dialog').getByRole('button', { name: 'Remove B1 · Row 11 · Seat 33' }).press('Enter')
  assert.equal(await page.locator('dialog :focus').innerText(), 'Review your order')
  assert.match(await page.getByRole('dialog').innerText(), /Your order is empty/)
  assert.equal(await button('Confirm demo booking').count(), 0)
  await page.goBack()
  await page.getByRole('dialog').waitFor({ state: 'hidden' })
  assert.equal(page.url(), url + derby)
  await page.goto(url + derby)
  assert.equal(await button('Review order').isDisabled(), true)
  const stadium = await venueBox(page, 'venue')
  assert.equal(await page.locator('.map-section[aria-pressed="true"]').count(), 0)
  assert.equal(await page.locator('.map-section[tabindex="0"]').count(), 1)
  assert(stadium.width >= 1000 && stadium.height >= 750, 'The venue should fill the desktop workspace')
  const canvas = page.locator('.full-venue-viewport canvas')
  const canvasChanges = await canvas.evaluateHandle((element) => {
    let count = 0
    let deletedBuffers = 0
    const prototype = WebGL2RenderingContext.prototype
    const deleteBuffer = prototype.deleteBuffer
    prototype.deleteBuffer = function (buffer) {
      deletedBuffers++
      return deleteBuffer.call(this, buffer)
    }
    const observer = new MutationObserver((records) => { count += records.length })
    observer.observe(element, { attributes: true, attributeFilter: ['width', 'height'] })
    return {
      finish() {
        const changes = count + observer.takeRecords().length
        observer.disconnect()
        prototype.deleteBuffer = deleteBuffer
        return { changes, deletedBuffers }
      },
    }
  })
  await button('Zoom in').click()
  await button('Zoom in').click()
  await button('Section B1, middle tier').click()
  assert.equal(await button('Section B1, middle tier').getAttribute('aria-pressed'), 'true')
  await checkMiddleSectionFrame(page)
  const { changes, deletedBuffers } = await canvasChanges.evaluate((observer) => observer.finish())
  assert.equal(changes, 0, 'Zoom and section transitions must leave the drawing buffer intact')
  assert(deletedBuffers < 12, 'Switching sections should reuse the stadium geometry')
  await canvasChanges.dispose()
  const upper = button('Section B1, upper tier')
  await upper.click()
  await venueBox(page, 'b1')
  assert.equal(await upper.getAttribute('aria-pressed'), 'true')
  await button('Choose by seat number').click()
  assert.equal(await page.getByLabel('Row', { exact: true }).inputValue(), '43')
  await button('Explore 3D').click()
  await venueBox(page, 'b1')
  const beforeMove = await canvas.getAttribute('data-eye')
  await page.keyboard.press('w')
  const afterMove = await canvas.getAttribute('data-eye')
  assert.notEqual(afterMove, beforeMove)
  await page.keyboard.press('e')
  assert(Number((await canvas.getAttribute('data-eye')).split(',')[1]) > Number(afterMove.split(',')[1]))
  await page.keyboard.down('q')
  try {
    await page.waitForFunction(() => Number(document.querySelector('.full-venue-viewport canvas').dataset.eye.split(',')[1]) < 35)
  } finally {
    await page.keyboard.up('q')
  }
  // From below the roof opening, flying forward meets the outer wall.
  await page.keyboard.down('w')
  try {
    await page.waitForFunction(() => Number(document.querySelector('.full-venue-viewport canvas').dataset.eye.split(',')[2]) > 125)
    await page.waitForTimeout(450)
    const z = Number((await canvas.getAttribute('data-eye')).split(',')[2])
    assert(z < 136, 'The camera should stop before entering the stadium structure')
  } finally {
    await page.keyboard.up('w')
  }
  assert.equal(await order.locator('li').count(), 0)
  await button('Section B1').press('ArrowLeft')
  assert.equal(await page.locator('.map-section:focus').getAttribute('aria-label'), 'Section A4')
  await page.keyboard.press('Enter')
  await venueBox(page, 'a4')
  await button('Section A3').click()
  await venueBox(page, 'a3')
  const lowerEye = await page.locator('.full-venue-viewport canvas').getAttribute('data-eye')
  await button('Choose by seat number').click()
  await page.getByLabel('Row', { exact: true }).selectOption('54')
  await button('Explore 3D').click()
  await page.waitForFunction((eye) => document.querySelector('.full-venue-viewport canvas').dataset.eye !== eye, lowerEye)
  const highSeat = { stand: 'a3', row: 54, seat: Math.ceil(count('a3', 11) / 2) }
  const highPoint = await stadiumChair(page, highSeat)
  await page.mouse.move(highPoint.x, highPoint.y)
  assert.match(await page.locator('.pick-feedback').innerText(), /A3 · Row 54 · Seat/, 'The upper row should be visible under the roof')
  await button('Section B1').click()
  const anchor = { stand: 'b1', row: 11, seat: 33 }
  const taken = await stadiumChair(page, { ...anchor, seat: 34 })
  await button('Players').click()
  await button('Crowd').click()
  assert.equal(await button('Players').getAttribute('aria-pressed'), 'true')
  await page.mouse.move(taken.x, taken.y)
  await page.locator('.full-venue-viewport canvas.seat-unavailable').waitFor()
  const takenCursor = await canvas.evaluate((element) => getComputedStyle(element).cursor)
  assert.match(await page.locator('.pick-feedback').innerText(), /Seat 34.*Unavailable/)
  const first = await stadiumChair(page, anchor)
  await page.mouse.move(first.x, first.y)
  await page.locator('.full-venue-viewport canvas.seat-unavailable').waitFor({ state: 'hidden' })
  assert.equal(await canvas.evaluate((element) => getComputedStyle(element).cursor), takenCursor)
  await page.mouse.click(first.x, first.y)
  assert.equal(await order.locator('li').count(), 1)
  assert.match(await order.innerText(), /B1 · Row 11 · Seat 33/)
  await button('Section A4').click()
  assert.equal(await button('Section B1').getAttribute('data-has-tickets'), 'true')
  assert.equal(await button('Section B1').getAttribute('aria-pressed'), 'false')
  assert.equal(await button('Section A4').getAttribute('aria-pressed'), 'true')
  const otherAnchor = { stand: 'a4', row: 11, seat: Math.ceil(count('a4', 11) / 2) }
  const otherSeat = { ...otherAnchor, seat: (otherAnchor.seat + 20) % 7 === 0 ? otherAnchor.seat + 1 : otherAnchor.seat }
  const other = await stadiumChair(page, otherSeat)
  await page.mouse.click(other.x, other.y)
  assert.match(await page.getByRole('status').innerText(), /no aisle between them/)
  assert.equal(await order.locator('li').count(), 1)
  assert.equal(await button('Section A4').getAttribute('aria-pressed'), 'true')
  assert.equal(await page.getByLabel('Row', { exact: true }).count(), 0)
  await button('Section B1').click()
  const next = await stadiumChair(page, { ...anchor, seat: 32 })
  await page.mouse.click(next.x, next.y)
  assert.equal(await order.locator('li').count(), 2)
  await button('Remove B1 · Row 11 · Seat 32').click()
  await page.keyboard.press('Escape')
  await venueBox(page, 'venue')
  await button('Choose by seat number').click()
  assert(await page.locator('.list-grid button').nth(33).isDisabled())
  await button('Clear seats').click()
  assert.equal(await page.locator('.map-section[data-has-tickets]').count(), 0)
  await page.getByLabel('Row', { exact: true }).selectOption('10')
  await choose(44)
  assert(await page.locator('.list-grid button').nth(44).isDisabled(), 'Consecutive seat numbers across an aisle must be blocked')
  await choose(43)
  assert.match(await order.innerText(), /USD \$50/)
  await page.reload()
  await button('Choose by seat number').click()
  assert.equal(await page.getByLabel('Row', { exact: true }).inputValue(), '10')
  assert.equal(await button('B1 · Row 10 · Seat 44 · USD $25').getAttribute('aria-pressed'), 'true')
  await page.goto(url + riverstage)
  await button('View tickets').click()
  assert.equal(await receipt(), riverReference)
  await button('Start over').click()
  assert.equal(await button('Review order').isDisabled(), true)
  assert.equal(await page.locator('.map-section').count(), 9)
  assert.equal(await page.locator('.map-section[aria-pressed="true"]').count(), 0)
  for (const section of riverSections) {
    await button('Section ' + section.label).click()
    const { perspective } = await venueProjection(page, section.id)
    for (const row of [1, section.rows]) {
      for (const seat of [1, section.width]) {
        const corner = riverPose({ stand: section.id, row, seat }).point.project(perspective)
        assert(Math.abs(corner.x) < 0.96 && Math.abs(corner.y) < 0.96, section.label + ' fits in the camera')
      }
    }
  }
  for (const seat of [22, 21]) {
    const p = await riverChair(page, { stand: 'rear-right', row: 10, seat }, 'rear-right')
    await page.mouse.click(p.x, p.y)
    assert((await order.innerText()).includes('Rear Right · Row 10 · Seat ' + seat))
  }
  assert.equal(await order.locator('li').count(), 2)
  await page.getByRole('link', { name: 'All events' }).click()
  const lateNight = page.getByRole('link', { name: 'Choose seats for Late Night Live' })
  await lateNight.click()
  await order.locator('li').nth(1).waitFor()
  assert.equal(await order.locator('li').count(), 2, 'Going to All events preserves the draft')
  await button('Clear seats').click()
  await button('Section Centre').click()
  await button('Choose by seat number').click()
  await page.getByLabel('Row', { exact: true }).selectOption('3')
  await choose(5)
  assert.equal(await order.locator('li').count(), 1)
  await page.goBack()
  await lateNight.click()
  await order.locator('li').first().waitFor()
  assert.equal(await order.locator('li').count(), 1, 'Browser Back to All events preserves the draft')
  await page.goto(url + derby)
  assert.match(await order.innerText(), /B1 · Row 10 · Seat 44/)

  for (const [event, a, b, width, height] of [[riverstage, 5, 6, 390, 844], [derby, 32, 33, 320, 568]]) {
    const phone = await browser.newPage({ viewport: { width, height }, hasTouch: true, isMobile: true })
    watch(phone)
    const tap = (name) => phone.getByRole('button', { name, exact: true }).tap()
    await phone.goto(url + event)
    await venueBox(phone, 'venue')
    assert.equal(await phone.locator('.seat-list').count(), 0, 'Mobile booking should start in 3D')
    await tap('Section map')
    await phone.locator('dialog[open]').waitFor()
    await phone.goBack()
    await phone.locator('dialog[open]').waitFor({ state: 'hidden' })
    assert.equal(phone.url(), url + event)
    if (event === derby) {
      await tap('Section map')
      await tap('Middle')
      await tap('Section B1')
      await checkMiddleSectionFrame(phone)
    }
    await tap('Section map')
    if (event === derby) await tap('Lower')
    await tap(event === derby ? 'Section B1' : 'Section Centre')
    const venue = await venueBox(phone, event === derby ? 'b1' : 'centre')
    const summary = await phone.locator('.mobile-order').boundingBox()
    assert(Math.min(venue.height, summary.y - venue.y) >= 140, 'The venue should be visible above the order bar')
    await tap('Camera')
    const zoom = await phone.getByRole('button', { name: 'Zoom in', exact: true }).boundingBox()
    assert(zoom.y + zoom.height <= summary.y, 'The order bar should leave zoom controls visible')
    const mobileCanvas = phone.locator('.full-venue-viewport canvas')
    const beforeMobileMove = await mobileCanvas.getAttribute('data-eye')
    const stick = phone.getByRole('button', { name: 'Movement joystick', exact: true })
    const pad = await stick.boundingBox()
    assert(pad.y + pad.height <= summary.y, 'The order bar should leave the joystick visible')
    const touch = await phone.context().newCDPSession(phone)
    const centre = { x: pad.x + pad.width / 2, y: pad.y + pad.height / 2 }
    await touch.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [centre] })
    await touch.send('Input.dispatchTouchEvent', {
      type: 'touchMove', touchPoints: [{ x: centre.x + 23, y: centre.y - 14 }],
    })
    await phone.waitForFunction(eye => document.querySelector('canvas').dataset.eye !== eye, beforeMobileMove)
    await touch.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] })
    await touch.detach()
    assert.notEqual(await mobileCanvas.getAttribute('data-eye'), beforeMobileMove)
    await phone.waitForFunction(() => !document.querySelector('.venue-joystick')?.style.getPropertyValue('--stick-x'))
    const stopped = await mobileCanvas.getAttribute('data-eye')
    await phone.waitForTimeout(80)
    assert.equal(await mobileCanvas.getAttribute('data-eye'), stopped)
    assert.equal(await stick.evaluate(el => el.style.getPropertyValue('--stick-x')), '')

    const readVector = async (attr) => (await mobileCanvas.getAttribute('data-' + attr)).split(',').map(Number)
    const lookDirection = async () => new Vector3(0, 0, -1).applyQuaternion(new Quaternion().fromArray(await readVector('rotation')))
    const eye = new Vector3().fromArray(await readVector('eye'))
    const facing = await lookDirection()
    await phone.getByRole('button', { name: 'Look left', exact: true }).tap()
    const left = await lookDirection()
    assert(facing.clone().cross(left).y > 0, 'Look left should yaw left')
    assert(eye.distanceTo(new Vector3().fromArray(await readVector('eye'))) < 1e-6, 'Turning should keep the camera in place')
    await phone.getByRole('button', { name: 'Look right', exact: true }).tap()
    assert(left.clone().cross(await lookDirection()).y < 0, 'Look right should yaw right')
    assert(eye.distanceTo(new Vector3().fromArray(await readVector('eye'))) < 1e-6, 'Turning should keep the camera in place')
    await tap('Reset view')
    await venueBox(phone, 'venue')
    await tap('Section map')
    await tap(event === derby ? 'Section B1' : 'Section Centre')
    const projected = event === derby
      ? await stadiumChair(phone, { ...anchor, seat: a })
      : await riverChair(phone, { stand: 'centre', row: 3, seat: a }, 'centre')
    await phone.touchscreen.tap(projected.x, projected.y)
    await phone.locator('.seat-stepper').getByText('Seat ' + a, { exact: true }).waitFor()
    assert.match(await phone.locator('.mobile-order').innerText(), /0 seats/, 'A 3D tap inspects a seat before adding it')
    await tap('Add seat')
    await tap('Next available seat')
    await phone.locator('.seat-stepper').getByText('Seat ' + b, { exact: true }).waitFor()
    await tap('Add seat')
    await tap('Choose by seat number')
    await phone.locator('.seat-list').waitFor()
    assert.equal(await phone.locator('.list-grid button[data-seat-state="selected"]').count(), 2)
    await tap('Explore 3D')
    await venueBox(phone)
    const pickerCanvas = await phone.locator('.full-venue-viewport canvas').elementHandle()
    const mobilePreview = phone.getByRole('button', { name: 'Seat view', exact: true })
    const previewButtonPosition = await mobilePreview.boundingBox()
    const reviewButtonPosition = await phone.getByRole('button', { name: 'Review order', exact: true }).boundingBox()
    assert(previewButtonPosition.x >= 0 && reviewButtonPosition.x + reviewButtonPosition.width <= width)
    await mobilePreview.tap()
    await phone.locator('.preview-viewport canvas').waitFor()
    assert(await phone.locator('.preview-viewport canvas').evaluate((canvas, picker) => canvas === picker, pickerCanvas))
    assert.equal(await mobilePreview.count(), 0, 'The preview should not offer another unlabelled seat view')
    await checkSeatGlow(phone, true)
    await phone.goBack()
    await venueBox(phone)
    assert(await phone.locator('.full-venue-viewport canvas').evaluate((canvas, picker) => canvas === picker, pickerCanvas))
    await pickerCanvas.dispose()
    assert(phone.url().endsWith(event))
    await phone.getByRole('button', { name: 'Review order', exact: true }).tap()
    assert.equal(await phone.locator('dialog[open] li').count(), 2)
    const review = phone.getByRole('dialog')
    await review.getByRole('button', { name: 'Clear seats', exact: true }).tap()
    assert.equal(await review.locator('li').count(), 0)
    await review.getByRole('button', { name: 'Undo clear', exact: true }).tap()
    assert.equal(await review.locator('li').count(), 2)
    await review.getByRole('button', { name: /See your 3D view/ }).first().tap()
    await phone.locator('canvas[data-mode="preview"]').waitFor()
    await tap('Back to order')
    await review.waitFor()
    await phone.goBack()
    await phone.getByRole('dialog').waitFor({ state: 'hidden' })
    await phone.getByRole('button', { name: 'Review order', exact: true }).tap()
    await phone.getByRole('button', { name: 'Confirm demo booking' }).tap()
    const reference = await phone.locator('.confirmation').innerText()
    assert.match(reference, /^ST-/)
    await phone.getByRole('button', { name: 'Close order' }).tap()
    await phone.getByRole('button', { name: 'View tickets' }).tap()
    assert.match(await phone.locator('.confirmation').innerText(), /^ST-/)
    await phone.getByRole('link', { name: 'Browse events' }).tap()
    await phone.locator('.event-card a[href="/' + event + '"]').tap()
    await tap('View tickets')
    assert.equal(await phone.locator('.confirmation').innerText(), reference, 'Browsing events preserves confirmed demo tickets')
    await phone.close()
  }

  const groupPhone = await browser.newPage({ viewport: { width: 740, height: 360 }, hasTouch: true, isMobile: true })
  watch(groupPhone)
  await groupPhone.goto(url + derby)
  await groupPhone.getByRole('button', { name: 'Choose by seat number', exact: true }).tap()
  for (const seat of [35, 36, 37, 38, 39, 40]) {
    await groupPhone.getByRole('button', { name: new RegExp('Seat ' + seat + ' ·') }).tap()
  }
  await groupPhone.getByRole('button', { name: 'Review order' }).tap()
  const groupDialog = groupPhone.getByRole('dialog')
  const groupReview = groupDialog.locator('.review-scroll')
  const confirmGroup = groupDialog.getByRole('button', { name: 'Confirm demo booking' })
  assert.equal(await groupDialog.locator('.review-total strong').innerText(), 'USD $150')
  assert(await groupReview.evaluate((element) => element.scrollHeight > element.clientHeight))
  assert(await groupDialog.evaluate((element) => element.scrollHeight === element.clientHeight))
  await groupReview.evaluate((element) => element.scrollTop = element.scrollHeight)
  await confirmGroup.tap()
  assert.match(await groupDialog.getByRole('status').innerText(), /^ST-/)
  assert.equal(await groupReview.evaluate((element) => element.scrollTop), 0)
  await groupPhone.close()

  const shortWindow = await browser.newPage({ viewport: { width: 1440, height: 540 } })
  watch(shortWindow)
  await shortWindow.goto(url + derby)
  await shortWindow.getByRole('button', { name: 'Choose by seat number', exact: true }).click()
  await shortWindow.getByRole('button', { name: /Seat 33 · USD/ }).click()
  const reviewButton = shortWindow.getByRole('button', { name: 'Review order', exact: true })
  const reviewBox = await reviewButton.boundingBox()
  assert(reviewBox.y + reviewBox.height <= 540, 'Checkout should stay visible in a short desktop window')
  await reviewButton.click()
  await shortWindow.getByRole('button', { name: 'Confirm demo booking' }).click()
  assert.match(await shortWindow.locator('.confirmation').innerText(), /^ST-/)
  await shortWindow.close()

  const legacy = await browser.newPage()
  watch(legacy)
  await legacy.addInitScript(() => sessionStorage.setItem('seater.friendly.demo', JSON.stringify({
    reference: 'MT-LEGACY', seats: [{ stand: 'b1', row: 11, seat: 33 }],
  })))
  await legacy.goto(url + 'events/cambodia-thailand')
  await legacy.getByRole('heading', { name: 'Event unavailable' }).waitFor()
  await legacy.getByRole('link', { name: 'Browse events' }).waitFor()
  await legacy.goto(url + 'stadium?stand=b1&row=11&seat=34&view=seat')
  await legacy.locator('.preview-viewport canvas').waitFor()
  assert.match(legacy.url(), /\/events\/phnom-penh-derby\?/)
  assert.match(await legacy.locator('.picker-header').innerText(), /Row 11 · Seat 34/)
  assert(await legacy.getByRole('button', { name: 'Review order' }).isDisabled())
  await legacy.getByRole('button', { name: 'Back to seats' }).click()
  await venueBox(legacy)
  assert.equal(new URL(legacy.url()).searchParams.has('view'), false)
  await legacy.close()

  const separated = await browser.newPage()
  watch(separated)
  await separated.addInitScript(() => {
    if (!sessionStorage.getItem('seater.orders.v1.phnom-penh-derby')) {
      sessionStorage.setItem('seater.orders.v1.phnom-penh-derby', JSON.stringify({
        draft: [{ stand: 'b1', row: 11, seat: 33 }, { stand: 'b1', row: 12, seat: 32 }], receipt: null,
      }))
    }
  })
  await separated.goto(url + derby)
  await separated.getByRole('button', { name: 'Review order' }).click()
  assert(await separated.getByRole('button', { name: 'Confirm demo booking' }).isDisabled())
  await separated.getByRole('dialog').getByRole('button', { name: 'Remove B1 · Row 12 · Seat 32' }).click()
  assert.equal(await separated.getByRole('button', { name: 'Confirm demo booking' }).isDisabled(), false)
  await separated.close()

  const fallback = await browser.newPage()
  watch(fallback)
  const rendererRequests = []
  fallback.on('request', request => {
    if (/\/assets\/(three|Viewer|BookingScene)-.*\.js$/.test(request.url())) rendererRequests.push(request.url())
  })
  await fallback.addInitScript(() => {
    const original = HTMLCanvasElement.prototype.getContext
    HTMLCanvasElement.prototype.getContext = function (kind, options) {
      return kind.startsWith('webgl') ? null : original.call(this, kind, options)
    }
  })
  await fallback.goto(url + riverstage)
  assert.match(await fallback.locator('.seat-list').innerText(), /3D is unavailable/)
  await fallback.getByRole('button', { name: 'Centre · Row 3 · Seat 5 · AUD $52', exact: true }).press('Enter')
  await fallback.getByRole('button', { name: 'Review order' }).click()
  assert.equal(await fallback.locator('.review-total strong').innerText(), 'AUD $52')
  assert.deepEqual(rendererRequests, [], 'List-only checkout should skip the 3D renderer')
  assert.deepEqual(errors, [])
  console.log('Full-venue picking, seat list selection, desktop and touch checkout, previews, legacy links and list fallback passed')
} finally {
  await close()
}
