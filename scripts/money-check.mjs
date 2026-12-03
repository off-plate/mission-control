/* Quick check of the Money page against a docs/ snapshot, ?noremote&revolutdemo only (invented data, never his).
   Renders, no page errors, no sideways overflow at 1440 and 390, the bar moves money when a bill is paid,
   #/bills lands on Money, and the Spending tab has no transaction list. Screenshots go to .qa-shots/money-* (tall viewports, not fullPage: a full-page capture resizes the window and the app reroutes). */
import { chromium } from 'playwright'
import { createServer } from 'http'
import { readFileSync, existsSync, cpSync, mkdtempSync, mkdirSync } from 'fs'
import { tmpdir } from 'os'
import { fileURLToPath } from 'url'
import { dirname, resolve, join, extname } from 'path'
const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..')
const SNAP = mkdtempSync(join(tmpdir(), 'mc-money-')); cpSync(join(ROOT, 'docs'), SNAP, { recursive: true })
const SHOTS = join(ROOT, '.qa-shots'); mkdirSync(SHOTS, { recursive: true })
const MIME = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.svg': 'image/svg+xml', '.woff2': 'font/woff2', '.png': 'image/png' }
const server = createServer((req, res) => { const p = (req.url ?? '/').split('?')[0].replace(/^\/mission-control/, '') || '/'; const f = join(SNAP, p === '/' ? 'index.html' : p); if (!existsSync(f)) { if (extname(f)) { res.writeHead(404); res.end(); return } res.writeHead(200, { 'content-type': 'text/html' }); res.end(readFileSync(join(SNAP, 'index.html'))); return } res.writeHead(200, { 'content-type': MIME[extname(f)] ?? 'application/octet-stream' }); res.end(readFileSync(f)) })
await new Promise((r) => server.listen(0, r)); const U = `http://localhost:${server.address().port}/mission-control/?noremote&revolutdemo`
const b = await chromium.launch({ args: ['--mute-audio'] })
const fails = []; const ok = (c, m) => { console.log(c ? 'ok  ' : 'FAIL', m); if (!c) fails.push(m) }
const fig = (page, part) => page.$eval(`.mn-lg:nth-child(${part}) b`, (e) => Number(e.textContent.replace(/[^\d-]/g, '')))

for (const [w, h, tag] of [[1440, 1500, 'desk'], [390, 2200, 'phone']]) {
  const ctx = await b.newContext({ viewport: { width: w, height: h }, deviceScaleFactor: tag === 'phone' ? 2 : 1 }); const page = await ctx.newPage()
  const errs = []; page.on('pageerror', (e) => { if (!/Transition was skipped/.test(String(e))) errs.push(String(e)) })
  await page.goto(U); await page.waitForTimeout(700); await page.evaluate(() => { location.hash = '/revolut' }); await page.waitForSelector('.mn-split', { timeout: 8000 }).catch(() => {}); await page.waitForTimeout(900)
  ok(await page.locator('.mn-split .mn-seg').count() === 6, `${tag}: split bar has six parts`)
  ok(await page.locator('.mn-detail').count() === 1, `${tag}: one detail panel`)
  const over = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth); ok(over <= 0, `${tag}: no sideways overflow (${over}px)`)
  const wide = await page.$$eval('.mn *', (els) => els.filter((e) => e.getBoundingClientRect().right > window.innerWidth + 1 && getComputedStyle(e).position !== 'fixed').map((e) => e.className).slice(0, 4)); ok(wide.length === 0, `${tag}: nothing pokes past the window ${wide.join(' | ')}`)
  await page.screenshot({ path: join(SHOTS, `money-${tag}-cycle.png`) })
  if (tag === 'desk') {
    const due0 = await fig(page, 5), bills0 = await fig(page, 2)
    const first = page.locator('.mn-next .mn-chk.is-pay').first()
    const name = await page.locator('.mn-next .mn-nm b').first().textContent()
    const amt = Number((await page.locator('.mn-next .mn-nm span').first().textContent()).replace(/[^\d]/g, ''))
    await first.click(); await page.waitForTimeout(500)
    const due1 = await fig(page, 5), bills1 = await fig(page, 2), debt1 = await fig(page, 3)
    ok(due0 - due1 === amt, `paying ${name} takes ${amt} off Still due (${due0} to ${due1})`)
    ok(bills1 - bills0 === amt || debt1 > 0, `and it lands in Bills paid or Debt paid (${bills0} to ${bills1})`)
    ok(await page.locator('.mn-toast').count() === 1, 'toast with undo shows')
    for (const p of [1, 2, 3, 4, 6]) { await page.click(`.mn-lg:nth-child(${p})`); await page.waitForTimeout(250); ok(await page.locator('.mn-detail .mn-h h2').count() === 1, `legend part ${p} opens its detail`) }
    await page.click('.mn-lg:nth-child(4)'); await page.waitForTimeout(250); await page.screenshot({ path: join(SHOTS, 'money-desk-spent.png') })
    await page.click('.mn-lg:nth-child(6)'); await page.waitForTimeout(250); await page.screenshot({ path: join(SHOTS, 'money-desk-left.png') })
    const heads = await page.$$eval('main h1, main h2, main h3', (els) => els.map((e) => e.textContent.trim()))
    ok(heads.every((t) => !/\d/.test(t) || t === 'Next 7 days'), `headings carry no numbers: ${heads.join(', ')}`)
  }
  await page.click('.mn-bar .seg button >> text=Spending'); await page.waitForTimeout(700)
  ok(await page.locator('table, .fh-table').count() === 0, `${tag}: Spending has no transaction table`)
  const titles = await page.$$eval('.mn-spend .mn-h h2', (els) => els.map((e) => e.textContent.trim())); ok(titles.join() === 'Where it went,Most often,Habits,Ways to save', `${tag}: spending sections ${titles}`)
  const lines = await page.$$eval('.mn-lines li, .mn-cuts p', (els) => els.map((e) => e.textContent)); ok(lines.length > 0 && lines.every((t) => /\d/.test(t)), `${tag}: every habit and saving line carries a number (${lines.length})`)
  const over2 = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth); ok(over2 <= 0, `${tag}: spending, no sideways overflow (${over2}px)`)
  await page.screenshot({ path: join(SHOTS, `money-${tag}-spending.png`) })
  const text = await page.textContent('main'); ok(!text.includes('—'), `${tag}: no em dash`)
  await page.evaluate(() => { location.hash = '/plan' }); await page.waitForTimeout(400); await page.evaluate(() => { location.hash = '/bills' }); await page.waitForTimeout(900); ok(await page.locator('.mn-split').count() === 1, `${tag}: #/bills lands on Money`)
  ok(errs.length === 0, `${tag}: no page errors ${errs.slice(0, 2).join(' | ')}`)
  await ctx.close()
}
await b.close(); server.close(); process.exit(fails.length ? 1 : 0)
