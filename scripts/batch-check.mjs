/* Quick check of the 2026-12-03 batch against a docs/ snapshot, ?noremote only. */
import { chromium } from 'playwright'
import { createServer } from 'http'
import { readFileSync, existsSync, cpSync, mkdtempSync } from 'fs'
import { tmpdir } from 'os'
import { fileURLToPath } from 'url'
import { dirname, resolve, join, extname } from 'path'
const SNAP = mkdtempSync(join(tmpdir(), 'mc-bc-')); cpSync(resolve(dirname(fileURLToPath(import.meta.url)), '..', 'docs'), SNAP, { recursive: true })
const MIME = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.svg': 'image/svg+xml', '.woff2': 'font/woff2', '.png': 'image/png' }
const server = createServer((req, res) => { const p = (req.url ?? '/').split('?')[0].replace(/^\/mission-control/, '') || '/'; const f = join(SNAP, p === '/' ? 'index.html' : p); if (!existsSync(f)) { if (extname(f)) { res.writeHead(404); res.end(); return } res.writeHead(200, { 'content-type': 'text/html' }); res.end(readFileSync(join(SNAP, 'index.html'))); return } res.writeHead(200, { 'content-type': MIME[extname(f)] ?? 'application/octet-stream' }); res.end(readFileSync(f)) })
await new Promise((r) => server.listen(0, r)); const U = `http://localhost:${server.address().port}/mission-control/?noremote`
const b = await chromium.launch({ args: ['--mute-audio'] }); const ctx = await b.newContext({ viewport: { width: 1440, height: 900 } }); const page = await ctx.newPage()
const errs = []; page.on('pageerror', (e) => errs.push(String(e)))
const fails = []; const ok = (c, m) => { console.log(c ? 'ok  ' : 'FAIL', m); if (!c) fails.push(m) }
await page.goto(`${U}#/plan`); await page.waitForTimeout(1200)
const tabs = await page.$$eval('.nav .nav-tab', (els) => els.map((e) => e.textContent.trim()))
ok(JSON.stringify(tabs) === JSON.stringify(['Plan', 'Habits & Goals', 'People', 'Jar', 'Money', 'MyMind']), `menu: ${tabs.join(', ')}`)
ok(await page.locator('.pf-icobtn[aria-label^="Projects"]').count() === 0, 'no folder button on Plan')
await page.hover('.nav-tab >> text=Plan'); await page.waitForTimeout(500); ok(await page.locator('.projnav-menu').count() === 0, 'no folder list under Plan')
await page.goto(`${U}#/watchless`); await page.waitForTimeout(700); ok(page.url().endsWith('#/watchless') === false || await page.locator('.wl').count() === 0, 'watchless gone')
await page.goto(`${U}#/timeline`); await page.waitForTimeout(1500)
const secs = await page.$$eval('.jar-sec', (els) => els.map((e) => e.id)); ok(secs.join() === 'jar-momentum,jar-body,jar-gym,jar-longevity', `jar sections: ${secs}`)
const pills = await page.$$eval('.jar-bar .cj-btn, .jar-bar .tl-giveup', (els) => els.map((e) => e.textContent.trim())); ok(pills.join() === 'Momentum,Body,Gym,Longevity,Why,I want to give up', `jar bar: ${pills}`)
await page.click('.jar-bar >> text=Longevity'); await page.waitForTimeout(1200)
const top = await page.$eval('#jar-longevity', (e) => e.getBoundingClientRect().top); ok(top < 300, `Longevity button scrolls to it (top ${Math.round(top)})`)
ok(await page.locator('.jar-bar .cj-btn.is-here', { hasText: 'Longevity' }).count() === 1, 'Longevity lights up')
await page.goto(`${U}#/gym`); await page.waitForTimeout(1800); const gt = await page.$eval('#jar-gym', (e) => e.getBoundingClientRect().top); ok(gt < 320, `#/gym lands on Gym (top ${Math.round(gt)})`)
await page.goto(`${U}#/revolut`); await page.waitForTimeout(800); ok((await page.textContent('main')).includes('Money'), 'Money title')
await ctx.addInitScript(() => localStorage.setItem('mc:mode', 'business'))
await page.goto(`${U}#/business`); await page.waitForTimeout(900)
const btn = page.locator('main .btn-primary').first()
if (await btn.count()) { await btn.hover(); await page.waitForTimeout(400); const c = await btn.evaluate((e) => [getComputedStyle(e).color, getComputedStyle(e, '::before').backgroundColor]); ok(c[0] !== c[1], `business hover readable: text ${c[0]} on ${c[1]}`) } else console.log('skip business hover (no button in empty state)')
ok(errs.length === 0, `no page errors ${errs.slice(0, 2).join(' | ')}`)
await b.close(); server.close(); process.exit(fails.length ? 1 : 0)
