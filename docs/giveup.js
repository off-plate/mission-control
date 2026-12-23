/* "I want to give up": the full screen that shows where you actually are. Reel on the left, counted status on the right.
   Ported from V1 (giveupstatus.ts, giveuppanel.tsx, the reel player): every figure is counted from the rows, none is chosen
   to be encouraging. The only writes are the reel library (set_reels, set_two_lives). It lives on document.body, outside the page morph, so the clip is never restarted by a redraw. */
import { core } from './core.js?v=240042x'
export const HORIZON = '2027-02-14'
const TAU = Math.PI * 2
const clamp01 = (n) => Math.max(0, Math.min(1, n))
const kc = (n) => Math.round(n).toLocaleString('cs-CZ')
const ymd = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
const age = (day) => { if (!day) return 0; const n = new Date(); const t = new Date(`${ymd(n)}T12:00:00`), th = new Date(`${day}T12:00:00`); return Math.max(0, Math.round((t - th) / 86400000)) }
const ago = (n) => (n === 0 ? 'today' : n === 1 ? 'yesterday' : `${n} days ago`)
const esc = (s) => String(s == null ? '' : s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]))
const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December']
export function countdown(to = HORIZON) {
  const end = new Date(`${to}T00:00:00`), ms = end.getTime() - Date.now()
  const days = Math.max(0, Math.floor(ms / 86400000))
  return { days, weeks: Math.floor(days / 7), hours: Math.max(0, Math.floor(ms / 3600000)), label: `${end.getDate()} ${MONTHS[end.getMonth()]} ${end.getFullYear()}` }
}

