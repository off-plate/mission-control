/* Every Life page with and without the side pane, 1440 and 1280 wide, ?noremote only.
   Reports sideways overflow and clipped content; writes screenshots when SHOTS is set. */
import { chromium } from 'playwright'
import { createServer } from 'http'
import { readFileSync, existsSync, cpSync, mkdtempSync, mkdirSync } from 'fs'
import { tmpdir } from 'os'
import { fileURLToPath } from 'url'
import { dirname, resolve, join, extname } from 'path'
const HERE = dirname(fileURLToPath(import.meta.url))
const SNAP = mkdtempSync(join(tmpdir(), 'mc-pane-'))
cpSync(resolve(HERE, '..', 'docs'), SNAP, { recursive: true })
const SHOTS = process.env.SHOTS; if (SHOTS) mkdirSync(SHOTS, { recursive: true })
const MIME = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.png': 'image/png', '.svg': 'image/svg+xml', '.woff2': 'font/woff2' }
const server = createServer((req, res) => {
  const path = (req.url ?? '/').split('?')[0].replace(/^\/mission-control/, '') || '/'
  const file = join(SNAP, path === '/' ? 'index.html' : path)
  if (!existsSync(file)) { if (extname(file)) { res.writeHead(404); res.end(); return } res.writeHead(200, { 'content-type': 'text/html' }); res.end(readFileSync(join(SNAP, 'index.html'))); return }
  res.writeHead(200, { 'content-type': MIME[extname(file)] ?? 'application/octet-stream' }); res.end(readFileSync(file))
})
await new Promise((r) => server.listen(0, r)); const PORT = server.address().port
const PAGES = (process.env.PAGES ?? 'plan,habits,people,timeline,revolut,mymind,bills,calendar,health,gym,longevity,board,settings,notes,reminders,ideas,focus,skills,invoices').split(',')
const WIDTHS = (process.env.WIDTHS ?? '1440,1280').split(',').map(Number)
const PANES = (process.env.PANES ?? 'none,ideas').split(',')
const browser = await chromium.launch({ args: ['--mute-audio'] })
for (const w of WIDTHS) for (const pane of PANES) {
  const ctx = await browser.newContext({ viewport: { width: w, height: 900 } })
  await ctx.addInitScript(([p]) => { try { window.speechSynthesis.speak = () => {} } catch {} ; if (p !== 'none') localStorage.setItem('mc:pane', p); else localStorage.removeItem('mc:pane') }, [pane])
  const page = await ctx.newPage()
  const errs = []; page.on('pageerror', (e) => errs.push(String(e)))
  for (const id of PAGES) {
    await page.goto(`http://localhost:${PORT}/mission-control/?noremote#/${id}`); await page.waitForTimeout(1100)
    const r = await page.evaluate(() => {
      const work = document.querySelector('.work') ?? document.body
      const wr = work.getBoundingClientRect()
      const docOver = document.documentElement.scrollWidth - innerWidth
      let clipped = 0; const ex = []
      for (const el of work.querySelectorAll('*')) {
        const b = el.getBoundingClientRect(); if (!b.width || !b.height) continue
        if (b.right > wr.right + 2 && getComputedStyle(el).position !== 'fixed') { clipped++; if (ex.length < 3) ex.push(`${el.tagName.toLowerCase()}.${[...el.classList].join('.')} r=${Math.round(b.right)}`) }
      }
      return { docOver, workW: Math.round(wr.width), clipped, ex }
    })
    const bad = r.docOver > 1 || r.clipped > 0
    console.log(`${bad ? 'BAD ' : 'ok  '} w=${w} pane=${pane} ${id.padEnd(10)} work=${r.workW} over=${r.docOver} clipped=${r.clipped} ${r.ex.join(' | ')}`)
    if (SHOTS) await page.screenshot({ path: join(SHOTS, `${w}-${pane}-${id}.png`) })
  }
  if (errs.length) console.log('page errors:', errs.slice(0, 3))
  await ctx.close()
}
await browser.close(); server.close()
