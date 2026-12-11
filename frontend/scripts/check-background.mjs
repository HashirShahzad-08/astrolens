// Regression check for the star background (SpaceBackground.jsx): the stars must never vanish.
//
// It opens the app in a headless Edge or Chrome, hides the page content, takes screenshots of
// the background alone and counts the visible stars. Run it against the DEV server
// (npm run dev) and against a production build (npm run build + npm run preview), because
// development mode (React StrictMode) builds, destroys and builds things again.
//
// What it checks (window 1440 x 900, where the 3D stars are used):
//   1. Home, Space Explorer and Report each show stars at 0.3 s, 1 s, 3 s and 10 s after
//      loading, and end on the 3D stars.
//   2. Moving between pages with the top navigation (no reload) keeps the stars.
//   3. With --hmr FILE (dev server only): a harmless comment is added to FILE (and removed
//      again afterwards); the stars must survive the hot reload.
//   4. "Reduce motion" switched on: still 2D stars. WebGL switched off: 2D stars.
//   5. No console errors or warnings (except ones matching --ignore).
//
// Usage (the app must already be running; Node 22 or newer):
//   node scripts/check-background.mjs http://localhost:5190 [--hmr src/components/space/spaceScene.js]
//        [--wait-for-text "Gemini calls left"] [--ignore "exoplanets/search"] [--browser PATH]
// --wait-for-text: wait until this text is on the AI Scientist page before checking (to be sure
//   the page talks to the backend you expect, for example a fake test server).
// It prints PASS/FAIL lines and exits with code 1 if anything failed. It starts nothing but the
// browser, and always closes that browser at the end.
import { spawn } from 'node:child_process'
import { appendFileSync, existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import path from 'node:path'

const args = process.argv.slice(2)
const option = (name) => {
  const i = args.indexOf(name)
  return i >= 0 ? args[i + 1] : undefined
}
const base = (args[0] ?? '').replace(/\/+$/, '')
if (!/^https?:\/\//.test(base)) {
  console.log('usage: node scripts/check-background.mjs http://localhost:PORT [--hmr FILE] [--wait-for-text TEXT] [--ignore REGEX]')
  process.exit(2)
}
const hmrFile = option('--hmr')
const waitText = option('--wait-for-text')
const ignore = option('--ignore') ? new RegExp(option('--ignore')) : null
// Messages that are expected, not problems: the animation library (Motion) notes in
// development that "reduce motion" is on, which this check switches on on purpose.
const EXPECTED = [/You have Reduced Motion enabled on your device/]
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
const results = []
const check = (label, ok, info = '') => {
  results.push(Boolean(ok))
  console.log(`[${ok ? 'PASS' : 'FAIL'}] ${label}${info ? ` ${info}` : ''}`)
}

// ---------- a tiny DevTools-protocol driver (one browser per call, always closed) ----------
const browsers = new Set()
async function openBrowser({ width = 1440, height = 900, flags = [], reducedMotion = false } = {}) {
  const port = 9600 + Math.floor(Math.random() * 300)
  const profile = mkdtempSync(path.join(tmpdir(), 'astrolens-bg-check-'))
  const proc = spawn(browserPath, [
    '--headless=new', `--remote-debugging-port=${port}`, `--user-data-dir=${profile}`, '--no-first-run',
    '--hide-scrollbars', '--disable-backgrounding-occluded-windows', '--disable-renderer-backgrounding',
    '--disable-features=CalculateNativeWinOcclusion', '--enable-unsafe-swiftshader', `--window-size=${width},${height}`,
    ...flags, 'about:blank',
  ])
  const handle = { proc, profile }
  browsers.add(handle)
  let target
  for (let i = 0; i < 60 && !target; i++) {
    await sleep(200)
    try {
      target = (await (await fetch(`http://127.0.0.1:${port}/json/list`)).json()).find((t) => t.type === 'page')
    } catch {
      /* still starting */
    }
  }
  if (!target) throw new Error('the browser did not start')
  const ws = new WebSocket(target.webSocketDebuggerUrl)
  await new Promise((resolve) => ws.addEventListener('open', resolve))
  let id = 0
  const pending = new Map()
  const consoleMessages = []
  ws.addEventListener('message', (event) => {
    const msg = JSON.parse(event.data)
    if (msg.id && pending.has(msg.id)) {
      pending.get(msg.id)(msg)
      pending.delete(msg.id)
    }
    const text = (t) => String(t).slice(0, 300)
    if (msg.method === 'Runtime.consoleAPICalled' && ['error', 'warning', 'warn'].includes(msg.params.type))
      consoleMessages.push(text(msg.params.args.map((a) => a.value ?? a.description ?? '').join(' ')))
    if (msg.method === 'Runtime.exceptionThrown')
      consoleMessages.push(text(msg.params.exceptionDetails.exception?.description ?? msg.params.exceptionDetails.text))
    if (msg.method === 'Log.entryAdded' && ['error', 'warning'].includes(msg.params.entry.level))
      consoleMessages.push(text(`${msg.params.entry.text} ${msg.params.entry.url ?? ''}`))
  })
  const send = (method, params = {}) =>
    new Promise((resolve) => {
      const n = ++id
      pending.set(n, resolve)
      ws.send(JSON.stringify({ id: n, method, params }))
    })
  const evaluate = async (expression) => {
    const r = await send('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true })
    if (r.result?.exceptionDetails) throw new Error(JSON.stringify(r.result.exceptionDetails).slice(0, 300))
    return r.result?.result?.value
  }
  await send('Runtime.enable')
  await send('Log.enable')
  await send('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: 1, mobile: false })
  await send('Emulation.setFocusEmulationEnabled', { enabled: true }) // keep the tab "visible"
  if (reducedMotion) await send('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-reduced-motion', value: 'reduce' }] })
  const go = async (url) => {
    await send('Page.navigate', { url })
    await send('Page.bringToFront')
  }
  // Close the browser, wait until it has really exited, then delete its temporary profile.
  const close = async () => {
    try {
      ws.close()
    } catch {
      /* already closed */
    }
    const exited = new Promise((resolve) => (proc.exitCode !== null ? resolve() : proc.once('exit', resolve)))
    proc.kill()
    await Promise.race([exited, sleep(5000)])
    browsers.delete(handle)
    rmSync(profile, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 })
  }
  return { send, evaluate, go, close, consoleMessages }
}
function closeAll() {
  for (const handle of browsers) {
    handle.proc.kill()
    rmSync(handle.profile, { recursive: true, force: true, maxRetries: 5 })
  }
}
process.on('exit', closeAll)

