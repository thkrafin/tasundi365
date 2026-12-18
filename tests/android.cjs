// Lifecycle smoke test for a dedicated, disposable Android emulator only.
// Pass a debug APK with the emulator ABI; never exercise a user's device data.
const { execFileSync } = require('node:child_process')
const path = require('node:path')
const assert = require('node:assert/strict')
const { chromium } = require('@playwright/test')
const serial = process.argv[2],
  apk = process.argv[3]
assert.match(serial || '', /^emulator-\d+$/)
assert.ok(apk, 'Provide a debug APK path')
const pkg = 'com.tasundi.habit365'
const adb = (...args) =>
  execFileSync(
    path.join(process.env.ANDROID_HOME, 'platform-tools', 'adb.exe'),
    ['-s', serial, ...args],
    { encoding: 'utf8', timeout: 90000 },
  ).trim()
const shell = (...args) => adb('shell', ...args)
assert.equal(adb('emu', 'avd', 'name').split(/\r?\n/)[0].trim(), 'Tasundi365_QA')
const port = 'tcp:9426'
async function connect() {
  shell('am', 'start', '-W', '-n', `${pkg}/.MainActivity`)
  const pid = shell('pidof', pkg)
  assert.ok(pid, 'Android app process missing')
  adb('forward', port, 'localabstract:webview_devtools_remote_' + pid)
  const endpoint = 'http://127.0.0.1:9426'
  const deadline = Date.now()+25000
  while (true) {
    const tabs = await fetch(endpoint+'/json/list').then(r=>r.json()).catch(()=>[])
    if (tabs.some(t=>t.type==='page'&&t.url.includes('tauri.localhost'))) break
    if(Date.now()>deadline) throw Error('No Tauri WebView: '+JSON.stringify(tabs.map(t=>t.url)))
    await new Promise(resolve=>setTimeout(resolve,250))
  }
  const browser = await chromium.connectOverCDP(endpoint, { timeout: 30000, noDefaults:true })
  const page = browser.contexts()[0].pages()[0]
  assert.ok(page, 'WebView unavailable')
  page.setDefaultTimeout(12000)
  await page.getByRole('button', { name: 'Weekly', exact: true }).click()
  await page.waitForSelector('.daycard')
  assert.equal(await page.locator('.daycard').count(), 7)
  assert.ok(!page.url().includes(':5173'), 'Unexpected dependency on Vite')
  return { browser, page }
}
async function run() {
  console.log(adb('install', '-r', apk))
  const previous = shell('settings', 'get', 'global', 'airplane_mode_on')
  try {
    shell('cmd', 'connectivity', 'airplane-mode', 'enable')
    shell('pm', 'grant', pkg, 'android.permission.POST_NOTIFICATIONS')
    let { browser, page } = await connect()
    const note = 'Device smoke ' + Date.now()
    await page.locator('.selected.daycard').click()
    await page.getByLabel('Daily notes').fill(note)
    await page.getByLabel('Fajr').check()
    await page.getByRole('button', { name: 'Start Set 1', exact: true }).click()
    await page.getByRole('button', { name: 'Pause Set 1', exact: true }).waitFor()
    await page.getByRole('button', { name: 'Settings', exact: true }).click()
    await page.waitForFunction(() =>
      document.querySelector('dialog[open]')?.textContent.includes('SQLite'),
    )
    await page.getByRole('button', { name: 'Close settings', exact: true }).click()
    shell('input', 'keyevent', 'KEYCODE_HOME')
    shell('am', 'start', '-W', '-n', `${pkg}/.MainActivity`)
    await page.getByRole('button', { name: 'Pause Set 1', exact: true }).waitFor()
    await browser.close()
    shell('am', 'force-stop', pkg)
    ;({ browser, page } = await connect())
    await page.locator('.selected.daycard').click()
    assert.equal(await page.getByLabel('Daily notes').inputValue(), note)
    assert.ok(await page.getByLabel('Fajr').isChecked())
    await page.getByRole('button', { name: 'Pause Set 1', exact: true }).waitFor()
    await page.getByRole('button', { name: 'Reset Set 1', exact: true }).click()
    assert.ok(!(await page.getByLabel('Complete Set 1').isChecked()))
    shell('pm', 'grant', pkg, 'android.permission.ACCESS_COARSE_LOCATION')
    shell('pm', 'grant', pkg, 'android.permission.ACCESS_FINE_LOCATION')
    shell('cmd', 'location', 'set-location-enabled', 'true')
    const press = (name) => page.getByRole('button', { name, exact: true }).click()
    await page
      .locator('nav')
      .getByText(/Run|Live/)
      .click()
    const snapshot = () => page.evaluate(() => JSON.parse(window.TasundiDevice.runState()))
    if ((await snapshot()).live) await press('Pause run')
    if ((await snapshot()).start) {
      page.once('dialog', (d) => d.accept())
      await press('Discard')
    }
    await press('Offline GPS')
    const fix = (lat) => adb('emu', 'geo', 'fix', '-122.084', String(lat), '10', '10', '6')
    fix(37.42)
    await press('Start run')
    await page.waitForFunction(() => JSON.parse(window.TasundiDevice.runState()).live)
    fix(37.42)
    await page.waitForFunction(() => JSON.parse(window.TasundiDevice.runState()).accuracy > 0)
    shell('input','keyevent','KEYCODE_HOME')
    for (let i = 1; i <= 5; i++) {
      await page.waitForTimeout(1250)
      fix(37.42 + i * 0.00005)
    }
    shell('am','start','-W','-n',`${pkg}/.MainActivity`)
    await page.waitForFunction(() => JSON.parse(window.TasundiDevice.runState()).meters > 13)
    await press('Pause run')
    await page.getByText('Save run', { exact: true }).waitFor()
    const paused = await snapshot()
    console.log('GPS simulation:', paused.meters, 'm')
    assert.ok(paused.meters > 13 && paused.meters < 36)
    fix(37.43)
    await press('Resume run')
    await page.getByText('Pause run', { exact: true }).waitFor()
    fix(37.43)
    await page.waitForFunction(() => JSON.parse(window.TasundiDevice.runState()).accuracy > 0)
    await press('Pause run')
    await page.getByText('Save run', { exact: true }).waitFor()
    assert.equal((await snapshot()).meters, paused.meters)
    await press('Save run')
    await page.getByText('Start run', { exact: true }).waitFor()
    assert.equal((await snapshot()).history.at(-1).meters, paused.meters)
    await press('Assisted')
    await press('Start run')
    await page.getByText('Pause run', { exact: true }).waitFor()
    assert.equal((await snapshot()).assisted, true)
    await press('Pause run')
    page.once('dialog', (d) => d.accept())
    await press('Discard')
    await press('Offline GPS')
    await press('BMI')
    await page.getByLabel('Height (cm)').fill('180')
    await page.getByLabel('Weight (kg)').fill('81')
    assert.match(await page.locator('output').innerText(), /25\.0/)
    await browser.close()
    shell('am','force-stop',pkg)
    ;({browser,page}=await connect())
    const restored=await snapshot()
    assert.equal(restored.history.at(-1).meters,paused.meters)
    assert.ok(!restored.start&&!restored.live)
    await browser.close()
    console.log(
      'PASS: Android offline lifecycle, SQLite, timer recovery, simulated GPS, pause/resume, history, assisted mode selection and BMI',
    )
  } finally {
    if (previous !== '1') shell('cmd', 'connectivity', 'airplane-mode', 'disable')
    adb('forward', '--remove', port)
  }
}
run().catch((error) => {
  console.error(error)
  process.exit(1)
})
