/* Countdowns on Habits & Goals, driven through the real page against a docs/ snapshot, ?noremote only (never his data).
   Desktop 1440 and phone 390. Clock fixed at 2026-12-15 Prague so the numbers are exact.
   Asserts the invariants, not the look: card counts, the four screenshot countdowns' percent, days and lit segments
   (measured from the DOM), order, edit recomputes, delete + undo, persistence across a reload, validation, the in-page
   date picker (no native date or select), Escape and outside click, no sideways overflow, no em dash, no page errors.
   Screenshots go to .qa-shots/countdowns-* after the real flow, never after forcing a state.
   Run from a path without spaces:  node scripts/countdowns-check.mjs */
import { chromium } from 'playwright'
import { createServer } from 'http'
import { readFileSync, existsSync, cpSync, mkdtempSync, mkdirSync } from 'fs'
import { tmpdir } from 'os'
import { fileURLToPath } from 'url'
import { dirname, resolve, join, extname } from 'path'
const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..')
const SNAP = mkdtempSync(join(tmpdir(), 'mc-cd-')); cpSync(join(ROOT, 'docs'), SNAP, { recursive: true })
const SHOTS = join(ROOT, '.qa-shots'); mkdirSync(SHOTS, { recursive: true })
const MIME = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.svg': 'image/svg+xml', '.woff2': 'font/woff2', '.png': 'image/png' }
const server = createServer((req, res) => { const p = (req.url ?? '/').split('?')[0].replace(/^\/mission-control/, '') || '/'; const f = join(SNAP, p === '/' ? 'index.html' : p); if (!existsSync(f)) { if (extname(f)) { res.writeHead(404); res.end(); return } res.writeHead(200, { 'content-type': 'text/html' }); res.end(readFileSync(join(SNAP, 'index.html'))); return } res.writeHead(200, { 'content-type': MIME[extname(f)] ?? 'application/octet-stream' }); res.end(readFileSync(f)) })
await new Promise((r) => server.listen(0, r)); const U = `http://localhost:${server.address().port}/mission-control/?noremote`
const b = await chromium.launch({ args: ['--mute-audio'] })
const fails = []; const ok = (c, m) => { console.log(c ? 'ok  ' : 'FAIL', m); if (!c) fails.push(m) }
const NOW = new Date('2026-12-15T09:30:00+01:00')

const FOUR = [ // title, start, target, percent, days words, lit of 20 (read on 2026-12-15)
  ["I'll buy AMG GT", '2026-03-24', '2027-06-28', 58, '195 DAYS', 12],
  ["I'll propose to Verů", '2026-03-20', '2027-09-10', 50, '269 DAYS', 10],
  ['Debt free', '2026-08-15', '2027-02-14', 67, '61 DAYS', 13],
  ['Baby in:', '2026-06-26', '2027-09-01', 40, '260 DAYS', 8],
]
const SORTED = ['Debt free', "I'll buy AMG GT", 'Baby in:', "I'll propose to Verů"] // by target day

