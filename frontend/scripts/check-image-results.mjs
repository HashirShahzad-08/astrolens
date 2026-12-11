// Regression check for the Image Investigation results page: a result must never blank the site.
//
// It feeds the page FAKE responses in the REAL shape of POST /api/image/analyze (see
// backend/tests/fixtures_real_shape.py: missing NASA dates, null SIMBAD parts, 160 distances,
// cached results, very long odd text) through the FAKE test server, and checks for each one:
//   - the page is still alive (the app root has content, no black screen),
//   - no error-boundary message (nothing failed to draw),
//   - no sideways overflow (long text wraps),
//   - no console errors (run against the DEV server to also catch React "same key" warnings).
// Then it forces a drawing error on purpose and checks that the SAFETY NET works: the error
// boundary message appears, the navigation bar is still there, and the other sections still show.
//
// Start the fake server and the frontend first (neither is started by this script):
//   python backend/tests/fake_agent_server.py            (FAKE DATA, port 8001)
//   VITE_API_BASE_URL=http://127.0.0.1:8001 npx vite --port 5182     (or a build served on another port)
//   node scripts/check-image-results.mjs http://127.0.0.1:5182 [--shot FILE] [--browser PATH]
// The page must show the fake server's "12 Gemini calls left" first, so a real backend is never used.
// Prints PASS/FAIL lines; exit code 1 if anything failed. It always closes its browser.
import { spawn, spawnSync } from 'node:child_process'
import { existsSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import path from 'node:path'

const args = process.argv.slice(2)
const option = (name) => (args.indexOf(name) >= 0 ? args[args.indexOf(name) + 1] : undefined)
const base = (args[0] ?? '').replace(/\/+$/, '')
if (!/^https?:\/\//.test(base)) {
  console.log('usage: node scripts/check-image-results.mjs http://127.0.0.1:PORT [--shot FILE] [--browser PATH]')
  process.exit(2)
}
const browserPath =
  option('--browser') ??
  [
    'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe',
    'C:/Program Files/Microsoft/Edge/Application/msedge.exe',
    'C:/Program Files/Google/Chrome/Application/chrome.exe',
    '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
    '/usr/bin/google-chrome',
    '/usr/bin/chromium',
  ].find((p) => existsSync(p))
if (!browserPath) {
  console.log('No Edge or Chrome found; pass --browser PATH')
  process.exit(2)
}

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms))
let failed = 0
const check = (label, ok, info = '') => {
  if (!ok) failed++
  console.log(`[${ok ? 'PASS' : 'FAIL'}] ${label}${info ? ` ${info}` : ''}`)
}

// A tiny file per fixture; the fixture is chosen by a word in the FILE NAME (the fake server ignores the bytes).
const dir = mkdtempSync(path.join(tmpdir(), 'astrolens-image-check-'))
const files = {}
for (const name of ['realfull', 'realnull', 'realerr', 'realempty']) {
  files[name] = path.join(dir, `${name}.jpg`)
  writeFileSync(files[name], Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0, 16, 0x4a, 0x46, 0x49, 0x46, 0, 1, 1, 0, 0, 1, 0, 1, 0, 0, 0xff, 0xd9]))
}

const port = 9900 + Math.floor(Math.random() * 90)
const profile = mkdtempSync(path.join(tmpdir(), 'astrolens-image-profile-'))
const proc = spawn(browserPath, [
  '--headless=new', `--remote-debugging-port=${port}`, `--user-data-dir=${profile}`, '--no-first-run', '--hide-scrollbars',
  '--disable-backgrounding-occluded-windows', '--disable-renderer-backgrounding', '--disable-features=CalculateNativeWinOcclusion',
  '--enable-unsafe-swiftshader', '--window-size=1440,900', 'about:blank',
])
function cleanup() {
  try {
    if (process.platform === 'win32') spawnSync('taskkill', ['/F', '/T', '/PID', String(proc.pid)])
    else proc.kill('SIGKILL')
  } catch {
    /* already gone */
  }
  for (const p of [dir, profile]) {
    try {
      rmSync(p, { recursive: true, force: true })
    } catch {
      /* a file may still be locked: harmless, it is in the temp folder */
    }
  }
}
process.on('exit', cleanup)
setTimeout(() => {
  console.log('[FAIL] timed out')
  cleanup()
  process.exit(1)
}, 240000)

