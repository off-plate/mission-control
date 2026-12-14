/* Drives the real Doomscrolling news page against a snapshot of docs/, ?noremote only, with seeded FAKE digests.
   Asserts the invariants (empty state, counts, category filter, earlier-digest picker, safe links, no sideways
   scroll, no console errors) and writes screenshots when SHOTS is set. Never touches a live profile. */
import { chromium } from 'playwright'
import { createServer } from 'http'
import { readFileSync, existsSync, cpSync, mkdtempSync, mkdirSync } from 'fs'
import { tmpdir } from 'os'
import { fileURLToPath } from 'url'
import { dirname, resolve, join, extname } from 'path'

const HERE = dirname(fileURLToPath(import.meta.url))
const SNAP = mkdtempSync(join(tmpdir(), 'mc-doom-'))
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
let STEP = 'start'
const fails = []
const check = (ok, msg) => { STEP = msg; if (!ok) fails.push(msg); console.log(ok ? 'ok  ' : 'FAIL', msg) }

const NEW = `Doomscrolling news, 2026-12-14 09:12
Scanned: 30 | Kept: 5 | Skipped: 25

## AI and tools
- **Fake tool turns prompts into repos** | @fake.builder | A made-up walkthrough of a made-up tool, long enough to wrap onto a second and third line so the card height is tested honestly. | https://www.instagram.com/reels/FAKE1/ | http://localhost:${PORT}/mission-control/icon-512.png
- **Second fake tool** | @fake.second | Short summary. | https://www.instagram.com/reels/FAKE2/
- **Unsafe link item** | @fake.bad | This one has a javascript link and must not render as a link. | javascript:alert(1)

## Self-improvement
- **Fake discipline idea** | @fake.mind | One idea with a method: write the next step before you stop. | https://www.instagram.com/reels/FAKE3/
- **Fake item with a very long title that has to wrap and never be cut off by the card edge or overflow sideways** | @fake.long | Summary | https://www.instagram.com/reels/FAKE4/
`
const OLD = `Doomscrolling news, 2026-12-13 20:40
Scanned: 20 | Kept: 1 | Skipped: 19

## Business
- **Fake older framework** | @fake.old | Older digest item. | https://www.instagram.com/reels/FAKE5/
`
const browser = await chromium.launch({ args: ['--mute-audio'] })
async function run(label, viewport) {
  const ctx = await browser.newContext({ viewport })
  const page = await ctx.newPage()
  const errors = []
  page.on('console', (m) => { if (m.type() === 'error' && !/Transition was skipped|ERR_NAME_NOT_RESOLVED|ERR_INTERNET_DISCONNECTED/.test(m.text())) errors.push(`[${STEP}] ${m.text()}`) })
  page.on('pageerror', (e) => { if (!/Transition was skipped/.test(String(e))) errors.push(`[${STEP}] ${String(e)}`) })
  const phone = viewport.width < 640
  /* A phone has no address for a classic page: it goes Apps, then the tile, like he does. */
  const goDoom = async () => {
    if (phone) { await page.getByText('Apps', { exact: true }).last().click(); await page.waitForTimeout(250); await page.locator('.dapp', { hasText: 'Doomscrolling news' }).click() }
    await page.waitForTimeout(700)
  }
  await page.goto(`http://localhost:${PORT}/mission-control/?noremote#/${phone ? 'plan' : 'doom'}`)
  await page.waitForTimeout(900)
  await goDoom()
  check(await page.getByText('No digest yet').count() === 1, `${label}: empty state shows before any digest`)
  if (SHOTS) await page.screenshot({ path: join(SHOTS, `${label}-empty.png`) })
  const now = Date.now()
  await page.evaluate(([K, a, b, t]) => {
    const s = JSON.parse(localStorage.getItem(K) || '{}')
    s.noteFolders = [...(s.noteFolders || []), { id: 'nf-doom', space: 'personal', name: 'Doomscrolling news', parentId: 'none' }]
    const base = { space: 'personal', folderId: 'nf-doom', color: '', when: '2026-12-14' }
    s.notes = [...(s.notes || []), { ...base, id: 'dn1', title: 'Doomscrolling news', body: a, updatedAt: t }, { ...base, folderId: 'nf-space-personal', id: 'ctl1', title: 'Control note xyz', body: 'Control note xyz', updatedAt: t }, { ...base, id: 'dn2', title: 'Doomscrolling news', body: b, updatedAt: t - 864e5 }]
    localStorage.setItem(K, JSON.stringify(s))
  }, [KEY, NEW, OLD, now])
  await page.reload(); await page.waitForTimeout(900)
  await goDoom()
  check(await page.locator('.dn-card').count() === 5, `${label}: five items from the newest digest`)
  check(await page.locator('.dn-card').filter({ hasText: 'older framework' }).count() === 0, `${label}: older digest not mixed in`)
  check(await page.locator('.dn-card.is-lead .dn-thumb').count() <= 1 && await page.locator('a.dn-ib[href^="https://"]').count() === 4 && await page.getByText('Your algorithm').count() === 1 && await page.getByText('worth knowing').count() === 0 && await page.getByText('skipped').count() === 0, `${label}: four https links`)
  check(await page.locator('a.dn-ib[href^="javascript"]').count() === 0, `${label}: unsafe link never becomes a link`)
  check(await page.locator('a.dn-ib:not([rel~="noopener"])').count() === 0, `${label}: every link has rel noopener`)
  check(await page.locator('.dn-row').count() === 2, `${label}: a block per category`)
  await page.locator('.dn-row', { hasText: 'Self-improvement' }).click()
  await page.waitForTimeout(700)
  check(await page.locator('.dn-card:visible').count() === 2 && await page.locator('.dn-card.is-lead:visible').count() === 1, `${label}: category filter shows its two items`)
  await page.locator('.dn-row', { hasText: 'Self-improvement' }).click()
  await page.waitForTimeout(700)
  check(await page.locator('.dn-card:visible').count() === 5, `${label}: All restores five`)
  check(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1), `${label}: no sideways scroll`)
  check(await page.getByText('javascript:').count() === 0, `${label}: unsafe link text is not shown either`)
  await page.waitForTimeout(700)
  if (SHOTS) await page.screenshot({ path: join(SHOTS, `${label}-digest.png`), fullPage: false })
  // earlier digest through the custom picker (never the OS select)
  check(await page.locator('select:visible').count() === 0, `${label}: no visible OS select`)
  const picker = page.locator('[aria-label="Digest"]').first()
  if (await picker.count()) {
    await picker.click(); await page.waitForTimeout(150)
    const opts = page.locator('[role="option"]')
    check(await opts.count() === 2, `${label}: picker lists both digests`)
    await opts.nth(1).click(); await page.waitForTimeout(150)
    check(await page.locator('.dn-card:visible').count() === 1 && await page.getByText('older framework').count() === 1, `${label}: picking the older digest shows it alone`)
  } else check(false, `${label}: picker present with two digests`)
  if (!phone) {
    await page.evaluate(() => { location.hash = '#/notes' }); await page.waitForTimeout(900)
    check(await page.getByText('Control note xyz').count() > 0 && await page.getByText('Fake discipline idea').count() === 0 && await page.getByText('Fake tool turns').count() === 0, `${label}: digest notes are not in the Notes page`)
    await page.evaluate(() => { location.hash = '#/doom' }); await page.waitForTimeout(600)
  }
  check(errors.length === 0, `${label}: no console errors${errors.length ? ' ' + errors.slice(0, 2).join(' | ') : ''}`)
  await ctx.close()
}
await run('desktop', { width: 1440, height: 900 })
await run('phone', { width: 390, height: 844 })
await browser.close(); server.close()
console.log(fails.length ? `\n${fails.length} FAILED` : '\nall ok')
process.exit(fails.length ? 1 : 0)