/* Pick a day in the open in-page picker: walk the month and year buttons, then press the day. */
async function pickDay(page, fieldId, day) {
  await page.click(`#${fieldId}`)
  const cal = page.locator('.cd-cal'); await cal.waitFor()
  const [y, m] = day.split('-').map(Number)
  const shown = async () => { const t = await cal.locator('.cd-calhead b').allTextContents(); return { m: ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'].indexOf(t[0]) + 1, y: Number(t[1]) } }
  for (let guard = 0; guard < 40; guard++) {
    const s = await shown(); if (s.y === y && s.m === m) break
    await cal.getByLabel(s.y !== y ? (s.y < y ? 'Next year' : 'Previous year') : (s.m < m ? 'Next month' : 'Previous month')).click()
  }
  await cal.locator(`button[data-day="${day}"]`).click()
  await page.locator('.cd-cal').waitFor({ state: 'detached' })
}

async function addOne(page, [title, start, target]) {
  await page.locator('.cd-add').click(); await page.locator('.cd-sheet').waitFor()
  await page.fill('#cd-title', title)
  await pickDay(page, 'cd-start', start); await pickDay(page, 'cd-target', target)
  await page.click('.cd-sheet .hk-bigbtn'); await page.locator('.cd-sheet').waitFor({ state: 'detached' })
}
const cards = (page) => page.$$eval('.cd-card', (els) => els.map((e) => ({
  title: e.querySelector('.cd-title').textContent, pct: e.querySelector('.cd-pct').textContent, days: [...e.querySelectorAll('.cd-days > *')].map((n) => n.textContent).join(' ').toUpperCase(),
  full: e.querySelectorAll('.cd-bar i.f').length, dots: e.querySelectorAll('.cd-bar i').length, anim: getComputedStyle(e).animationName,
  aria: e.querySelector('.cd-bar').getAttribute('aria-valuenow'), w: e.getBoundingClientRect().width, h: e.getBoundingClientRect().height, x: Math.round(e.getBoundingClientRect().left),
})))

for (const [w, h, tag] of [[1440, 1100, 'desk']]) {
  const ctx = await b.newContext({ viewport: { width: w, height: h }, deviceScaleFactor: tag === 'phone' ? 2 : 1, hasTouch: tag === 'phone', isMobile: tag === 'phone', timezoneId: 'Europe/Prague' })
  const page = await ctx.newPage()
  await page.clock.setFixedTime(NOW)
  const errs = []; page.on('pageerror', (e) => { if (!/Transition was skipped/.test(String(e))) errs.push(String(e)) })
  await page.goto(U); await page.waitForTimeout(600)
  await page.evaluate(() => { location.hash = '/habits' }); await page.waitForSelector('.hk', { timeout: 8000 }); await page.waitForTimeout(500)

  /* the switcher is not covered by the page tabs: every view button is the element at its own centre */
  if (tag === 'desk') for (const ww of [1280, 1440, 1920]) {
    await page.setViewportSize({ width: ww, height: 1100 }); await page.waitForTimeout(400)
    const bad = await page.$$eval('.hk-views button, .hk-newbtn', (els) => els.filter((e) => { const r = e.getBoundingClientRect(); const at = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2); return !(at && (at === e || e.contains(at))) }).map((e) => e.getAttribute('aria-label') || e.textContent))
    ok(bad.length === 0, `desk ${ww}: nothing covers the view buttons or New ${bad.join(',')}`)
  }
  if (tag === 'desk') await page.setViewportSize({ width: 1440, height: 1100 })
  /* the fourth view exists and opens */
  const viewBtn = tag === 'desk' ? page.locator('.hk-views button', { hasText: 'Countdowns' }) : page.locator('.hk-pill button[aria-label="Countdowns"]')
  ok(await page.locator(tag === 'desk' ? '.hk-views button' : '.hk-pill button').count() === 4, `${tag}: four views in the switcher`)
  const before = await page.locator('.hk-anim').count(); ok(before === 1, `${tag}: the habit views show before opening Countdowns`)
  await viewBtn.click(); await page.waitForSelector('.cd-room')
  ok(await viewBtn.getAttribute('aria-pressed') === 'true', `${tag}: Countdowns is the pressed view`)
  ok(await page.locator('.hk-anim').count() === 0 && await page.locator('.hk-chips').count() === 0, `${tag}: habit cards and filter chips are gone in this view`)
  ok(await page.locator('.cd-card').count() === 0 && await page.locator('.cd-add').count() === 1, `${tag}: starts with 0 cards and one add tile`)

  /* add the four from the screenshot through the real sheet */
  await page.locator('.cd-add').click(); await page.locator('.cd-sheet').waitFor()
  ok(await page.locator('.cd-sheet select, .cd-sheet input[type="date"]').count() === 0, `${tag}: no native select or date input in the sheet`)
  ok(await page.locator('.cd-sheet .hk-bigbtn').isDisabled(), `${tag}: Save is off with no name`)
  await page.fill('#cd-title', 'x'); await pickDay(page, 'cd-start', '2026-12-20'); await pickDay(page, 'cd-target', '2026-12-18')
  ok(await page.locator('.cd-problem').count() === 1 && await page.locator('.cd-sheet .hk-bigbtn').isDisabled(), `${tag}: a target before the start is refused with a message, Save stays off`)
  await page.click('#cd-start'); ok(await page.locator('.cd-cal').count() === 1, `${tag}: the in-page picker opens`)
  await page.keyboard.press('Escape'); ok(await page.locator('.cd-cal').count() === 0 && await page.locator('.cd-sheet').count() === 1, `${tag}: Escape closes the picker first, not the sheet`)
  await page.click('#cd-start'); await page.click('#cd-title'); ok(await page.locator('.cd-cal').count() === 0, `${tag}: a click outside closes the picker`)
  await page.keyboard.press('Escape'); ok(await page.locator('.cd-sheet').count() === 0, `${tag}: Escape closes the sheet`)
  for (const c of FOUR) await addOne(page, c)
  await page.waitForTimeout(300)
  let list = await cards(page)
  ok(list.length === 4, `${tag}: four cards after adding four (${list.length})`)
  ok(JSON.stringify(list.map((c) => c.title)) === JSON.stringify(SORTED), `${tag}: ordered by target day: ${list.map((c) => c.title).join(' | ')}`)
  const DAYMS = 86400000, dayN = (k) => Math.round(Date.parse(`${k}T12:00:00Z`) / DAYMS)
  const todayK = new Intl.DateTimeFormat('sv-SE', { timeZone: 'Europe/Prague' }).format(new Date(NOW))
  for (const [title, st, tg, pct, days] of FOUR) {
    const c = list.find((x) => x.title === title)
    const total = dayN(tg) - dayN(st), gone = dayN(todayK) - dayN(st), weeks = Math.ceil(total / 7), full = Math.floor(gone / 7)
    ok(!!c && c.pct === `${pct}%` && c.days === days.replace(/ DAYS$/, ' DAYS') && c.aria === String(pct) && c.dots === weeks && c.full === full, `${tag}: ${title}: ${c?.pct}, ${c?.days}, ${c?.full}/${c?.dots} weeks (want ${pct}%, ${days}, ${full}/${weeks})`)
  }
  ok(list.every((c) => /hk-rise/.test(c.anim)), `${tag}: every card arrives with the habit cards' rise animation (${list.map((c) => c.anim).join(', ')})`)
  const cols = new Set(list.map((c) => c.x)).size; ok(cols >= 3, `${tag}: ${cols} columns`)
  const look = await page.$eval('.cd-card', (e) => { const cs = getComputedStyle(e); const h = document.querySelector('.hk-card:not(.cd-card)'); return { bg: cs.backgroundColor, radius: cs.borderRadius, font: cs.fontFamily, habit: h ? { bg: getComputedStyle(h).backgroundColor, radius: getComputedStyle(h).borderRadius } : null } })
  ok(!look.habit || (look.bg === look.habit.bg && look.radius === look.habit.radius), `${tag}: the card has the habit card's fill and radius (${look.bg}, ${look.radius})`)
  ok(!/mono|Menlo|Consolas/i.test(look.font), `${tag}: no monospace face, the two-typeface rule holds (${look.font.slice(0, 40)})`)
  const fontLeak = await page.evaluate(() => getComputedStyle(document.querySelector('.hk-h1')).fontFamily); ok(!/mono/i.test(fontLeak), `${tag}: the heading outside the cards keeps the app font (${fontLeak.slice(0, 40)})`)
  const over = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth); ok(over <= 0, `${tag}: no sideways overflow (${over}px)`)
  const sneaky = await page.$$eval('.cd-room *', (els) => els.filter((e) => e.getBoundingClientRect().right > window.innerWidth + 1).length); ok(sneaky === 0, `${tag}: nothing in the room pokes past the window`)
  await page.screenshot({ path: join(SHOTS, `countdowns-${tag}-cards.png`) })

  /* edit: the numbers move with the dates */
  await page.locator('.cd-card', { hasText: 'AMG' }).click(); await page.locator('.cd-sheet').waitFor()
  ok(await page.inputValue('#cd-title') === "I'll buy AMG GT" && /24 Mar 2026/.test(await page.textContent('#cd-start')) && /28 Jun 2027/.test(await page.textContent('#cd-target')), `${tag}: the edit sheet opens with the saved values`)
  await page.waitForTimeout(700); await page.screenshot({ path: join(SHOTS, `countdowns-${tag}-sheet.png`) })
  await page.fill('#cd-title', 'I buy the AMG GT'); await pickDay(page, 'cd-target', '2027-03-10')
  await page.click('.cd-sheet .hk-bigbtn'); await page.locator('.cd-sheet').waitFor({ state: 'detached' }); await page.waitForTimeout(200)
  list = await cards(page); const amg = list.find((c) => /buy the AMG/.test(c.title))
  ok(list.length === 4 && !!amg && amg.days === '85 DAYS' && amg.pct === '76%', `${tag}: edit renamed it and moved the target (${amg?.days}, ${amg?.pct}; want 85 DAYS, 76%)`)

  /* persistence: a reload keeps all four */
  await page.reload(); await page.waitForSelector('.hk'); await page.waitForTimeout(500)
  await (tag === 'desk' ? page.locator('.hk-views button', { hasText: 'Countdowns' }) : page.locator('.hk-pill button[aria-label="Countdowns"]')).click(); await page.waitForSelector('.cd-room')
  ok((await cards(page)).length === 4, `${tag}: all four survive a reload`)

  /* delete, then undo, then delete for good */
  await page.locator('.cd-card', { hasText: 'Baby' }).click(); await page.locator('.cd-sheet').waitFor()
  await page.click('.cd-delete'); await page.locator('.cd-sheet').waitFor({ state: 'detached' }); await page.waitForTimeout(250)
  ok((await cards(page)).length === 3 && !(await cards(page)).some((c) => /Baby/.test(c.title)), `${tag}: delete leaves three cards`)
  ok(await page.locator('.undo-bar').count() === 1, `${tag}: the undo bar shows`)
  await page.click('.undo-do'); await page.waitForTimeout(250)
  ok((await cards(page)).length === 4, `${tag}: undo brings it back`)
  await page.locator('.cd-card', { hasText: 'Baby' }).click(); await page.click('.cd-delete'); await page.waitForTimeout(300)
  await page.reload(); await page.waitForSelector('.hk'); await page.waitForTimeout(500)
  await (tag === 'desk' ? page.locator('.hk-views button', { hasText: 'Countdowns' }) : page.locator('.hk-pill button[aria-label="Countdowns"]')).click(); await page.waitForSelector('.cd-room')
  ok((await cards(page)).length === 3, `${tag}: a deleted countdown stays deleted after a reload`)

  /* the New button of the page adds a countdown here, not a habit; other views still add a habit */
  await (tag === 'desk' ? page.locator('.hk-newbtn') : page.locator('.hk-round.is-plus')).click(); await page.waitForTimeout(300)
  ok(await page.locator('.cd-sheet').count() === 1 && await page.locator('.hk-new').count() === 0, `${tag}: the page's New opens the countdown sheet in this view`)
  await page.keyboard.press('Escape')
  await (tag === 'desk' ? page.locator('.hk-views button', { hasText: 'Cards' }) : page.locator('.hk-pill button[aria-label="Cards"]')).click(); await page.waitForTimeout(300)
  ok(await page.locator('.hk-anim').count() === 1 && await page.locator('.cd-room').count() === 0, `${tag}: back on Cards the habit page is whole again`)
  await (tag === 'desk' ? page.locator('.hk-newbtn') : page.locator('.hk-round.is-plus')).click(); await page.waitForTimeout(300)
  ok(await page.locator('.hk-new').count() === 1 && await page.locator('.cd-sheet').count() === 0, `${tag}: in the other views New still adds a habit`)
  await page.keyboard.press('Escape'); await page.mouse.click(10, 10)

  const text = await page.textContent('body'); ok(!text.includes('—'), `${tag}: no em dash on the page`)
  ok(errs.length === 0, `${tag}: no page errors ${errs.slice(0, 2).join(' | ')}`)
  await ctx.close()
}

