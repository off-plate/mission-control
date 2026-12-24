/* Jar page for V2: the momentum wheel and the ladder. Momentum is replayed from the log (jar-calc.js is the V1 math,
   compiled verbatim), never stored. Read only: nothing on this page writes. Signed out it shows invented demo data. */
import { momentumRun, momentumNow, chainOf, rollUp, stateFor, WEIGHTS, TASK_TARGET, FOCUS_TARGET_MIN, HARD_MIN_DAYS, OUTREACH_TARGET, CEILING } from './jar-calc.js'

import * as GU from './giveup.js?v=242304x'
let X = null
const J = { data: null, demo: null, loading: false, err: '', run: null, key: '' }
const WINDOW = 120
const ROWS = { d: 14, w: 10, m: 6 }
const ZOOMS = [['d', 'Days'], ['w', 'Weeks'], ['m', 'Months']]
const real = () => X.REAL.on
const esc = (s) => X.esc(String(s == null ? '' : s))
const key = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
const clamp01 = (n) => Math.max(0, Math.min(1, n))
const hm = (min) => `${Math.floor(min / 60)}h ${String(Math.round(min % 60)).padStart(2, '0')}m`
const kc = (n) => Math.round(n).toLocaleString('cs-CZ')

/* ---------- demo (invented) ---------- */
function demo() {
  let s = 7; const rnd = () => { s = (s * 16807) % 2147483647; return s / 2147483647 }
  const habits = ['Read', 'Stretch', 'Plan the day', 'Walk', 'Journal', 'Water', 'Workout / Gym / Fitness'].map((name, i) => ({ id: 'h' + i, name, space: 'personal', frequency: 'daily', kind: 'build' }))
  const habitLog = [], tasks = [], focusSessions = [], outreach = [], body = [], money = { byDay: {}, owed: 214000, openDebts: 3 }
  const now = new Date()
  for (let i = WINDOW; i >= 0; i--) {
    const d = new Date(now); d.setDate(d.getDate() - i); const k = key(d)
    const mood = i > 90 ? 0.25 : i > 40 ? 0.5 : 0.75, on = rnd() < mood + 0.15
    if (!on && i > 0) continue
    habits.forEach((h) => { if (rnd() < mood) habitLog.push({ habitId: h.id, day: k }) })
    const n = Math.floor(rnd() * 5 * mood + 0.6)
    for (let t = 0; t < n; t++) { const at = new Date(d); at.setHours(11 + t); tasks.push({ id: `t${i}_${t}`, title: 'Task ' + t, done: true, doneAt: at.getTime(), createdAt: key(new Date(d.getTime() - (rnd() < 0.15 ? 9 : 1) * 86400000)), space: 'personal' }) }
    if (rnd() < mood) focusSessions.push({ id: 'f' + i, day: k, minutes: Math.round(30 + rnd() * 110), space: 'personal' })
    if (k >= '2026-10-15') for (let o = 0; o < Math.floor(rnd() * 8 * mood); o++) outreach.push({ day: k })
    body.push({ day: k, steps: Math.round(3000 + rnd() * 8000 * mood), sleep_secs: Math.round((5.5 + rnd() * 3) * 3600) })
    if (rnd() < 0.3) money.byDay[k] = { paid: Math.round(500 + rnd() * 3000), saved: 0, spent: 0 }
  }
  habits.push({ id: 'q0', name: 'Late scrolling', kind: 'break', space: 'personal' }, { id: 'q1', name: 'Sugar', kind: 'break', space: 'personal' })
  const slips = []; for (let i = 0; i < 9; i++) slips.push({ habitId: i % 3 ? 'q0' : 'q1', day: key(new Date(now.getTime() - Math.floor(rnd() * 28) * 86400000)) })
  for (let i = 0; i < 6; i++) tasks.push({ id: 'o' + i, title: ['Call the insurer', 'Renew passport', 'Sort the paperwork', 'Book dentist', 'Reply to Sam', 'Clean the desk'][i], done: false, createdAt: key(new Date(now.getTime() - (8 + i * 5) * 86400000)), space: 'personal' })
  const goals = [{ name: 'Run 100 km', target: 100, current: 22 }, { name: 'Save 30k', target: 30000, current: 12000 }, { name: 'Read 12 books', target: 12, current: 3, deadline: '2026-11-30' }]
  const routines = [{ id: 'r0', title: 'Morning reset' }, { id: 'r1', title: 'Weekly review' }, { id: 'r2', title: 'Evening shutdown' }]
  const routineLog = [{ routineId: 'r0', day: key(new Date(now.getTime() - 2 * 86400000)) }, { routineId: 'r0', day: key(new Date(now.getTime() - 3 * 86400000)) }]
  const sessions = []; for (let i = 0; i < 40; i += 3) sessions.push({ start_date: key(new Date(now.getTime() - i * 86400000)) + 'T08:00:00Z', moving_time: 2400 + (i % 5) * 300 })
  money.pct = 34; money.monthly = 9500
  return { habits, habitLog, tasks, focusSessions, reminders: [], outreach, body, sessions, money, goals, routines, routineLog, slips, reels: [], reelFiles: {}, twoLives: {} }
}