let target
for (let i = 0; i < 60 && !target; i++) {
  await sleep(200)
  try {
    target = (await (await fetch(`http://127.0.0.1:${port}/json/list`)).json()).find((t) => t.type === 'page')
  } catch {
    /* still starting */
  }
}
if (!target) {
  console.log('[FAIL] the browser did not start')
  process.exit(1)
}
const ws = new WebSocket(target.webSocketDebuggerUrl)
await new Promise((resolve) => ws.addEventListener('open', resolve))
let id = 0
const pending = new Map()
let consoleErrors = []
ws.addEventListener('message', (event) => {
  const msg = JSON.parse(event.data)
  if (msg.id && pending.has(msg.id)) {
    pending.get(msg.id)(msg)
    pending.delete(msg.id)
  }
  if (msg.method === 'Runtime.consoleAPICalled' && msg.params.type === 'error')
    consoleErrors.push(msg.params.args.map((a) => a.value ?? a.description ?? '').join(' ').slice(0, 160))
  if (msg.method === 'Runtime.exceptionThrown') consoleErrors.push(String(msg.params.exceptionDetails.exception?.description ?? msg.params.exceptionDetails.text).slice(0, 160))
})
const send = (method, params = {}) =>
  new Promise((resolve) => {
    const n = ++id
    pending.set(n, resolve)
    ws.send(JSON.stringify({ id: n, method, params }))
  })
const evaluate = async (expression) => (await send('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true })).result?.result?.value
const waitFor = async (expression, ms = 20000) => {
  for (let t = 0; t < ms; t += 250) {
    if (await evaluate(`Boolean(${expression})`)) return true
    await sleep(250)
  }
  return false
}
await send('Page.enable')
await send('Runtime.enable')
await send('Emulation.setFocusEmulationEnabled', { enabled: true })

// Open the page, make sure it is talking to the FAKE server, upload the file, press Analyze.
async function analyse(file, { beforeResult } = {}) {
  consoleErrors = []
  await send('Page.navigate', { url: `${base}/image-investigation` })
  await send('Page.bringToFront')
  const fake = await waitFor(`document.body.innerText.includes('12 Gemini calls left')`, 30000)
  if (!fake) throw new Error('ABORT: the page does not show the fake server ("12 Gemini calls left"). Not continuing.')
  const doc = await send('DOM.getDocument', { depth: -1 })
  const node = await send('DOM.querySelector', { nodeId: doc.result.root.nodeId, selector: '#image-file' })
  await send('DOM.setFileInputFiles', { nodeId: node.result.nodeId, files: [file] })
  await sleep(400)
  await evaluate(`document.querySelector('main form button[type=submit]')?.click()`)
  if (beforeResult) await beforeResult()
  const shown = await waitFor(`document.querySelector('#facts-title') || document.querySelector('[data-error-boundary]')`)
  await sleep(1200)
  return shown
}
const state = () =>
  evaluate(`JSON.stringify({
    alive: document.getElementById('root').children.length > 0 && document.body.innerText.length > 50,
    boundaries: document.querySelectorAll('[data-error-boundary]').length,
    overflow: document.documentElement.scrollWidth - innerWidth,
    nav: Boolean(document.querySelector('nav[aria-label="Main"]')),
    facts: Boolean(document.querySelector('#facts-title')), limits: Boolean(document.querySelector('#limits-title')),
    message: document.querySelector('[data-error-boundary]')?.textContent.slice(0, 120) ?? null })`).then(JSON.parse)

try {
  for (const name of ['realfull', 'realnull', 'realerr', 'realempty']) {
    const shown = await analyse(files[name])
    const s = await state()
    check(`${name}: result shown, page alive`, shown && s.alive && s.nav)
    check(`${name}: nothing failed to draw`, s.boundaries === 0)
    check(`${name}: no sideways overflow`, s.overflow <= 0, `(${s.overflow}px)`)
    check(`${name}: no console errors`, consoleErrors.length === 0, consoleErrors[0] ?? '')
  }

  // The safety net: force a drawing error (numbers fail to format) just before the result arrives.
  await analyse(files.realfull, {
    beforeResult: () =>
      evaluate(`Number.prototype.toLocaleString = function () { throw new Error('FAKE forced drawing error (test)') }; true`),
  })
  const s = await state()
  check('forced error: the page is NOT blank', s.alive)
  check('forced error: a calm message is shown', s.boundaries >= 1 && /Something went wrong showing this result/.test(s.message ?? ''), `(${s.boundaries} message(s))`)
  check('forced error: the navigation bar still works', s.nav)
  check('forced error: other sections still show', s.limits)
  const shot = option('--shot')
  if (shot) {
    await evaluate(`document.querySelector('[data-error-boundary]')?.scrollIntoView({ block: 'center', behavior: 'instant' })`)
    await sleep(400)
    writeFileSync(shot, Buffer.from((await send('Page.captureScreenshot', { format: 'png' })).result.data, 'base64'))
  }
} catch (error) {
  failed++
  console.log(`[FAIL] ${error.message}`)
}
cleanup()
console.log(failed ? `${failed} check(s) FAILED` : 'All checks passed')
process.exit(failed ? 1 : 0)