/* ============ the phone: the Nothing shell's Habits tab, Countdowns segment (shadow DOM, locators pierce it) ============ */
{
  const tag = 'phone'
  const ctx = await b.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, hasTouch: true, isMobile: true, timezoneId: 'Europe/Prague' })
  const page = await ctx.newPage(); await page.clock.setFixedTime(NOW)
  const errs = []; page.on('pageerror', (e) => { if (!/Transition was skipped/.test(String(e))) errs.push(String(e)) })
  const wait = (ms) => page.waitForTimeout(ms)
  const tap = async (sel) => { await page.locator(sel).first().click(); await wait(450) }
  const open = async () => { await tap('#dock [data-x="habits"]'); await wait(400); await tap('section.view.on .seg button[data-x="countdowns"]'); await wait(300) }
  const pcards = () => page.$$eval('.cdc', (els) => els.map((e) => { const r = e.getBoundingClientRect(); return { title: e.querySelector('.cdc-title').textContent, pct: e.querySelector('.cdc-pct').textContent, days: e.querySelector('.cdc-days').textContent, lit: e.querySelectorAll('.cdc-bar i.on').length, segs: e.querySelectorAll('.cdc-bar i').length, aria: e.querySelector('.cdc-bar').getAttribute('aria-valuenow'), w: r.width, h: r.height, x: Math.round(r.left), right: r.right } }))
  await page.goto(U); await wait(1200)
  await open()
  ok(await page.locator('section.view.on .seg button').count() === 4, `${tag}: four segments on the Habits tab`)
  const clipped = await page.$$eval('section.view.on .seg button', (els) => els.filter((e) => e.scrollWidth > e.clientWidth + 1).map((e) => e.textContent)); ok(clipped.length === 0, `${tag}: no segment label is clipped ${clipped.join(',')}`)
  ok(await page.locator('.cdc').count() === 0 && await page.locator('.cdc-add').count() === 1, `${tag}: starts with 0 cards and one add tile`)
  for (const [title, start, target] of FOUR) {
    await tap('section.view.on [data-a="addHabitMenu"]'); await page.locator('.sheet.on #cdn').waitFor()
    if (title === FOUR[0][0]) {
      await page.locator('.sheet.on [data-a="cdSave"]').click(); await wait(300)
      ok(await page.locator('.sheet.on').count() === 1 && await page.locator('.cdc').count() === 0, `${tag}: saving with no name keeps the sheet and adds nothing`)
      await page.fill('.sheet.on #cdn', 'x'); await page.fill('.sheet.on #cds', '2026-12-20'); await page.fill('.sheet.on #cdt', '2026-12-18'); await page.locator('.sheet.on [data-a="cdSave"]').click(); await wait(300)
      ok(await page.locator('.cdc').count() === 0, `${tag}: a target before the start is refused`)
    }
    await page.fill('.sheet.on #cdn', title); await page.fill('.sheet.on #cds', start); await page.fill('.sheet.on #cdt', target)
    await page.locator('.sheet.on [data-a="cdSave"]').click(); await wait(500)
  }
  let list = await pcards()
  ok(list.length === 4, `${tag}: four cards after adding four (${list.length})`)
  ok(JSON.stringify(list.map((c) => c.title)) === JSON.stringify(SORTED), `${tag}: ordered by target day: ${list.map((c) => c.title).join(' | ')}`)
  for (const [title, , , pct, days, lit] of FOUR) { const c = list.find((x) => x.title === title); ok(!!c && c.pct === `${pct}%` && c.days === days && c.lit === lit && c.segs === 20 && c.aria === String(pct), `${tag}: ${title}: ${c?.pct}, ${c?.days}, ${c?.lit}/20 lit (want ${pct}%, ${days}, ${lit})`) }
  ok(list.every((c) => Math.abs(c.w - c.h) <= 1) && new Set(list.map((c) => c.x)).size === 2 && list.every((c) => c.right <= 390), `${tag}: square cards, two columns, inside the screen (${list.map((c) => `${Math.round(c.w)}x${Math.round(c.h)}@${c.x}`).join(', ')})`)
  const look = await page.$eval('.cdc', (e) => { const cs = getComputedStyle(e); return { bg: cs.backgroundColor, color: cs.color, font: cs.fontFamily } }); ok(look.bg === 'rgb(10, 13, 10)' && look.color === 'rgb(91, 242, 106)' && /mono|Menlo|Consolas/i.test(look.font), `${tag}: dark card, terminal green, monospace (${look.bg}, ${look.color})`)
  const wide = await page.evaluate(() => { const R = document.querySelector('.nshell').shadowRoot; const v = R.querySelector('section.view.on .vsc') || R.querySelector('section.view.on'); return v.scrollWidth - v.clientWidth }); ok(wide <= 0, `${tag}: no sideways overflow (${wide}px)`)
  await page.screenshot({ path: join(SHOTS, 'countdowns-phone-cards.png') })
  /* the real saved state, not the screen */
  const KEY = 'mission-control-demo-v12'
  const saved = await page.evaluate((K) => JSON.parse(localStorage.getItem(K) ?? '{}').countdowns ?? [], KEY)
  ok(saved.length === 4 && FOUR.every(([t, s0, t0]) => saved.some((c) => c.title === t && c.start === s0 && c.target === t0)), `${tag}: the real saved state holds the four with their exact days`)
  /* edit */
  await tap('.cdc >> text=AMG'); await page.locator('.sheet.on #cdn').waitFor()
  ok(await page.inputValue('.sheet.on #cdn') === "I'll buy AMG GT" && await page.inputValue('.sheet.on #cds') === '2026-03-24' && await page.inputValue('.sheet.on #cdt') === '2027-06-28', `${tag}: the edit sheet opens with the saved values`)
  await page.screenshot({ path: join(SHOTS, 'countdowns-phone-sheet.png') })
  await page.fill('.sheet.on #cdn', 'I buy the AMG GT'); await page.fill('.sheet.on #cdt', '2027-03-10'); await page.locator('.sheet.on [data-a="cdSave"]').click(); await wait(500)
  list = await pcards(); const amg = list.find((c) => /buy the AMG/.test(c.title)); ok(list.length === 4 && !!amg && amg.days === '85 DAYS' && amg.pct === '76%', `${tag}: edit renamed it and moved the target (${amg?.days}, ${amg?.pct})`)
  /* reload keeps them, delete + undo, delete for good */
  await page.reload(); await wait(1200); await open(); ok((await pcards()).length === 4, `${tag}: all four survive a reload`)
  await tap('.cdc >> text=Baby'); await page.locator('.sheet.on [data-a="cdDel"]').click(); await wait(500)
  ok((await pcards()).length === 3, `${tag}: delete leaves three cards`)
  await page.locator('#toast [data-a="undo"]').click(); await wait(500); ok((await pcards()).length === 4, `${tag}: undo brings it back`)
  await tap('.cdc >> text=Baby'); await page.locator('.sheet.on [data-a="cdDel"]').click(); await wait(500)
  await page.reload(); await wait(1200); await open(); ok((await pcards()).length === 3, `${tag}: a deleted countdown stays deleted after a reload`)
  /* the other segments are whole, and + follows the section */
  await tap('section.view.on .seg button[data-x="goals"]'); await tap('section.view.on [data-a="addHabitMenu"]'); ok(await page.locator('.sheet.on #gnm').count() === 1, `${tag}: + on Goals still opens a goal sheet`)
  await page.keyboard.press('Escape'); await page.locator('.sheet.on [data-a="sheetX"]').first().click().catch(() => {}); await wait(400)
  await tap('section.view.on .seg button[data-x="countdowns"]'); await tap('section.view.on [data-a="addHabitMenu"]'); ok(await page.locator('.sheet.on #cdn').count() === 1, `${tag}: + on Countdowns opens the countdown sheet`)
  const text = await page.evaluate(() => document.querySelector('.nshell').shadowRoot.textContent); ok(!text.includes('—'), `${tag}: no em dash`)
  ok(errs.length === 0, `${tag}: no page errors ${errs.slice(0, 2).join(' | ')}`)
  await ctx.close()
}
await b.close(); server.close(); process.exit(fails.length ? 1 : 0)
