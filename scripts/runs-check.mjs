/* The compact "This week" goals and the skill-run chips on Plan. ?noremote only,
   invented data, a snapshot of docs/. Asserts: the three run habits show above
   the goals, the one ticked today is marked done and the others are not, the
   chips are not buttons (nothing to tick by hand), a goal card is one row
   (icon, name, tools) plus a thin dot line, and no sideways scroll or errors. */
import { chromium } from 'playwright'
import { createServer } from 'http'
import { readFileSync, existsSync, cpSync, mkdtempSync, mkdirSync } from 'fs'
import { tmpdir } from 'os'
import { fileURLToPath } from 'url'
import { dirname, resolve, join, extname } from 'path'

const HERE = dirname(fileURLToPath(import.meta.url))
const SNAP = mkdtempSync(join(tmpdir(), 'mc-runs-'))
cpSync(resolve(HERE, '..', 'docs'), SNAP, { recursive: true })
const SHOTS = process.env.SHOTS
if (SHOTS) mkdirSync(SHOTS, { recursive: true })
const MIME = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.png': 'image/png', '.svg': 'image/svg+xml', '.woff2': 'font/woff2' }
const server = createServer((req, res) => {
  const path = (req.url ?? '/').split('?')[0].replace(/^\/mission-control/, '') || '/'
  const file = join(SNAP, path === '/' ? 'index.html' : path)
  if (!existsSync(file)) {
    if (extname(file)) { res.writeHead(404); res.end(); return }
    res.writeHead(200, { 'content-type': 'text/html' }); res.end(readFileSync(join(SNAP, 'index.html'))); return
  }
  res.writeHead(200, { 'content-type': MIME[extname(file)] ?? 'application/octet-stream' }); res.end(readFileSync(file))
})
await new Promise((r) => server.listen(0, r))
const PORT = server.address().port
const KEY = 'mission-control-demo-v12'
const fails = []
const check = (ok, msg) => { if (!ok) fails.push(msg); console.log(ok ? 'ok  ' : 'FAIL', msg) }

const browser = await chromium.launch({ args: ['--mute-audio'] })
async function run(label, viewport) {
  const ctx = await browser.newContext({ viewport })
  const page = await ctx.newPage()
  const errors = []
  page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()) })
  page.on('pageerror', (e) => errors.push(String(e)))
  await page.goto(`http://localhost:${PORT}/mission-control/?noremote#/plan`)
  await page.waitForTimeout(900)
  await page.evaluate((K) => {
    const s = JSON.parse(localStorage.getItem(K) || '{}')
    const d = new Date(), today = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
    const mk = (id, name) => ({ id, space: 'personal', name, frequency: 'daily', paused: false, days: [false, false, false, false, false, false, false], history: [], startedOn: today })
    s.habits = [...(s.habits ?? []), mk('h-run-offplate', 'Run /offplate-sync'), mk('h-run-revolut', 'Run /revolut-sync'), mk('h-run-doom', 'Run /doomscrolling-news')]
    s.habitLog = [...(s.habitLog ?? []), { habitId: 'h-run-revolut', day: today }]
    s.dailySkipped = today
    localStorage.setItem(K, JSON.stringify(s))
  }, KEY)
  await page.reload(); await page.waitForTimeout(1000)
  for (const [name, n] of [['Go to the gym 5 times', 5], ['Take creatine', 2]]) {
    await page.locator('.weekgoals .wg-act', { hasText: 'Goal' }).first().click()
    await page.getByLabel('Goal for this week').fill(name)
    await page.getByLabel('How many').fill(String(n))
    await page.locator('.wg-add .btn-primary').click(); await page.waitForTimeout(300)
  }
  const chips = await page.locator('.wg-run').allInnerTexts()
  check(chips.join('|') === '/offplate-sync|/revolut-sync|/doomscrolling-news', `${label}: three run chips in order (${chips.join('|')})`)
  const done = await page.locator('.wg-run.is-done').allInnerTexts()
  check(done.length === 1 && done[0] === '/revolut-sync', `${label}: only the ticked one is done (${done.join('|')})`)
  check(await page.locator('.wg-run button, button.wg-run').count() === 0, `${label}: chips are not buttons`)
  const order = await page.evaluate(() => { const r = document.querySelector('.wg-runs'), c = document.querySelector('.wg-card'); return !!r && !!c && !!(r.compareDocumentPosition(c) & Node.DOCUMENT_POSITION_FOLLOWING) })
  check(order, `${label}: chips sit above the goal cards`)
  const h = await page.locator('.wg-card').first().evaluate((e) => Math.round(e.getBoundingClientRect().height))
  check(h <= 76, `${label}: a goal card is compact (${h}px, was about 106)`)
  const r1 = await page.locator('.wg-card').first().evaluate((e) => { const t = e.querySelector('.wg-title').getBoundingClientRect(), k = e.querySelector('.wg-tools').getBoundingClientRect(); return Math.abs((t.top + t.bottom) / 2 - (k.top + k.bottom) / 2) < 22 })
  check(r1, `${label}: tools sit on the title row`)
  check(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1), `${label}: no sideways scroll`)
  check(errors.length === 0, `${label}: no console errors ${errors.slice(0, 2).join(' / ')}`)
  if (SHOTS) await page.locator('.weekgoals').screenshot({ path: `${SHOTS}/runs-${label}.png` })
  await ctx.close()
}
await run('desktop', { width: 1440, height: 900 })
await run('narrow', { width: 760, height: 900 })
await browser.close(); server.close()
if (fails.length) { console.log(`\n${fails.length} FAILED`); process.exit(1) }
console.log('\nall ok')