// ---------- what the background shows ----------
const STATE = `JSON.stringify((() => {
  const bg = document.querySelector('[data-background]')
  return { mode: bg?.dataset.background, reason: bg?.dataset.fallbackReason, pageShown: Boolean(document.querySelector('header')) }
})())`

// Hide the page content, screenshot the background alone, count clearly lit pixels (stars).
async function visibleStars(b) {
  await b.evaluate(`(() => { const s = document.createElement('style'); s.id = '__bgcheck'; s.textContent = 'main, header { visibility: hidden !important }'; document.head.appendChild(s) })()`)
  const shot = await b.send('Page.captureScreenshot', { format: 'png' })
  await b.evaluate(`document.getElementById('__bgcheck')?.remove()`)
  return b.evaluate(`(async () => {
    const img = new Image(); img.src = 'data:image/png;base64,${shot.result.data}'; await img.decode()
    const c = document.createElement('canvas'); c.width = img.width; c.height = img.height
    const ctx = c.getContext('2d'); ctx.drawImage(img, 0, 0)
    const d = ctx.getImageData(0, 0, c.width, c.height).data
    let lit = 0
    for (let i = 0; i < d.length; i += 4) if (0.2126 * d[i] + 0.7152 * d[i + 1] + 0.0722 * d[i + 2] > 40) lit++
    return lit
  })()`)
}
const MIN_LIT = 150 // a sky with stars has thousands of lit pixels; a blank page has 0

async function waitFor(b, test, ms = 10000) {
  let s
  for (let t = 0; t < ms; t += 250) {
    s = JSON.parse(await b.evaluate(STATE))
    if (test(s)) return s
    await sleep(250)
  }
  return s
}

async function guard(b) {
  if (!waitText) return
  await b.go(`${base}/ai-scientist`)
  for (let t = 0; t < 15000; t += 250) {
    if (await b.evaluate(`document.body?.innerText.includes(${JSON.stringify(waitText)}) ?? false`)) return
    await sleep(250)
  }
  throw new Error(`the page never showed "${waitText}"; stopping`)
}

function consoleCheck(b, label) {
  const messages = b.consoleMessages.filter((m) => !(ignore && ignore.test(m)) && !EXPECTED.some((re) => re.test(m)))
  check(`${label}: no console errors or warnings`, messages.length === 0, messages.length ? JSON.stringify(messages.slice(0, 3)) : '')
}