function fromRaw(raw) {
  const old = Array.isArray(raw.prospects) ? raw.prospects.flatMap((p) => ((p && p.touches) || []).filter((t) => t && t.day).map((t) => ({ day: t.day }))) : []
  return { habits: raw.habits || [], habitLog: raw.habitLog || [], tasks: raw.tasks || [], focusSessions: raw.focusSessions || [], reminders: raw.reminders || [], goals: raw.goals || [], routines: raw.routines || [], routineLog: raw.routineLog || [], slips: raw.slips || [], reels: raw.reels || [], reelFiles: raw.reelFiles || {}, twoLives: raw.twoLives || {}, outreach: old, body: [], sessions: [], money: null, partial: true }
}
function ensure() {
  if (!real()) { if (!J.demo) J.demo = demo(); return }
  /* Draw at once from the row the app already holds; the watch, Compass and outreach arrive after and the page updates. */
  if (X.REAL.raw && J.raw !== X.REAL.raw && (!J.data || J.data.partial !== undefined)) {
    /* his row changed: take the log from it again, keep what was loaded from the other tables */
    const keep = J.data ? { body: J.data.body, sessions: J.data.sessions, money: J.data.money, partial: J.data.partial, ...(J.ownOut ? { outreach: J.data.outreach } : {}) } : {}
    J.raw = X.REAL.raw; J.data = { ...fromRaw(X.REAL.raw), ...keep }; J.key = ''
  }
  if (J.data && !J.asked && X.REAL.mod && X.REAL.mod.loadJarExtras) {
    J.asked = true
    Promise.resolve().then(() => X.REAL.mod.loadJarExtras()).then((x) => { if (x && x.ok) { Object.assign(J.data, { body: x.body, sessions: x.sessions, money: x.money, partial: false }); if (x.outreach.length || x.prospects) { J.data.outreach = x.outreach; J.ownOut = true } J.key = '' ; X.render() } }).catch(() => {})
  }
  if (!J.data && !J.loading && !X.REAL.raw) { J.loading = true; Promise.resolve().then(() => X.REAL.mod.loadJar()).then((r) => { J.loading = false; if (r.ok) J.data = r; else J.err = r.message || r.reason; J.key = ''; X.render() }).catch((e) => { J.loading = false; J.err = String((e && e.message) || e); X.render() }) }
}
const DATA = () => (real() ? J.data : J.demo)

function compute() {
  const d = DATA(); if (!d) return null
  const k = (real() ? 'r' : 'd') + new Date().toDateString() + (d.partial ? 'p' : 'f') + (d.body ? d.body.length : 0) + (d.sessions ? d.sessions.length : 0)
  if (J.run && J.key === k) return J.run
  const mins = new Map()
  for (const s of d.sessions || []) { const day = (s.start_date_local || s.start_date || '').slice(0, 10); if (day && s.moving_time) mins.set(day, (mins.get(day) || 0) + s.moving_time / 60) }
  const run = momentumRun({ habits: d.habits, habitLog: d.habitLog, tasks: d.tasks, focusSessions: d.focusSessions, inView: () => true, workoutDays: mins.keys(), outreach: d.outreach, body: d.body, reminders: d.reminders }, WINDOW)
  J.run = { run, mins }; J.key = k
  return J.run
}

