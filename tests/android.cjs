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
  const browser = await chromium.connectOverCDP('http://127.0.0.1:9426', { timeout: 30000 })
  const page = browser.contexts()[0].pages()[0]
  assert.ok(page, 'WebView unavailable')
  page.setDefaultTimeout(12000)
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
    await browser.close()
    console.log(
      'PASS: Android cold launch, offline WebView, SQLite saves, background/foreground, process recreation and running timer restoration',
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