try {
  // ---------- 1. fresh loads ----------
  for (const page of ['/', '/space-explorer', '/report']) {
    const b = await openBrowser()
    await guard(b)
    await b.go('about:blank')
    await sleep(300)
    const started = Date.now()
    await b.go(base + page)
    const seen = []
    let pageShownAt300 = false
    for (const at of [300, 1000, 3000, 10000]) {
      await sleep(Math.max(0, at - (Date.now() - started)))
      const s = JSON.parse(await b.evaluate(STATE))
      if (at === 300) pageShownAt300 = s.pageShown
      seen.push(`${at / 1000}s: ${await visibleStars(b)} lit px, ${s.mode}${s.reason ? ` (${s.reason})` : ''}`)
      if (at === 10000) {
        const lit = await visibleStars(b)
        check(`${page}: stars at 10 s, on the 3D field`, lit >= MIN_LIT && s.mode === '3d', seen.join(' | '))
      }
    }
    const litSeries = seen.map((x) => Number(x.split(': ')[1].split(' ')[0]))
    check(`${page}: stars stay visible at 1 s, 3 s and 10 s (never blank)`, litSeries.slice(1).every((n) => n >= MIN_LIT))
    // At 0.3 s the stars only have to be there if the page itself has already appeared.
    if (pageShownAt300) check(`${page}: the page was already showing at 0.3 s, and so were the stars`, litSeries[0] >= MIN_LIT, `${litSeries[0]} lit px`)
    else console.log(`       note: at 0.3 s ${page} itself had not appeared yet (still loading), so no stars were expected then`)
    consoleCheck(b, page)
    await b.close()
  }

  // ---------- 2. moving between pages without reloading ----------
  {
    const b = await openBrowser()
    await guard(b)
    await b.go(`${base}/`)
    await waitFor(b, (s) => s.mode === '3d')
    for (const page of ['/space-explorer', '/report', '/', '/report']) {
      await b.evaluate(`document.querySelector('header a[href="${page}"]')?.click()`)
      await sleep(1000)
      const lit1 = await visibleStars(b)
      await sleep(2000)
      const s = JSON.parse(await b.evaluate(STATE))
      const lit3 = await visibleStars(b)
      const where = await b.evaluate('location.pathname')
      check(`navigation to ${page}: stars after 1 s and 3 s, still 3D`, where === page && lit1 >= MIN_LIT && lit3 >= MIN_LIT && s.mode === '3d', `${lit1} / ${lit3} lit px, ${s.mode}`)
    }
    consoleCheck(b, 'navigation')
    await b.close()
  }

  // ---------- 3. hot reload (dev server only) ----------
  if (hmrFile) {
    const original = readFileSync(hmrFile, 'utf8')
    const b = await openBrowser()
    try {
      await guard(b)
      await b.go(`${base}/`)
      await waitFor(b, (s) => s.mode === '3d')
      await sleep(1500)
      appendFileSync(hmrFile, '// harmless comment added by check-background.mjs (removed again)\n')
      await sleep(3000)
      let s = JSON.parse(await b.evaluate(STATE))
      let lit = await visibleStars(b)
      check('hot reload (comment added): stars survive', lit >= MIN_LIT && s.mode === '3d', `${lit} lit px, ${s.mode}`)
      writeFileSync(hmrFile, original)
      await sleep(3000)
      s = JSON.parse(await b.evaluate(STATE))
      lit = await visibleStars(b)
      check('hot reload (comment removed): stars survive', lit >= MIN_LIT && s.mode === '3d', `${lit} lit px, ${s.mode}`)
      consoleCheck(b, 'hot reload')
    } finally {
      writeFileSync(hmrFile, original) // never leave the edit behind
      await b.close()
    }
  }

  // ---------- 4. fallbacks ----------
  for (const [label, options, reason] of [
    ['reduce motion', { reducedMotion: true }, 'reduced-motion'],
    ['WebGL switched off', { flags: ['--disable-webgl', '--disable-3d-apis'] }, 'no-webgl'],
  ]) {
    const b = await openBrowser(options)
    await guard(b)
    await b.go(`${base}/report`)
    const s = await waitFor(b, (x) => x.reason === reason)
    await sleep(1500)
    const lit = await visibleStars(b)
    check(`${label}: 2D stars ("${reason}")`, s.mode === '2d' && s.reason === reason && lit >= MIN_LIT, `${lit} lit px`)
    consoleCheck(b, label)
    await b.close()
  }
} catch (error) {
  check('the check itself ran to the end', false, String(error?.message ?? error))
} finally {
  closeAll()
}

const passed = results.filter(Boolean).length
console.log(`\n${passed}/${results.length} checks passed`)
process.exit(passed === results.length ? 0 : 1)
