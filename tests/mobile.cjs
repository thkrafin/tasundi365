const { chromium } = require('@playwright/test')
const { spawn } = require('node:child_process')
const fs = require('node:fs'),
  path = require('node:path'),
  os = require('node:os'),
  assert = require('node:assert/strict')
const { createInterface } = require('node:readline')
const temp = fs.mkdtempSync(path.join(os.tmpdir(), 'tasundi-browser-'))
const child = spawn(
  'src-tauri/target/debug/examples/test_bridge.exe',
  [path.join(temp, 'test.db')],
  { stdio: ['pipe', 'pipe', 'inherit'] },
)
const pending = []
createInterface({ input: child.stdout }).on('line', (line) => {
  const response = JSON.parse(line),
    [resolve, reject] = pending.shift()
  response.error ? reject(Error(response.error)) : resolve(response.ok)
})
const db = (req) =>
  new Promise((resolve, reject) => {
    pending.push([resolve, reject])
    child.stdin.write(JSON.stringify(req) + '\n')
  })
async function run() {
  const { createServer } = await import('vite')
  const server = await createServer({
    server: { port: 5192, host: '127.0.0.1', watch: { ignored: ['**/src-tauri/**'] } },
  })
  await server.listen()
  const browser = await chromium.launch({ channel: 'chrome', headless: true })
  try {
    const page = await browser.newPage({
      viewport: { width: 390, height: 844 },
      hasTouch: true,
      isMobile: true,
      timezoneId: 'Asia/Dhaka',
    })
    page.setDefaultTimeout(20000)
    page.setDefaultNavigationTimeout(90000)
    await page.emulateMedia({ reducedMotion: 'reduce' })
    const errors = []
    page.on('pageerror', (e) => errors.push(e.message))
    await page.exposeFunction('testDatabase', db)
    await page.clock.install({ time: new Date('2024-02-28T23:59:00+06:00') })
    await page.goto('http://127.0.0.1:5192')
    const swipe = (dx, dy = 0) =>
      page.evaluate(
        ([dx, dy]) => {
          const main = document.querySelector('main')
          const touch = (x, y) => new Touch({ identifier: 1, target: main, clientX: x, clientY: y })
          main.dispatchEvent(new TouchEvent('touchstart', { touches: [touch(160, 100)] }))
          main.dispatchEvent(
            new TouchEvent('touchend', {
              touches: [],
              changedTouches: [touch(160 + dx, 100 + dy)],
            }),
          )
        },
        [dx, dy],
      )
    await page.waitForSelector('.dashboard')
    assert.equal(await page.locator('.dial circle').count(), 3)
    await swipe(-100, 180)
    assert(await page.isVisible('.dashboard'))
    await swipe(-105)
    await page.waitForSelector('.daycard')
    await page.context().setOffline(true)
    const center = () => page.locator('.daycard.selected').getAttribute('data-date')
    const btn = (name) => page.getByRole('button', { name, exact: true })
    assert.equal(await center(), '2024-02-28')
    await page.clock.fastForward(65000)
    assert.equal(await center(), '2024-02-29')
    for (const [width, height] of [
      [320, 640],
      [360, 740],
      [390, 844],
      [430, 932],
    ]) {
      await page.setViewportSize({ width, height })
      const size = await page.evaluate(() => [
        document.body.scrollWidth,
        document.querySelector('.week').getBoundingClientRect().bottom,
        document.querySelector('nav').getBoundingClientRect().top,
      ])
      assert.ok(size[0] <= width && size[1] <= size[2], `layout ${width}x${height}: ${size}`)
    }
    await page.setViewportSize({ width: 390, height: 844 })
    assert.equal(
      await page.evaluate(() => document.documentElement.classList.contains('dark')),
      true,
    )
    await page.clock.fastForward(6 * 3600000)
    await page.waitForFunction(() => !document.documentElement.classList.contains('dark'))
    await page.screenshot({ path: 'tests/week.png' })
    await swipe(105)
    await page.waitForSelector('.dashboard')
    await page.screenshot({ path: 'tests/rings.png' })
    await btn('Quick add').click()
    await btn('Diary entry').click()
    await page.getByLabel('Journal text').fill('Field diary')
    await page.getByText(/· Saved/).waitFor()
    await page.screenshot({ path: 'tests/diary.png' })
    const sample = await page.evaluate(() => {
      const c = document.createElement('canvas')
      c.width = 700
      c.height = 850
      const ctx = c.getContext('2d')
      ctx.fillRect(0, 0, 700, 850)
      ctx.fillStyle = 'white'
      ctx.beginPath()
      ctx.moveTo(110, 45)
      ctx.lineTo(630, 65)
      ctx.lineTo(610, 780)
      ctx.lineTo(60, 805)
      ctx.fill()
      ctx.fillStyle = 'black'
      ctx.font = '46px sans-serif'
      ctx.fillText('Tasundi scan', 170, 220)
      return c.toDataURL()
    })
    await btn('Attach').click()
    await btn('Import page').click()
    await page
      .locator('input[accept="image/*"]')
      .setInputFiles({
        name: 'page.png',
        mimeType: 'image/png',
        buffer: Buffer.from(sample.split(',')[1], 'base64'),
      })
    await page.locator('.corner').first().waitFor()
    await btn('Preview').click()
    const result = await page.locator('.paper img').evaluate(async (el) => {
      await el.decode()
      return [el.naturalWidth, el.naturalHeight]
    })
    assert.ok(result[0] > 530 && result[0] < 565 && result[1] > 735 && result[1] < 780)
    await btn('Save page').click()
    await page.getByText(/· Saved/).waitFor()
    await btn('Back to diary').click()
    await btn('Home').click()
    await btn('Diary').click()
    await page.locator('.memory').click()
    assert.match(await page.getByLabel('Journal text').innerText(), /Field diary/)
    assert.equal(await page.getByAltText('Page 1').count(), 1)
    await btn('Quick add').click()
    await btn('Focus').click()
    await page.locator('.clockcard.study').scrollIntoViewIfNeeded()
    await page.screenshot({ path: 'tests/focus.png' })
    await btn('Settings').click()
    await page.getByLabel('Pro controls').check()
    await btn('Close settings').click()
    await btn('Run').click()
    await page.screenshot({ path: 'tests/fitness.png' })
    await btn('BMI').click()
    await page.getByLabel('Height (cm)').fill('175')
    await page.getByLabel('Weight (kg)', { exact: true }).fill('70')
    assert.match(await page.locator('output').innerText(), /22\.9/)
    await btn("Save today's weight").click()
    await btn('Imperial').click()
    await page.getByLabel('Feet').fill('5')
    await page.getByLabel('Inches').fill('10')
    await page.getByLabel('Weight (lb)').fill('180')
    assert.match(await page.locator('output').innerText(), /25\.8/)
    await page.getByLabel('Inches').fill('12')
    assert.equal(await page.locator('output').count(), 0)
    await btn('Workout').click()
    await btn('Start workout').click()
    await page.clock.fastForward(65000)
    await btn('Pause workout').click()
    await btn('Log 1 full minutes').click()
    await btn('+30 min').click()
    await btn('Home').click()
    assert.match(await page.locator('.rings').innerText(), /31 min/)
    await btn('View streak and analytics').click()
    assert.match(await page.locator('dialog[open]').innerText(), /31 min this week/)
    await btn('Close analytics').click()
    await page.setViewportSize({ width: 320, height: 640 })
    for (const name of ['Home', 'Run', 'Workout', 'BMI']) {
      await (name === 'Run' ? page.locator('nav').getByText('Run') : btn(name)).click()
      assert.ok(await page.evaluate(() => document.body.scrollWidth <= 320), name)
    }
    assert.match(await page.locator('.fitness').innerText(), /70.0 kg/)
    await page.setViewportSize({ width: 390, height: 844 })
    await btn('Weekly').click()
    await btn('Toggle theme').click()
    assert.equal(
      await page.evaluate(() => getComputedStyle(document.body).backgroundColor),
      'rgb(0, 0, 0)',
    )
    await page.screenshot({ path: 'tests/dark.png' })
    await btn('Home').click()
    await page.screenshot({ path: 'tests/rings-dark.png' })
    await btn('Weekly').click()
    const gesture = async (ratio) =>
      page.evaluate((ratio) => {
        const main = document.querySelector('main')
        for (const [event, length] of [
          ['touchstart', 100],
          ['touchmove', 100 * ratio],
          ['touchmove', 100 * ratio],
          ['touchend', 0],
          ['touchend', 0],
        ]) {
          const touches = length
            ? [0, length].map(
                (x, i) => new Touch({ identifier: i, target: main, clientX: x, clientY: 40 }),
              )
            : []
          main.dispatchEvent(new TouchEvent(event, { touches, bubbles: true, cancelable: true }))
        }
      }, ratio)
    await gesture(0.5)
    assert.equal(await page.locator('.cell').count(), 29)
    await gesture(0.5)
    assert.equal(await page.locator('.cell').count(), 366)
    await page.locator('[data-date="2024-12-31"]').click()
    assert.equal(await center(), '2024-12-31')
    await gesture(2)
    await page.getByLabel('Fajr').check()
    await page.getByLabel('Morning repetitions').fill('20')
    await page.getByLabel('Noon repetitions', { exact: true }).fill('20')
    await page.getByLabel('Noon repetitions', { exact: true }).blur()
    assert.equal(await page.locator('[data-kind=squat] .percent').textContent(), '66.7%')
    await page.getByLabel('Daily notes').fill('Offline note\nদৈনিক')
    await page.locator('textarea').press('End')
    await page.locator('textarea').pressSequentially(' 365')
    await btn('Start Set 1').click()
    await btn('Start study').click()
    await page.clock.fastForward(60100)
    await btn('Pause study').click()
    await page.waitForFunction(() =>
      document.querySelector('[data-kind=study] small').textContent.includes('1 /'),
    )
    await page.context().setOffline(false)
    await page.reload()
    await btn('Weekly').click()
    await page.waitForSelector('.daycard')
    assert.equal(await center(), '2024-02-29')
    await page.getByLabel('Go to date').fill('2024-12-31')
    await page.locator('.daycard.selected').click()
    assert.equal(await page.getByLabel('Daily notes').inputValue(), 'Offline note\nদৈনিক 365')
    assert.ok(await page.getByLabel('Fajr').isChecked())
    assert.equal(await btn('Pause Set 1').count(), 1)
    await page.clock.fastForward(310000)
    assert.equal(await page.getByLabel('Complete Set 1').isChecked(), false)
    assert.equal(await btn('Start Set 1').count(), 1)
    await page.getByLabel('New habit title').fill('Daily reading')
    await page.getByLabel('Repeat daily').check()
    await btn('Add').click()
    await page.getByLabel('Complete Daily reading').check()
    await btn('Settings for Daily reading').click()
    await btn('Move up').click()
    await btn('Duplicate for today').click()
    assert.equal(await page.locator('[data-kind=check]').count(), 2)
    await page.evaluate(() => window.scrollTo(0, 0))
    await page.screenshot({ path: 'tests/daily.png' })
    await btn('Settings').click()
    const saved = page.waitForEvent('download')
    await btn('Export JSON').click()
    const download = await saved
    const backup = await download.path()
    const exported = JSON.parse(fs.readFileSync(backup, 'utf8'))
    assert.equal(exported.days['2024-12-31'].notes, 'Offline note\nদৈনিক 365')
    await btn('Close settings').click()
    await page.getByLabel('Daily notes').fill('After backup')
    await btn('Settings').click()
    page.once('dialog', (d) => d.accept())
    await page.locator('input[type=file]').setInputFiles(backup)
    await page.locator('dialog[open]').waitFor({ state: 'hidden' })
    assert.equal(await page.getByLabel('Daily notes').inputValue(), 'Offline note\nদৈনিক 365')
    await btn('Settings').click()
    page.once('dialog', (d) => d.accept())
    await btn('Undo last restore').click()
    await page.locator('dialog[open]').waitFor({ state: 'hidden' })
    assert.equal(await page.getByLabel('Daily notes').inputValue(), 'After backup')
    await btn('Weekly').click()
    await btn('Today').click()
    assert.equal(await center(), '2024-02-29')
    await btn('Settings').click()
    await btn('Encrypted full backup').click()
    await page.getByPlaceholder(/Backup password/).fill('sample-device-backup')
    const encrypted = page.waitForEvent('download')
    await btn('Export').click()
    const encryptedPath = await (await encrypted).path()
    const raw = fs.readFileSync(encryptedPath, 'utf8')
    assert.equal(JSON.parse(raw).reboot, 2)
    assert(!raw.includes('Field diary'))
    await btn('Settings').click()
    await page.locator('input[type=file]').setInputFiles(encryptedPath)
    await page.getByPlaceholder(/Backup password/).fill('sample-device-backup')
    page.once('dialog', (d) => d.accept())
    await btn('Restore').click()
    await page.waitForSelector('.dashboard')
    await btn('Diary').click()
    await page.locator('.memory').filter({ hasText: 'Field diary' }).waitFor()
    await btn('Diary privacy').click()
    await page.getByPlaceholder(/New PIN/).fill('913221')
    await btn('Set PIN').click()
    await btn('Lock now').click()
    await page.getByPlaceholder('Diary PIN', { exact: true }).fill('913221')
    await btn('Unlock').click()
    await page.locator('.memory').first().waitFor()
    await btn('Weekly').click()
    assert.deepEqual(errors, [])
    console.log(
      'PASS: Rust SQLite + Svelte, 4 portrait sizes, offline edits, light/AMOLED, midnight, pinch, leap/year anchor, prayers, squats, study, timer reload/expiry, custom habits, reorder/duplicate, Unicode notes.',
    )
  } finally {
    await browser.close()
    await server.close()
  }
}
run()
  .catch((e) => {
    console.error(e)
    process.exitCode = 1
  })
  .finally(() => {
    child.stdin.end()
    child.kill()
    process.exit(process.exitCode || 0)
  })