/* ---------- pieces ---------- */
function chainLine(c) {
  if (c.longest === 0) return 'Nothing is on a run yet. <em>One kept day</em> starts the chain, and a kept day is half of a full one.'
  if (c.current === 0) return `The chain broke. Your longest was <em>${c.longest} days</em>, and it starts again the first day you keep.`
  if (c.current >= c.longest) return `<em>${c.current} days.</em> The chain is the longest it has ever been. Every day from here is a new record.`
  return `Keep this rate for <em>${c.toBeat} more ${c.toBeat === 1 ? 'day' : 'days'}</em> and the chain is the longest it has ever been.`
}
function cell(fig, unit, pct, muted) {
  return `<span class="jcell${muted ? ' mute' : ''}"><b>${esc(fig)}<small>${esc(unit)}</small></b><span class="jm"><i style="width:${Math.round(clamp01(pct) * 100)}%"></i></span></span>`
}
function rung(p, zoom, money, mins, today, i) {
  const dayUnit = zoom === 'd', c = p.counts
  const fin = money ? p.days.reduce((a, d) => { const r = money.byDay[d.day]; return r ? { paid: a.paid + r.paid, saved: a.saved + r.saved, spent: a.spent + r.spent } : a }, { paid: 0, saved: 0, spent: 0 }) : null
  const finCell = fin === null ? cell('none', 'no Compass', 0, true)
    : fin.paid + fin.spent > 0 ? cell(kc(fin.paid + fin.spent), fin.spent > 0 ? 'Kč paid' : 'Kč off debt', 1)
      : fin.saved > 0 ? cell(kc(fin.saved), 'Kč set aside', 1) : cell('none', 'nothing moved', 0, true)
  let bodyCell
  if (!c.bodyBar) bodyCell = cell('none', 'no watch data', 0, true)
  else {
    let m = 0; for (const d of p.days) m += mins.get(d.day) || 0
    const unit = m && dayUnit ? `${Math.round(m)}m trained` : c.workoutDays ? (dayUnit ? 'worked out' : `${c.workoutDays} workouts`) : c.steps != null ? `${(c.steps / 1000).toFixed(1)}k steps` : c.sleepH != null ? `${c.sleepH.toFixed(1)}h sleep` : 'of the bar'
    bodyCell = cell(String(c.bodyPts), unit, c.bodyPts / Math.max(1, c.bodyBar))
  }
  const cost = p.empty && p.delta < 0
  const hard = p.hard ? (dayUnit ? p.hard.title : `${p.hardCount} of ${p.totalDays} days`) : 'None waiting'
  const delta = (p.delta >= 0 ? '+' : '') + p.delta.toFixed(1)
  return `<div class="jrung${today ? ' now' : ''}${cost ? ' cost' : ''}${p.earned === 0 ? ' blank' : ''}" data-k="${esc(p.key)}" style="--i:${i}"><span class="jday"><b>${esc(p.label)}</b><small>${esc(p.sub)}</small></span>${finCell}${bodyCell}${cell(String(c.habits), `of ${c.habitTarget}`, c.habits / Math.max(1, c.habitTarget))}${cell(String(c.tasks + c.reminders), 'done', (c.tasks + c.reminders) / (TASK_TARGET * p.totalDays))}${cell(hm(c.focusMin), 'focused', c.focusMin / (FOCUS_TARGET_MIN * p.totalDays))}${cell(String(c.outreach), c.outreachDays ? `of ${OUTREACH_TARGET * c.outreachDays}` : 'sent', c.outreachDays ? c.outreach / (OUTREACH_TARGET * c.outreachDays) : 0, !c.outreachDays)}<span class="jhard${p.hardCount ? ' yes' : ''}"><i></i><b>${esc(hard)}</b></span><span class="jpts${p.delta < 0 ? ' down' : ''}"><b>${p.earned}</b><small>${delta}</small></span></div>`
}
function sums(run, chain, now, money) {
  const hardTotal = run.filter((r) => r.hard).length
  const focus = run.reduce((a, r) => a + r.counts.focusMin, 0)
  const paid = money ? Object.values(money.byDay).reduce((a, d) => a + d.paid, 0) : null
  const t = (l, f, u, s, tide) => `<div class="jsum">${tide === undefined ? '' : `<canvas class="jtide" data-tide="${tide}" aria-hidden="true"></canvas>`}<small>${l}</small><b class="num">${f}${u ? `<em>${u}</em>` : ''}</b><p>${s}</p></div>`
  return [
    t('Momentum', Math.round(now), 'of 100', `${stateFor(now)}. Replayed from the log, never stored.`, now),
    t('Chain', chain.current, chain.current === 1 ? 'day' : 'days', chain.longest > chain.current ? `Longest in this window is ${chain.longest}.` : 'The longest run in the window.'),
    t('Hard things', hardTotal, `in ${run.length} days`, `Something you had been carrying ${HARD_MIN_DAYS} days or more.`),
    t('Focused', hm(focus), '', 'Measured blocks only. Nothing is estimated.'),
    paid === null ? t('Off the debt', 'none', '', 'Compass is not readable. Sign in and the figures arrive.') : t('Off the debt', kc(paid), 'Kč', `${kc(money.owed)} Kč still owed across ${money.openDebts} debts.`),
  ].join('')
}
function today(run) {
  const r = run[run.length - 1], p = r.parts
  const row = (l, v, max, note) => `<div class="jpart" title="${esc(note || '')}"><span>${l}</span><i class="jm"><i style="width:${Math.round(clamp01(v / max) * 100)}%"></i></i><b class="num">${v}<small>/${max}</small></b></div>`
  const c = r.counts
  return [
    row('Habits', p.habits, WEIGHTS.habits, `${c.habits} of ${c.habitTarget}`), row('Tasks', p.tasks, WEIGHTS.tasks, `${c.tasks + c.reminders} of ${TASK_TARGET}`),
    row('Focus', p.focus, WEIGHTS.focus, hm(c.focusMin)), row('Body', p.workout, WEIGHTS.body, c.bodyScored ? (c.workout ? 'worked out' : c.steps != null ? `${(c.steps / 1000).toFixed(1)}k steps` : 'sleep only') : 'no data, left out'),
    row('Outreach', p.outreach, WEIGHTS.outreach, c.outreachScored ? `${c.outreach} of ${OUTREACH_TARGET}` : 'not scored yet'), row('Hard thing', p.hard, WEIGHTS.hard, r.hard ? r.hard.title : 'none yet'),
  ].join('')
}