/* ---------- reels ---------- */
const YT = /(?:youtube\.com\/(?:watch\?v=|embed\/|shorts\/|live\/)|youtu\.be\/)([\w-]{6,})/i
const VIMEO = /vimeo\.com\/(?:video\/)?(\d+)/i
const FILE = /\.(mp4|webm|mov|m4v)(\?|#|$)/i
const INSTAGRAM = /instagram\.com\/(?:reel|reels|p)\/([\w-]+)/i
const kindOf = (u) => (YT.test(u) ? 'youtube' : VIMEO.test(u) ? 'vimeo' : INSTAGRAM.test(u) ? 'instagram' : FILE.test(u) ? 'file' : 'other')
const idOf = (u) => { const y = u.match(YT); if (y) return 'yt:' + y[1]; const v = u.match(VIMEO); if (v) return 'vimeo:' + v[1]; const i = u.match(INSTAGRAM); if (i) return 'ig:' + i[1]; return u.trim().replace(/[?#].*$/, '').toLowerCase() }
export function reelPool(list) {
  const seen = new Set(), out = []
  for (const raw of list) { const u = String(raw || '').trim(); if (!u) continue; const k = idOf(u); if (seen.has(k)) continue; seen.add(k); out.push(u) }
  return out
}
function shuffled(n) { const a = Array.from({ length: n }, (_, i) => i); for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [a[i], a[j]] = [a[j], a[i]] } return a }
/* One loader shared with the focus music player (focus.js): the prior onYouTubeIframeAPIReady is chained, never replaced. */
const ytApi = () => {
  if (window.YT && window.YT.Player) return Promise.resolve(window.YT)
  if (globalThis.__ytP) return globalThis.__ytP
  return (globalThis.__ytP = new Promise((res) => {
    const prior = window.onYouTubeIframeAPIReady
    window.onYouTubeIframeAPIReady = () => { try { prior && prior() } catch {} res(window.YT) }
    if (!document.querySelector('script[src="https://www.youtube.com/iframe_api"]')) { const s = document.createElement('script'); s.src = 'https://www.youtube.com/iframe_api'; document.head.appendChild(s) }
  }))
}
/* Every URL in a pasted block (V1 reels.ts parseReels), de-duplicated by clip identity. */
export const parseReels = (text) => reelPool((String(text).match(/https?:\/\/[^\s,"'<>)\]]+/gi) || []).map((u) => u.replace(/[.,;]+$/, '')))

/* ---------- horizons (V1 giveup.ts giveUpHorizons) ---------- */
export function horizons(habitName) {
  const h = habitName ? String(habitName) : ''
  return [
    { id: 'today', label: 'Tonight',
      up: h ? `You don't give in on ${h} tonight. That's the whole win. It doesn't have to be more than that to count.` : 'You close this and go do the thing anyway. That\'s the whole win tonight, and it\'s enough.',
      down: h ? `Giving in on ${h} tonight doesn't make it easier. It just gives you a new "day one," and you already know how many of those you've had.` : 'Nothing changes tonight, except one more day gets added to the pile of days you told yourself you\'d start. That pile has a name, if you let it have one.' },
    { id: 'week', label: 'This week',
      up: 'This week you send the email you\'ve been dreading. The bank gets a call instead of your silence.',
      down: 'This week the number in Compass doesn\'t move. The bank still hasn\'t heard from you, and whatever is waiting gets to surprise you later, on its terms, not yours.' },
    { id: 'month', label: 'This month',
      up: 'A month from now the thing that\'s been circling your head all year has an actual payment plan attached to it. Not solved. Structured. That\'s the whole difference between panic and progress.',
      down: 'A month from now it\'s still just a number you\'re scared of instead of a number you\'re managing, except now there\'s another month of interest sitting on top of it that didn\'t have to be there.' },
    { id: '3mo', label: '3 months',
      up: 'Three months of not quitting stacks into something real: Off-Plate has sent real emails and gotten real replies, maybe a real client. You look like someone who shows up. She\'s watched you actually do this instead of talk about it.',
      down: 'Three months from now you\'re having the same finance conversation with her you\'re avoiding right now, except it isn\'t the first time anymore, and "I know, I know" doesn\'t land the same the second time.' },
    { id: 'year', label: 'A year from now',
      up: 'A year of this and the debt isn\'t a weight anymore, it\'s a story you tell about the year you turned it around. Off-Plate has a real name in Prague. You\'re not performing "having your life together" for her. You have it.',
      down: 'A year from now Off-Plate is a folder of drafts nobody sent. The debt is still there, bigger, because debt doesn\'t wait for you to feel ready. You\'re not "about to turn it around" anymore. You\'ve been about to for a year.' },
    { id: 'years', label: 'Years from now',
      up: 'Years from now this is the year you point to: the year the business got real, the year you asked her to marry you from a floor that could actually hold the weight. Not luck. Just a long run of ordinary Tuesdays, like this one, where you didn\'t quit.',
      down: 'Years from now this isn\'t a bad week you remember, it\'s a pattern you recognize in yourself and can\'t explain to her, or one day to your own kids, why you always start and never finish. That\'s the real cost. Not the money. The version of you that gave up so many times he stopped being surprised by it.' },
  ]
}

/* ---------- reels from a folder on his own machine (V1 localreels.ts): File System Access, nothing uploaded ---------- */
const LDB = 'mc-local-reels', LST = 'handles', LKEY = 'reel-folder', VIDEO = /\.(mp4|webm|mov|m4v)$/i
const canPick = () => typeof window.showDirectoryPicker === 'function'
const idb = () => new Promise((ok, no) => { const r = indexedDB.open(LDB, 1); r.onupgradeneeded = () => r.result.createObjectStore(LST); r.onsuccess = () => ok(r.result); r.onerror = () => no(r.error) })
async function hPut(h) { const db = await idb(); await new Promise((ok, no) => { const tx = db.transaction(LST, 'readwrite'); if (h) tx.objectStore(LST).put(h, LKEY); else tx.objectStore(LST).delete(LKEY); tx.oncomplete = ok; tx.onerror = () => no(tx.error) }); db.close() }
async function hGet() { try { const db = await idb(); const h = await new Promise((ok, no) => { const r = db.transaction(LST, 'readonly').objectStore(LST).get(LKEY); r.onsuccess = () => ok(r.result || null); r.onerror = () => no(r.error) }); db.close(); return h } catch { return null } }
async function allowed(h, ask) { try { if ((await h.queryPermission({ mode: 'read' })) === 'granted') return true; return ask ? (await h.requestPermission({ mode: 'read' })) === 'granted' : false } catch { return false } }
let localReels = [], folder = { status: 'none' }
async function readDir(h) { for (const r of localReels) URL.revokeObjectURL(r.url); const out = []; for await (const [name, e] of h.entries()) { if (e.kind !== 'file' || !VIDEO.test(name)) continue; try { out.push({ url: URL.createObjectURL(await e.getFile()), name }) } catch {} } out.sort((a, b) => a.name.localeCompare(b.name)); localReels = out; return { status: 'ready', name: h.name, n: out.length } }
async function restoreFolder() { if (!canPick()) return { status: 'unsupported' }; const h = await hGet(); if (!h) return { status: 'none' }; if (!(await allowed(h, false))) return { status: 'needs', name: h.name }; return readDir(h) }
async function pickFolder() { if (!canPick()) return { status: 'unsupported' }; try { const h = await window.showDirectoryPicker({ id: 'mc-reels', mode: 'read' }); if (!(await allowed(h, true))) return { status: 'needs', name: h.name }; await hPut(h); return readDir(h) } catch { return restoreFolder() } }
async function grantFolder() { const h = await hGet(); if (!h) return { status: 'none' }; if (!(await allowed(h, true))) return { status: 'needs', name: h.name }; return readDir(h) }
async function forgetFolder() { for (const r of localReels) URL.revokeObjectURL(r.url); localReels = []; await hPut(null); return { status: 'none' } }

/* ---------- status cards (giveupstatus.ts, verbatim rules) ---------- */
function cardsOf(d) {
  const habits = d.habits || [], log = d.habitLog || [], tasks = d.tasks || [], goals = d.goals || [], routines = d.routines || [], rlog = d.routineLog || [], slips = d.slips || [], money = d.money
  const sessionDays = (d.sessions || []).map((s) => (s.start_date_local || s.start_date || '').slice(0, 10)).filter(Boolean)
  const mins = new Map(); for (const s of d.sessions || []) { const day = (s.start_date_local || s.start_date || '').slice(0, 10); if (day && s.moving_time) mins.set(day, (mins.get(day) || 0) + s.moving_time / 60) }
  const open = tasks.filter((t) => !t.done), stale = open.filter((t) => t.createdAt && age(t.createdAt) >= 7).sort((a, b) => age(b.createdAt) - age(a.createdAt))
  const build = habits.filter((h) => !h.archivedAt && !h.paused && h.kind !== 'break' && h.frequency === 'daily')
  const recent = new Map(); for (const t of log) if (age(t.day) < 14) recent.set(t.habitId, (recent.get(t.habitId) || 0) + 1)
  const cold = build.map((h) => ({ h, kept: recent.get(h.id) || 0 })).filter((x) => x.kept < 7).sort((a, b) => a.kept - b.kept)
  const rings = build.map((h) => ({ name: h.name, kept: Math.min(14, recent.get(h.id) || 0), of: 14 })).sort((a, b) => b.kept - a.kept)
  const kept = rings.length ? rings.reduce((a, r) => a + r.kept / r.of, 0) / rings.length : 0
  const quitting = habits.filter((h) => !h.archivedAt && h.kind === 'break'), qrec = new Map(); for (const s of slips) if (age(s.day) < 30) qrec.set(s.habitId, (qrec.get(s.habitId) || 0) + 1)
  const qrank = quitting.map((h) => ({ h, n: qrec.get(h.id) || 0 })).sort((a, b) => b.n - a.n), qtotal = qrank.reduce((n, x) => n + x.n, 0)
  const slips30 = slips.filter((s) => age(s.day) < 30).length
  const gOpen = goals.filter((g) => !g.closed), gStuck = gOpen.filter((g) => g.target > 0 && g.current / g.target < 0.5), gOver = gOpen.filter((g) => g.deadline && g.deadline < ymd(new Date()))
  const arcs = gOpen.map((g) => ({ name: g.name, pct: g.target > 0 ? clamp01(g.current / g.target) : 0 })).sort((a, b) => b.pct - a.pct)
  const goalPct = arcs.length ? arcs.reduce((a, g) => a + g.pct, 0) / arcs.length : 0
  const live = routines.filter((r) => !r.archivedAt), lastRun = new Map(); for (const r of rlog) { const p = lastRun.get(r.routineId); if (!p || r.day > p) lastRun.set(r.routineId, r.day) }
  const broken = live.map((r) => ({ r, last: lastRun.get(r.id) })).filter((x) => !x.last || age(x.last) >= 14).sort((a, b) => (a.last ? age(a.last) : 9999) - (b.last ? age(b.last) : 9999)).reverse()
  const track = live.map((r) => { const ran = new Set(rlog.filter((x) => x.routineId === r.id && age(x.day) < 7).map((x) => x.day)).size; const last = rlog.filter((x) => x.routineId === r.id).map((x) => x.day).sort().pop(); return { name: r.title, ran, of: 7, dormant: !last || age(last) >= 14 } }).sort((a, b) => b.ran - a.ran)
  const ran = track.length ? track.filter((r) => !r.dormant).length / track.length : 0
  const newest = [...sessionDays].sort().pop(), since = newest ? age(newest) : 0, last30 = new Set(sessionDays.filter((x) => age(x) < 30)).size
  const trained = last30
  const debt = !money ? { label: 'Debt', figure: 'none', unit: '', line: 'Compass is not connected on this device.', tone: 'flat', pct: 0 }
    : { label: 'Debt', figure: kc(money.owed), unit: 'Kč still owed', line: money.owed > 0 ? `${money.pct}% of the original paid off, ${kc(money.monthly)} Kč a month across ${money.openDebts} ${money.openDebts === 1 ? 'debt' : 'debts'}.` : 'Nothing owed.', tone: money.owed > 0 ? 'bad' : 'good', pct: money ? money.pct / 100 : 0 }
  const training = !sessionDays.length ? { label: 'Training', figure: 'None', unit: 'on record', line: '', tone: 'bad', pct: 0 }
    : { label: 'Training', figure: String(last30), unit: 'days in the last 30', line: `Last session ${ago(since)}.`, tone: since >= 14 ? 'bad' : last30 >= 8 ? 'good' : 'flat', pct: Math.min(1, trained / 20) }
  const postponed = { label: 'Postponed', figure: `${stale.length}/${open.length}`, unit: 'sitting a week or more', line: stale[0] ? `The oldest has been waiting ${age(stale[0].createdAt)} days.` : 'Nothing has been sitting a week.', tone: stale.length >= 5 ? 'bad' : stale.length ? 'flat' : 'good', rows: stale.slice(0, 20).map((t) => ({ at: `${age(t.createdAt)}d`, what: t.title })), pct: clamp01(open.length ? 1 - stale.length / open.length : 1) }
  const habitsC = !build.length ? { label: 'Habits', figure: 'none', unit: '', line: 'No daily habits set.', tone: 'flat', pct: kept } : { label: 'Habits', figure: `${cold.length}/${build.length}`, unit: 'slipping', line: cold.length ? 'Kept less than half of the last 14 days.' : 'Every one of them held for the last two weeks.', tone: cold.length >= Math.ceil(build.length / 2) ? 'bad' : cold.length ? 'flat' : 'good', pct: kept }
  const quitC = !quitting.length ? { label: 'Quitting', figure: 'none', unit: '', line: 'Nothing being quit.', tone: 'flat', rows: [], pct: Math.max(0, 1 - slips30 / 20) } : { label: 'Quitting', figure: String(qtotal), unit: `${qtotal === 1 ? 'slip' : 'slips'} in 30 days`, line: qtotal ? `Across ${qrank.filter((x) => x.n).length} of ${quitting.length}.` : `Clean for 30 days across all ${quitting.length}.`, tone: qtotal >= 10 ? 'bad' : qtotal ? 'flat' : 'good', rows: qrank.filter((x) => x.n).slice(0, 20).map((x) => ({ at: `${x.n}x`, what: x.h.name })), pct: Math.max(0, 1 - slips30 / 20) }
  const routinesC = !live.length ? { label: 'Routines', figure: 'none', unit: '', line: 'No routines set.', tone: 'flat', pct: ran } : { label: 'Routines', figure: `${broken.length}/${live.length}`, unit: 'broken', line: broken.length ? 'Not run in the last two weeks.' : 'All of them ran in the last two weeks.', tone: broken.length >= Math.ceil(live.length / 2) ? 'bad' : broken.length ? 'flat' : 'good', pct: ran }
  const goalsC = { label: 'Goals', figure: `${gStuck.length}/${gOpen.length}`, unit: 'under halfway', line: gOver.length ? `${gOver.length} past ${gOver.length === 1 ? 'its date' : 'their dates'}.` : gOpen.length ? 'None past their date yet.' : 'No open goals.', tone: gOver.length ? 'bad' : gStuck.length ? 'flat' : 'good', rows: gStuck.slice(0, 20).map((g) => ({ at: `${Math.round(g.current / Math.max(1, g.target) * 100)}%`, what: g.name })), pct: goalPct }
  // grid of training days, slips by day, ages
  const on = new Set(sessionDays), grid = []; for (let i = 69; i >= 0; i--) { const dt = new Date(); dt.setDate(dt.getDate() - i); const day = ymd(dt); grid.push({ day, minutes: mins.get(day) || 0, on: on.has(day) }) }
  const by = new Map(); for (const s of slips) by.set(s.day, (by.get(s.day) || 0) + 1)
  const slipSeries = []; for (let i = 29; i >= 0; i--) { const dt = new Date(); dt.setDate(dt.getDate() - i); const day = ymd(dt); slipSeries.push({ day, n: by.get(day) || 0 }) }
  const ages = stale.map((t) => ({ age: age(t.createdAt), what: t.title }))
  return { list: [debt, training, postponed, habitsC, quitC, routinesC, goalsC], debt, training, postponed, habitsC, quitC, routinesC, goalsC, rings, kept, arcs, goalPct, track, grid, slipSeries, ages }
}

/* ---------- drawn shapes ---------- */
const panel = (label, tone, slot, inner) => `<section class="gu-panel ${slot}"><span class="gu-head"><i class="gu-dot is-${tone || 'flat'}"></i>${label}</span>${inner}</section>`
const read = (c, withLine = true) => `<div class="gu-read"><b class="gu-fig is-${c.tone}">${esc(c.figure)}</b>${c.unit ? `<span class="gu-unit">${esc(c.unit)}</span>` : ''}${withLine && c.line ? `<p class="gu-sub">${esc(c.line)}</p>` : ''}</div>`
const rowsH = (rows) => (rows && rows.length ? `<div class="gu-scroll"><ul class="gu-rows">${rows.map((r) => `<li><span class="gu-at">${esc(r.at)}</span><span class="gu-what">${esc(r.what)}</span></li>`).join('')}</ul></div>` : '')
function heat(days) {
  const peak = Math.max(30, ...days.map((d) => d.minutes)), idx = (day) => (new Date(`${day}T12:00:00`).getDay() + 6) % 7
  const weeks = []; let col = Array(7).fill(null)
  days.forEach((d, i) => { col[idx(d.day)] = d; if (idx(d.day) === 6 || i === days.length - 1) { weeks.push(col); col = Array(7).fill(null) } })
  return `<div class="gu-heat" style="grid-template-columns:repeat(${weeks.length},1fr)">${weeks.map((w) => `<div>${w.map((d) => { const l = !d || !d.on ? 0 : d.minutes > 0 ? Math.min(4, 1 + Math.floor(d.minutes / peak * 3)) : 1; return `<i class="l${l}" title="${d ? d.day + ': ' + Math.round(d.minutes) + 'm' : ''}"></i>` }).join('')}</div>`).join('')}</div>`
}
function ageRange(ages) {
  if (!ages.length) return ''
  const W = 260, H = 90, floor = H - 8, peak = Math.max(7, ...ages.map((a) => a.age)), pts = ages.slice(0, 9), step = W / (pts.length + 1)
  const ridge = (scale) => { let d = `M 0 ${floor}`; pts.forEach((a, i) => { const x = step * (i + 1), h = a.age / peak * (floor - 14) * scale; d += ` L ${(x - step * .5).toFixed(1)} ${(floor - h * .35).toFixed(1)} L ${x.toFixed(1)} ${(floor - h).toFixed(1)}` }); return d + ` L ${W} ${floor} Z` }
  const top = pts.reduce((b, a, i) => (a.age > pts[b].age ? i : b), 0)
  return `<div class="gu-range"><svg viewBox="0 0 ${W} ${H}" preserveAspectRatio="none"><path d="${ridge(.7)}" fill="rgba(255,255,255,.06)"/><path d="${ridge(1)}" fill="rgba(255,122,89,.22)" stroke="rgba(255,122,89,.75)" stroke-width="1.4" vector-effect="non-scaling-stroke"/></svg><span style="left:${step * (top + 1) / W * 100}%;top:${(floor - pts[top].age / peak * (floor - 14)) / H * 100}%">${pts[top].age}d</span></div>`
}
function orbit(rings, overall) {
  const S = 130, c = 65
  return `<div class="gu-orbit"><svg viewBox="0 0 ${S} ${S}">${rings.slice(0, 5).map((r, i) => { const rad = 22 + i * 10; return `<circle cx="${c}" cy="${c}" r="${rad}" class="gu-track"/>` + Array.from({ length: r.of }, (_, d) => { const a = d / r.of * TAU - Math.PI / 2; return `<circle cx="${(c + rad * Math.cos(a)).toFixed(1)}" cy="${(c + rad * Math.sin(a)).toFixed(1)}" r="${d < r.kept ? 1.8 : 1.05}" class="${d < r.kept ? 'gu-on' : 'gu-off'}"/>` }).join('') }).join('')}</svg><div class="gu-mid"><b>${Math.round(overall * 100)}%</b><span>consistency</span></div></div>`
}
function slipChart(series) {
  const W = 300, H = 70, peak = Math.max(1, ...series.map((s) => s.n)), x = (i) => i / Math.max(1, series.length - 1) * W, y = (n) => H - 8 - n / peak * (H - 20)
  const d = series.map((s, i) => `${i ? 'L' : 'M'} ${x(i).toFixed(1)} ${y(s.n).toFixed(1)}`).join(' ')
  return `<div class="gu-slips"><svg viewBox="0 0 ${W} ${H}" preserveAspectRatio="none"><path d="${d}" vector-effect="non-scaling-stroke"/></svg>${series.map((s, i) => (s.n > 0 ? `<i style="left:${x(i) / W * 100}%;top:${y(s.n) / H * 100}%"></i>` : '')).join('')}<div class="gu-ends"><span>${series[0].day.slice(5).replace('-', '/')}</span><span>${series[series.length - 1].day.slice(5).replace('-', '/')}</span></div></div>`
}
function arcsH(arcs, overall) {
  const S = 176, c = 88
  return `<div class="gu-arcs"><svg viewBox="0 0 ${S} ${S}">${arcs.slice(0, 5).map((a, i) => { const rad = 28 + i * 13, len = TAU * rad, sw = .78; return `<g transform="rotate(140 ${c} ${c})"><circle cx="${c}" cy="${c}" r="${rad}" class="gu-atrack" stroke-dasharray="${len * sw} ${len}"/><circle cx="${c}" cy="${c}" r="${rad}" class="gu-aon" stroke-dasharray="${len * sw * a.pct} ${len}"/></g>` }).join('')}</svg><div class="gu-mid"><b>${Math.round(overall * 100)}%</b><span>overall</span></div></div>`
}
function stops(items) { return items.length ? `<div class="gu-scroll"><ul class="gu-rows gu-stops">${items.map((r) => `<li class="${r.dormant ? 'dorm' : ''}"><span class="gu-what">${esc(r.name)}</span><span class="gu-at">${r.ran}/${r.of}</span><span class="gu-st">${r.dormant ? 'dormant' : 'on track'}</span></li>`).join('')}</ul></div>` : '' }
function wheel(cards) {
  const S = 300, c = 150, R = 84, INNER = 30, overall = cards.reduce((a, x) => a + x.pct, 0) / Math.max(1, cards.length)
  const pol = (cx, cy, r, a) => ({ x: cx + r * Math.cos(a), y: cy + r * Math.sin(a) })
  const sp = cards.map((card, i) => { const a = i / cards.length * TAU - Math.PI / 2; return { card, rim: pol(c, c, R, a), at: pol(c, c, INNER + card.pct * (R - INNER), a), a } })
  return `<div class="gu-wheel"><svg viewBox="0 0 ${S} ${S}">${[1, .75, .5, .25].map((f) => `<circle cx="${c}" cy="${c}" r="${R * f}" class="gu-ring"/>`).join('')}${sp.map((s) => `<line x1="${c}" y1="${c}" x2="${s.rim.x}" y2="${s.rim.y}" class="gu-spoke"/>`).join('')}<path d="M ${sp.map((s) => `${s.at.x} ${s.at.y}`).join(' L ')} Z" class="gu-poly"/>${sp.map((s) => `<circle cx="${s.at.x}" cy="${s.at.y}" r="5" class="gu-node is-${s.card.tone}"/>`).join('')}</svg><div class="gu-wmid"><span>overall</span><b>${Math.round(overall * 100)}%</b><span>on track</span></div><ul class="gu-legend">${sp.map((s) => { const p = pol(50, 50, R / S * 100 + 9, s.a); return `<li class="is-${s.card.tone}" style="left:${p.x}%;top:${p.y}%"><span>${s.card.label}</span><b>${Math.round(s.card.pct * 100)}%</b></li>` }).join('')}</ul></div>`
}

/* ---------- the screen ---------- */
let X = null, el = null, pool = [], order = [], pos = 0, player = null, token = 0, data = null, habit = ''
/* loop and shuffle as in V1 giveupmode.tsx: shuffle on by default, repeat off. hz = the horizon picked on the right (never restarts the clip). */
const st = { paused: false, loop: false, shuffle: true, hz: 0, hzOn: true, lib: false, libText: '' }
const $ = (s) => el && el.querySelector(s)
const B = () => { try { const b = core.blob(); return b && typeof b === 'object' ? b : null } catch { return null } }
const savedReels = () => { const b = B(); return b && Array.isArray(b.reels) ? b.reels : (data && data.reels) || [] }
const savedLives = () => { const b = B(); return (b && b.twoLives) || (data && data.twoLives) || {} }
/* His folder first, then his library plus any old one-link-per-stop entries (V1 useReelPool). */
const buildPool = () => [...localReels.map((r) => r.url), ...reelPool([...savedReels(), ...Object.values(savedLives()).filter(Boolean)])]
const nameOf = (u) => { const l = localReels.find((r) => r.url === u); return l ? l.name : u }

function barH() {
  const n = pool.length, I = X.I
  const tg = (k, on, ic, l) => `<button class="gu-pill ic-only${on ? ' on' : ''}" data-gu="${k}" aria-pressed="${on}" aria-label="${l}: ${on ? 'on' : 'off'}" title="${l}">${I(ic, 16)}</button>`
  return `<button class="gu-pill" data-gu="lib" title="Open the reel library">${n ? `${n} reel${n === 1 ? '' : 's'}` : 'No reels yet'}</button>${n ? `${n > 1 ? `<button class="gu-pill ic-only" data-gu="prev" aria-label="Previous video">${I('fxprev', 15)}</button>` : ''}<button class="gu-pill" data-gu="pause">${st.paused ? 'Play' : 'Pause'}</button>${n > 1 ? `<button class="gu-pill ic-only" data-gu="next" aria-label="Next video">${I('fxnext', 15)}</button>` : ''}${tg('loop', st.loop, 'fxrep', 'Repeat this video')}${n > 1 ? tg('shuffle', st.shuffle, 'fxshuf', 'Shuffle') : ''}` : ''}<button class="gu-pill${st.hzOn ? ' on' : ''}" data-gu="hz" aria-pressed="${st.hzOn}">Horizon</button><a class="gu-pill gu-now" target="_blank" rel="noreferrer"></a>`
}
function hzH() {
  const H = horizons(habit), h = H[st.hz] || H[0]
  return `<div class="gu-hps" role="tablist" aria-label="Horizon">${H.map((r, i) => `<button role="tab" data-gu="h" data-i="${i}" aria-pressed="${i === st.hz}">${r.label}</button>`).join('')}</div><div class="gu-ht up"><span>If you keep going</span><p>${esc(h.up)}</p></div><div class="gu-ht dn"><span>If you stop now</span><p>${esc(h.down)}</p></div>`
}
function html(d) {
  const k = cardsOf(d), ck = countdown()
  const fig = (b, l) => `<div class="gu-cf"><b class="num">${b}</b><span>${l}</span></div>`
  return `<button class="gu-x" data-gu="close" aria-label="Close">${X.I('x', 18)}</button>
<div class="gu-stage"><div class="gu-reel"><div class="gu-media"></div><div class="gu-empty"></div>
<div class="gu-bar">${barH()}</div><div class="gu-hz${st.hzOn ? '' : ' off'}">${hzH()}</div></div>
<div class="gu-status"><div class="gu-top"><div class="gu-count"><span>Until ${ck.label}</span><div class="gu-cfs">${fig(ck.days.toLocaleString('en-GB'), 'days')}${fig(ck.weeks, 'weeks')}${fig(ck.hours.toLocaleString('en-GB'), 'hours')}</div></div><p class="gu-line">Before you do. This is where you actually are.</p></div>
<div class="gu-grid">
<div class="gu-stack">${panel('Debt', k.debt.tone, '', read(k.debt))}${panel('Training', k.training.tone, '', read(k.training, false) + heat(k.grid))}</div>
${panel('Postponed', k.postponed.tone, 'p-post', read(k.postponed) + ageRange(k.ages) + rowsH(k.postponed.rows))}
${panel('Habits', k.habitsC.tone, 'p-hab', read(k.habitsC, false) + orbit(k.rings, k.kept))}
${panel('State of life', '', 'p-state', wheel(k.list))}
${panel('Quitting', k.quitC.tone, 'p-quit', read(k.quitC) + rowsH(k.quitC.rows) + slipChart(k.slipSeries))}
${panel('Goals', k.goalsC.tone, 'p-goal', read(k.goalsC) + rowsH(k.goalsC.rows) + arcsH(k.arcs, k.goalPct))}
${panel('Routines', k.routinesC.tone, 'p-rout', read(k.routinesC) + stops(k.track))}
</div><button class="gu-back" data-gu="close">Ok. Let&rsquo;s go.</button></div></div><div class="gu-libhost"></div>`
}
const paintBar = () => { const b = $('.gu-bar'); if (b) { b.innerHTML = barH(); nowLink() } }
function nowLink() { const url = pool[order[pos]]; const now = $('.gu-now'); if (now) { now.textContent = url ? nameOf(url) : ''; now.href = url && !url.startsWith('blob:') ? url : '#'; now.style.display = url ? '' : 'none' } }

function clearMedia() { token++; if (player && player.destroy) { try { player.destroy() } catch {} } player = null; const m = $('.gu-media'); if (m) m.innerHTML = ''; const e = $('.gu-empty'); if (e) { e.innerHTML = ''; e.className = 'gu-empty' } }
function say(title, body, bad) { const e = $('.gu-empty'); if (!e) return; e.className = 'gu-empty on' + (bad ? ' bad' : ''); e.innerHTML = `<p class="gu-l">${esc(title)}</p><p>${body}</p>` }
function fail(url, why) { if (!el) return; say('That link would not load', `${esc(nameOf(url))}<br>${esc(why || 'It is still in the library. Skip to the next one.')}`, true) }
function ratio(r) { const s = $('.gu-stage'); if (s) s.style.setProperty('--rr', r || 9 / 16) }
const seq = (n) => Array.from({ length: n }, (_, i) => i)
/* A shuffled pass through the whole pool (every clip once before any twice), or the library order with shuffle off. */
function next() {
  if (order.length <= 1) return
  if (pos + 1 < order.length) pos++
  else if (st.shuffle) { const f = shuffled(order.length); if (f[0] === order[pos]) [f[0], f[1]] = [f[1], f[0]]; order = f; pos = 0 }
  else pos = 0
  play()
}
function prev() { if (order.length <= 1) return; pos = (pos - 1 + order.length) % order.length; play() }
function ended() { if (st.loop && player && player.again) player.again(); else if (st.loop) play(); else next() }
function reorder(keep) {
  const n = pool.length
  if (!n) { order = []; pos = 0; return }
  const at = keep != null ? pool.indexOf(keep) : -1
  if (st.shuffle) { order = shuffled(n); if (at >= 0) { const j = order.indexOf(at); [order[0], order[j]] = [order[j], order[0]] } pos = 0 }
  else { order = seq(n); pos = at >= 0 ? at : 0 }
}
function hearOnce(fn) { const h = () => { fn() }; addEventListener('pointerdown', h, { capture: true, once: true }); addEventListener('keydown', h, { capture: true, once: true }) }

async function play() {
  if (!el) return
  clearMedia(); st.paused = false; const pb = $('[data-gu=pause]'); if (pb) pb.textContent = 'Pause'; ratio(null)
  const url = pool[order[pos]]; const my = token
  nowLink()
  if (!url) { say('The reel is empty', 'Add links in the reel library (the button top left) and one plays here every time, full height, with sound.'); return }
  let kind = url.startsWith('blob:') ? 'file' : kindOf(url), src = url; const host = $('.gu-media')
  if (kind === 'instagram') {
    const files = (B() && B().reelFiles) || (data && data.reelFiles) || {}
    const cached = files[url]
    if (cached) { kind = 'file'; src = cached } else {
      say('Fetching this Reel', 'Downloaded once, then it plays straight from here.')
      const r = X.REAL.on && X.REAL.mod.reelFetch ? await X.REAL.mod.reelFetch(url) : { ok: false, message: 'Sign in to fetch Instagram reels.' }
      if (my !== token) return
      if (!r.ok) { say('That Reel would not download', `${esc(url)}<br>${esc(r.message)}`, true); return }
      kind = 'file'; src = r.fileUrl; libOp('set_reel_file', { url, file: r.fileUrl }); const e = $('.gu-empty'); if (e) e.className = 'gu-empty'
    }
  }
  if (kind === 'file') {
    const v = document.createElement('video'); v.className = 'gu-m'; v.src = src; v.autoplay = true; v.playsInline = true
    v.onended = ended; v.onerror = () => fail(url); v.onloadedmetadata = () => { if (v.videoWidth) ratio(v.videoWidth / v.videoHeight) }
    host.appendChild(v); v.muted = false; v.play().catch(() => { v.muted = true; v.play().catch(() => fail(url)); hearOnce(() => { v.muted = false; v.play() }) })
    player = { pause: () => v.pause(), resume: () => v.play(), again: () => { v.currentTime = 0; v.play() }, destroy: () => v.remove() }
  } else if (kind === 'youtube') {
    const id = url.match(YT)[1], mount = document.createElement('div'); host.appendChild(mount)
    const Y = await ytApi(); if (my !== token) return
    let p; const to = setTimeout(() => { try { if (p && p.getPlayerState() !== 1) { p.mute(); p.playVideo(); hearOnce(() => { p.unMute(); p.playVideo() }) } } catch {} }, 2500)
    p = new Y.Player(mount, { videoId: id, playerVars: { autoplay: 1, controls: 0, rel: 0, playsinline: 1, modestbranding: 1, disablekb: 1 }, events: { onReady: (e) => e.target.playVideo(), onStateChange: (e) => { if (e.data === 0) ended() }, onError: () => fail(url) } })
    player = { pause: () => p.pauseVideo(), resume: () => p.playVideo(), again: () => { p.seekTo(0, true); p.playVideo() }, destroy: () => { clearTimeout(to); try { p.destroy() } catch {} } }
    const f = host.querySelector('iframe'); if (f) f.className = 'gu-m'
  } else if (kind === 'vimeo') {
    const id = url.match(VIMEO)[1], mk = () => { const f = document.createElement('iframe'); f.className = 'gu-m'; f.src = `https://player.vimeo.com/video/${id}?autoplay=1&controls=0&title=0&byline=0&portrait=0${st.loop ? '&loop=1' : ''}`; f.allow = 'autoplay; encrypted-media'; f.frameBorder = '0'; host.appendChild(f); return f }
    let f = mk(); player = { pause: () => f.remove(), resume: () => { f = mk() }, destroy: () => f.remove() }
  } else {
    const im = document.createElement('img'); im.className = 'gu-m'; im.src = src; im.alt = ''; im.onerror = () => fail(url); im.onload = () => { if (im.naturalWidth) ratio(im.naturalWidth / im.naturalHeight) }; host.appendChild(im); player = { pause() {}, resume() {}, destroy: () => im.remove() }
  }
}

/* ---------- the reel library (V1 timeline/reel.tsx ReelLibrary, as an add box: one removal per save) ---------- */
function libH() {
  const mine = reelPool([...savedReels()]), lives = Object.entries(savedLives()).filter(([, u]) => u)
  const f = folder
  const fold = f.status === 'unsupported' ? '<p>Reading a folder needs Chrome or Edge. On other browsers the links are the only way in.</p>'
    : f.status === 'ready' ? `<div class="gu-folder"><span><b>${f.n}</b> clip${f.n === 1 ? '' : 's'} from <b>${esc(f.name)}</b></span><button class="gu-pill" data-gu="fpick">Change folder</button><button class="gu-pill" data-gu="fforget">Stop using it</button></div>`
    : f.status === 'needs' ? `<div class="gu-folder"><button class="gu-pill on" data-gu="fgrant">Allow ${esc(f.name)} again</button><span>The browser asks again after each restart, and only off a click.</span></div>`
    : `<div class="gu-folder"><button class="gu-pill" data-gu="fpick">Play from a folder</button><span>A folder of .mp4, .webm, .mov or .m4v plays here. Nothing is uploaded.</span></div>`
  return `<div class="gu-lib" data-gu="libx"><div class="gu-libb" role="dialog" aria-modal="true" aria-label="Reel library"><header><b>The reel library</b><button class="gu-x" style="position:static" data-gu="libx" aria-label="Close">${X.I('x', 16)}</button></header>
  ${mine.length || lives.length ? `<div class="gu-lcur">${mine.map((u) => `<div class="gu-lr"><span>${esc(u)}</span><button data-gu="rm" data-u="${esc(u)}" aria-label="Remove ${esc(u)}">${X.I('x', 13)}</button></div>`).join('')}${lives.map(([k, u]) => `<div class="gu-lr"><span>${esc(u)}</span><button data-gu="rml" data-k="${esc(k)}" aria-label="Remove ${esc(u)}">${X.I('x', 13)}</button></div>`).join('')}</div>` : ''}
  <p>Paste as many links as you like: one per line, separated by commas, or a whole page with links in it. Every URL is pulled out and the same clip twice counts once. Nothing already in the library is removed.</p>
  ${fold}
  <textarea id="gu-libt" spellcheck="false" placeholder="https://www.youtube.com/watch?v=...&#10;https://youtu.be/...&#10;https://www.instagram.com/reel/...">${esc(st.libText)}</textarea>
  <div class="gu-lfoot"><span class="gu-n" id="gu-libn"></span><button class="gu-pill" data-gu="libx">Cancel</button><button class="gu-pill on" data-gu="add" id="gu-libadd">Add</button></div></div></div>`
}
function libFresh() {
  const t = el && el.querySelector('#gu-libt'); if (!t) return []
  st.libText = t.value
  const parsed = parseReels(t.value), have = new Set(reelPool([...savedReels(), ...Object.values(savedLives())]).map(idOf)), fresh = parsed.filter((u) => !have.has(idOf(u)))
  const c = { youtube: 0, vimeo: 0, instagram: 0, file: 0, other: 0 }; for (const u of fresh) c[kindOf(u)]++
  const parts = [`${fresh.length} new`]; for (const [k, l] of [['youtube', 'YouTube'], ['vimeo', 'Vimeo'], ['instagram', 'Instagram'], ['file', 'files'], ['other', 'not recognised']]) if (c[k]) parts.push(`${c[k]} ${l}`)
  if (parsed.length > fresh.length) parts.push(`${parsed.length - fresh.length} already in`)
  const n = el.querySelector('#gu-libn'); if (n) n.textContent = parsed.length ? parts.join(', ') : ''
  const b = el.querySelector('#gu-libadd'); if (b) { b.disabled = !fresh.length; b.textContent = fresh.length ? `Add ${fresh.length}` : 'Add' }
  return fresh
}
function showLib(on) {
  st.lib = on; const h = $('.gu-libhost'); if (!h) return
  h.innerHTML = on ? libH() : ''
  if (on) { libFresh(); setTimeout(() => { const t = el && el.querySelector('#gu-libt'); if (t) t.focus() }, 30) }
}
/* After the library changes: keep the clip that is playing, deal the rest again. */
function repool() { const cur = pool[order[pos]]; pool = buildPool(); reorder(cur); paintBar(); if (!cur && pool.length) play() }
async function libOp(name, args) {
  const r = await core.op(name, args)
  if (!r.ok) return false
  repool(); if (st.lib) showLib(true); return true
}

function onKey(e) {
  if (!el) return
  if (st.lib) { if (e.key === 'Escape') { e.stopPropagation(); showLib(false) } return }
  if (e.key === 'Escape') { e.stopPropagation(); close(); return }
  if (e.target && /^(INPUT|TEXTAREA)$/.test(e.target.tagName)) return
  if (e.key === 'ArrowRight') next(); if (e.key === 'ArrowLeft') prev()
}
async function onClick(e) {
  const b = e.target.closest && e.target.closest('[data-gu]'); if (!b || !el || !el.contains(b)) return
  const a = b.dataset.gu
  if (a === 'libx' && b.classList.contains('gu-lib') && e.target !== b) return
  if (a === 'close') close()
  else if (a === 'next') next()
  else if (a === 'prev') prev()
  else if (a === 'pause') { st.paused = !st.paused; if (player) st.paused ? player.pause() : player.resume(); b.textContent = st.paused ? 'Play' : 'Pause' }
  else if (a === 'loop') { st.loop = !st.loop; paintBar() }
  else if (a === 'shuffle') { st.shuffle = !st.shuffle; reorder(pool[order[pos]]); paintBar() }
  else if (a === 'hz') { st.hzOn = !st.hzOn; const h = $('.gu-hz'); if (h) h.classList.toggle('off', !st.hzOn); paintBar() }
  else if (a === 'h') { st.hz = Number(b.dataset.i) || 0; const h = $('.gu-hz'); if (h) { const sl = h.querySelector('.gu-hps').scrollLeft; h.innerHTML = hzH(); const r = h.querySelector('.gu-hps'); r.scrollLeft = sl; const on = r.querySelector('[aria-pressed=true]'); if (on) on.scrollIntoView({ block: 'nearest', inline: 'nearest' }) } }
  else if (a === 'lib') showLib(true)
  else if (a === 'libx') showLib(false)
  else if (a === 'add') { const fresh = libFresh(); if (!fresh.length) return; if (await libOp('change_links', { field: 'reels', add: fresh })) { st.libText = ''; showLib(false); X.toast(`Added ${fresh.length} ${fresh.length === 1 ? 'link' : 'links'}`) } }
  else if (a === 'rm') { const u = b.dataset.u, id = idOf(u); await libOp('change_links', { field: 'reels', remove: savedReels().filter((x) => idOf(String(x).trim()) === id) }) }
  else if (a === 'rml') await libOp('set_two_lives', { key: b.dataset.k, url: '' })
  else if (a === 'fpick' || a === 'fgrant' || a === 'fforget') { folder = await (a === 'fpick' ? pickFolder() : a === 'fgrant' ? grantFolder() : forgetFolder()); repool(); if (st.lib) showLib(true) }
}
function onInput(e) { if (e.target && e.target.id === 'gu-libt') libFresh() }
/* opts.habitName: opened from a quitting habit, which sharpens the Tonight horizon (V1 GiveUpMode). */
export function open(ctx, d, opts = {}) {
  X = ctx; data = d; habit = opts.habitName || ''; if (el) return
  if (!document.querySelector('link[href^="focus.css"]')) document.head.insertAdjacentHTML('beforeend', '<link rel="stylesheet" href="focus.css?v=240042x">')
  if (X.P && !X.P.fxprev) Object.assign(X.P, { fxprev: '<path d="M18 6v12L9.5 12z" fill="currentColor" stroke="none"/><path d="M7 6v12" stroke-width="2.4"/>', fxnext: '<path d="M6 6v12l8.5-6z" fill="currentColor" stroke="none"/><path d="M17 6v12" stroke-width="2.4"/>', fxrep: '<path d="M4 11V9a3 3 0 0 1 3-3h12M16 3l3 3-3 3M20 13v2a3 3 0 0 1-3 3H5M8 21l-3-3 3-3"/>', fxshuf: '<path d="M4 7h3c5 0 5 10 10 10h3M4 17h3c1.7 0 2.8-1.1 3.7-2.6M13.3 9.6C14.2 8.1 15.3 7 17 7h3M17 4l3 3-3 3M17 14l3 3-3 3"/>' })
  st.paused = false; st.lib = false
  pool = buildPool(); reorder(null)
  el = document.createElement('div'); el.id = 'gu'; el.className = 'gu'; el.innerHTML = html(d); document.body.appendChild(el)
  el.addEventListener('click', onClick); el.addEventListener('input', onInput); addEventListener('keydown', onKey, true)
  document.documentElement.style.overflow = 'hidden'
  try { history.replaceState(null, '', '#give-up') } catch {}
  play()
  restoreFolder().then((f) => { folder = f; if (el && f.status === 'ready' && localReels.length) repool() })
}
export function close() {
  if (!el) return
  clearMedia(); removeEventListener('keydown', onKey, true); el.remove(); el = null; document.documentElement.style.overflow = ''
  try { history.replaceState(null, '', '#jar') } catch {}
}
export const isOpen = () => !!el