/* ---------- page ---------- */
export function tJar() {
  try { return build() } catch (e) { console.error('jar', e); return `<div class="in jx"><section class="card g" style="padding:22px"><p class="sub">The Jar could not draw: ${esc((e && e.message) || e)}</p></section></div>` }
}
function build() {
  ensure(); startLoop()
  const S = X.S
  if (!DATA()) return `<div class="in jx"><section class="card g" style="padding:22px;--i:1"><p class="sub">${J.err ? 'Could not load the Jar: ' + esc(J.err) : 'Loading'}</p></section></div>`
  const { run, mins } = compute(), data = DATA()
  const zoom = S.jz || 'd', now = momentumNow(run), chain = chainOf(run)
  const periods = rollUp(run, zoom).reverse().slice(0, ROWS[zoom])
  const arc = rollUp(run, zoom).slice(-14)
  const seg = `<div class="seg g jzoom" data-seg role="tablist" aria-label="Zoom">${ZOOMS.map(([k, l]) => `<button class="press" data-act="jar_zoom" data-v="${k}" aria-pressed="${zoom === k}">${l}</button>`).join('')}<i class="lens g"></i></div>`
  const head = ['Finances', 'Body', 'Habits', 'Tasks', 'Focus', 'Outreach', 'Hard thing', 'Points'].map((h) => `<span>${h}</span>`).join('')
  const open = !!S.jpro, last = run[run.length - 1], c = last.counts
  const dl = rollUp(run, 'd'), td = dl[dl.length - 1] || { delta: 0, earned: 0, label: '', sub: '' }
  const full = Object.entries(WEIGHTS).reduce((a, [k, w]) => a + ((k === 'body' && !c.bodyScored) || (k === 'outreach' && !c.outreachScored) ? 0 : w), 0)
  const dnow = new Date(), dlab = dnow.getDate() + ' ' + dnow.toLocaleDateString('en-GB', { weekday: 'short' }).toUpperCase()
  return `<div class="in jx">
 <section class="jsec" id="jar-momentum" data-sec="momentum">
 <section class="card g jpromise${open ? ' open' : ''}" style="--i:1"><canvas class="jtide" data-tide="${now}" aria-hidden="true"></canvas><button class="jpl press" data-act="jar_pro" aria-expanded="${open}"><p>${chainLine(chain)}</p><span class="jarc" aria-label="Last ${arc.length} periods">${arc.map((p) => `<i class="${p.kept ? 'on' : ''}" style="height:${Math.max(8, Math.round(clamp01(p.ratio) * 100))}%" title="${esc(p.label)}: ${Math.round(p.ratio * 100)}%"></i>`).join('')}</span><svg class="jchev" viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="m6 9 6 6 6-6"/></svg></button>${open ? `<div class="jsums">${sums(run, chain, now, data.money)}</div>` : ''}</section>
 <div class="jhero">
  <section class="card g jfly" style="--i:2"><canvas class="jtide" data-tide="${now}" aria-hidden="true"></canvas><div class="jflyl"><b class="num jbig">${Math.round(now)}</b><small class="jlab">MOMENTUM</small><span class="jstate">${esc(stateFor(now))}</span></div><div class="jcv"><canvas id="jarWheel" data-m="${now}"></canvas></div><button class="jinfo g press" data-act="jar_maths" aria-label="How momentum is worked out">i</button>${S.jmath ? `<div class="jmaths"><p>A full day is ${full} points. Body joins the bar only on days the watch or a workout reports. Outreach counts once a prospect list exists. Momentum is replayed from the log, never stored.</p></div>` : ''}</section>
  <section class="card g jtoday" style="--i:3"><div class="jth"><span class="jdate">${dlab}</span><span class="jdelta num">${td.delta >= 0 ? '+' : ''}${td.delta.toFixed(1)}</span></div><p class="jpts2"><b class="num">${td.earned}</b> of ${full} points</p><i class="jm"><i style="width:${Math.round(clamp01(td.earned / Math.max(1, full)) * 100)}%"></i></i><div class="jparts">${today(run)}</div></section>
 </div>
 <section class="card g jladder" style="--i:4"><div class="jlh"><h2>The ladder</h2>${seg}</div>
 <div class="jhead" aria-hidden="true"><span></span>${head}</div>
 <div class="jsc">${periods.map((p, i) => rung(p, zoom, data.money, mins, i === 0, i)).join('')}</div></section>
 </section>${EXT() && EXT().sections ? EXT().sections() : ''}</div>`
}
/* body.js adds the Body, Gym and Longevity sections and the section bar (globalThis hook, so no version string ties the two files). */
const EXT = () => globalThis.__mcJarExt || null
export const giveUpButton = () => `<button class="g jgu press" data-act="jar_giveup">I want to give up</button>`
export function slot() { return EXT() && EXT().slot ? EXT().slot() : giveUpButton() }
export function act(a, v) {
  if (a === 'zoom') X.S.jz = v
  if (a === 'pro') X.S.jpro = !X.S.jpro
  if (a === 'maths') X.S.jmath = !X.S.jmath
  if (a === 'giveup') { ensure(); const d = DATA(); if (d) GU.open(X, d); else X.toast('Still loading, one moment') }
}

/* ---------- the wheel: a read-out that turns at the momentum the log produced ---------- */
let raf = 0, ang = 0, accC = '', accAt = 0
const ACC = () => { const n = performance.now(); if (n - accAt > 1000) { accAt = n; accC = getComputedStyle(document.documentElement).getPropertyValue('--acc').trim() || '#ffa654' } return accC }
function paintWheel(c, m) {
  const r = c.getBoundingClientRect(), dpr = devicePixelRatio || 1
  const w = Math.max(1, Math.round(r.width * dpr)), h = Math.max(1, Math.round(r.height * dpr))
  if (c.width !== w || c.height !== h) { c.width = w; c.height = h }
  const cx = c.getContext('2d'), TAU = Math.PI * 2, R = Math.min(w, h) * 0.42
  const acc = ACC()
  const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches
  const inertia = 1 + Math.max(0, 26 - m) / 26 * 1.6
  if (!reduce) ang = (ang + (m / inertia) * 0.0013) % TAU
  cx.clearRect(0, 0, w, h); cx.save(); cx.translate(w / 2, h / 2)
  const body = cx.createRadialGradient(-R * 0.3, -R * 0.35, R * 0.05, 0, 0, R)
  body.addColorStop(0, 'rgba(255,255,255,.10)'); body.addColorStop(1, 'rgba(255,255,255,.02)')
  cx.beginPath(); cx.arc(0, 0, R, 0, TAU); cx.fillStyle = body; cx.fill()
  cx.lineWidth = R * 0.05; cx.lineCap = 'round'
  cx.beginPath(); cx.arc(0, 0, R * 0.93, 0, TAU); cx.strokeStyle = 'rgba(255,255,255,.1)'; cx.stroke()
  cx.beginPath(); cx.arc(0, 0, R * 0.93, -Math.PI / 2, -Math.PI / 2 + TAU * Math.min(1, m / CEILING)); cx.strokeStyle = acc; cx.stroke()
  cx.rotate(ang)
  for (let i = 0; i < 12; i++) {
    cx.save(); cx.rotate(i * TAU / 12)
    const wi = R * 0.052, wo = R * 0.022, ri = R * 0.26, ro = R * 0.82
    cx.beginPath(); cx.moveTo(-wi, ri); cx.lineTo(wi, ri); cx.lineTo(wo, ro); cx.lineTo(-wo, ro); cx.closePath()
    const g = cx.createLinearGradient(-wi, 0, wi, 0); g.addColorStop(0, 'rgba(255,255,255,.34)'); g.addColorStop(1, 'rgba(255,255,255,.07)')
    cx.fillStyle = g; cx.fill(); cx.restore()
  }
  cx.beginPath(); cx.arc(0, 0, R * 0.2, 0, TAU); cx.fillStyle = 'rgba(255,255,255,.16)'; cx.fill()
  cx.restore()
}
/* The spark: momentum as a tide of dots behind the bar. It fills to the score, rolls like water and lifts under the pointer. */
const ptr = { x: -999, y: -999, on: null }
if (typeof document !== 'undefined') document.addEventListener('pointermove', (e) => { ptr.x = e.clientX; ptr.y = e.clientY })
let tideT = 0, tideLast = performance.now()
function paintTide(c, m) {
  const r = c.getBoundingClientRect(), dpr = Math.min(1.5, devicePixelRatio || 1)
  const w = Math.round(r.width), h = Math.round(r.height); if (!w || !h) return
  if (c.width !== w * dpr || c.height !== h * dpr) { c.width = w * dpr; c.height = h * dpr }
  const cx = c.getContext('2d'); cx.setTransform(dpr, 0, 0, dpr, 0, 0); cx.clearRect(0, 0, w, h)
  const t = tideT, v = Math.max(0, Math.min(1, m / 100)), g = 11, cols = Math.ceil(w / g) + 1, rows = Math.ceil(h / g) + 1
  const px = ptr.x - r.left, py = ptr.y - r.top, near = py > -40 && py < h + 40 && px > 0 && px < w
  const level = h * (1 - (0.06 + v * 0.88))
  const surf = (x, i) => { let s = level + Math.sin(i * 0.35 + t * 1.6) * (2 + v * 5) + Math.sin(i * 0.13 - t * 0.9) * 3; if (near) s -= Math.max(0, 1 - Math.abs(x - px) / 60) * 14; return s }
  const acc = ACC()
  /* dots batched into 10 alpha buckets: a handful of fills instead of one per dot */
  const B = 10, paths = Array.from({ length: B }, () => new Path2D()), tip = new Path2D(), TAU = 6.2832
  for (let i = 0; i < cols; i++) { const x = i * g, s = surf(x, i); for (let k = 0; k < rows; k++) { const y = k * g; if (Math.abs(y - s) < g / 2) continue; const below = y > s, a = below ? 0.1 + (y - s) / h * 0.22 : 0.04, p = paths[Math.min(B - 1, Math.floor(a / 0.34 * B))], rr = below ? 1.4 : 1; p.moveTo(x + rr, y); p.arc(x, y, rr, 0, TAU) } }
  cx.fillStyle = '#fff'; paths.forEach((p, i) => { cx.globalAlpha = (i + 0.5) * 0.34 / B; cx.fill(p) })
  for (let x = 0; x <= w; x += g / 2) { const y = surf(x, x / g); tip.moveTo(x + 1.5, y); tip.arc(x, y, 1.5, 0, TAU) }
  cx.globalAlpha = 0.9; cx.fillStyle = acc; cx.fill(tip)
  cx.globalAlpha = 1
}
function startLoop() {
  if (raf) return
  let last = 0
  const tick = (now) => {
    raf = requestAnimationFrame(tick)
    if (document.hidden || X.S.p !== 'jar' || document.querySelector('.shell.moving') || now - last < 33) return
    last = now; tideT += 0.033
    const c = document.getElementById('jarWheel')
    if (c) paintWheel(c, Number(c.dataset.m) || 0)
    document.querySelectorAll('canvas[data-tide]').forEach((t) => { const r = t.getBoundingClientRect(); if (r.bottom > 0 && r.top < innerHeight) paintTide(t, Number(t.dataset.tide) || 0) })
  }
  raf = requestAnimationFrame(tick)
}

export function initJar(ctx) {
  X = ctx
  if (location.hash === '#give-up') { X.S.p = 'jar'; ensure(); const t = setInterval(() => { if (DATA()) { clearInterval(t); X.render(); GU.open(X, DATA()) } }, 300); setTimeout(() => clearInterval(t), 15000) }
  return { tJar, slot, act }
}
