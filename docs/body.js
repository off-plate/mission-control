/* The Jar's other three sections, Body, Gym and Longevity, its section bar, and the Why wall.
   V1 sources: cookiejarnav.tsx (bar + scroll-spy), healthpage.tsx + health.ts (Body), gympage.tsx +
   gymcalc.ts + hevy.ts (Gym), longevity.tsx (Longevity), board.tsx (Why).

   Data, signed in:
   - Body reads zepp_wellness, zepp_activities and zepp_sync_log as his session (the tables V1 and the
     connector's get_health read). Sync is the connector's sync_health, run on the server, plus sync_hevy.
   - Gym reads Hevy live with the key this browser keeps in localStorage 'mc-hevy-key' (V1 and the bundled
     connector read the same key) and parses it with the connector's own parseHevy / gymGoalsLive, so the
     numbers match get_gym. Goals change only through add_gym_goal, edit_gym_goal, delete_gym_goal.
   - Longevity is computed from the state row with the connector's streak and goal helpers.
   Signed out, all of it is invented demo data and nothing leaves the page. */
import { core } from './core.js?v=011912x'
import { moneyStore } from './money.js?v=011912x'

let X = null
const SB = 'https://fhfempisopwsdkmvywbt.supabase.co'
const SBK = 'sb_publishable_MDxQPm0SzLHFTnDqg-eyyQ_0yposnES'
const SECS = [['momentum', 'Momentum'], ['body', 'Body'], ['gym', 'Gym'], ['longevity', 'Longevity']]
const SPANS = [[7, '7D'], [30, '30D'], [90, '90D'], [365, '1Y']]
const esc = (s) => X.esc(String(s == null ? '' : s))
const real = () => !!(X && X.REAL.on)
const p2 = (n) => String(n).padStart(2, '0')
const keyOf = (d) => `${d.getFullYear()}-${p2(d.getMonth() + 1)}-${p2(d.getDate())}`
const at12 = (day) => new Date(`${day}T12:00:00`)
const addDays = (day, n) => { const d = at12(day); d.setDate(d.getDate() + n); return keyOf(d) }
const dowOf = (day) => (at12(day).getDay() + 6) % 7
const todayKey = () => keyOf(new Date())
const fmtDay = (day) => at12(day).toLocaleDateString('en-GB', { day: 'numeric', month: 'short' })
const fmtDayFull = (day) => at12(day).toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric', month: 'short' })
const fmtWd = (day) => at12(day).toLocaleDateString('en-GB', { weekday: 'short' })
const longDate = (day) => at12(day).toLocaleDateString('en-GB', { weekday: 'long', day: 'numeric', month: 'short' })
const en = (n) => Math.round(n).toLocaleString('en-GB')
const fmtHm = (m) => { const h = Math.floor(m / 60), r = m % 60; return h ? `${h}h ${r}m` : `${r}m` }
const plural = (n, one, many) => `${n.toLocaleString('en-GB')} ${n === 1 ? one : many}`
const pct = (x) => `${Math.round(x * 100)}%`
const num1 = (n) => (Number.isInteger(n) ? String(n) : n.toFixed(1))
const daysSince = (day) => Math.max(0, Math.round((at12(todayKey()) - at12(day)) / 86400000))
const reduce = () => matchMedia('(prefers-reduced-motion: reduce)').matches
function agoFrom(iso) {
  const mins = Math.max(0, Math.round((Date.now() - new Date(iso).getTime()) / 60000))
  if (mins < 1) return 'just now'; if (mins < 60) return `${mins}m ago`
  const hrs = Math.round(mins / 60); if (hrs < 24) return `${hrs}h ago`
  return `${Math.round(hrs / 24)}d ago`
}
const ageText = (day) => { const a = daysSince(day); return a === 0 ? 'today' : a === 1 ? 'yesterday' : a < 60 ? `${a} days ago` : fmtDay(day) }
const freshness = (a) => (a <= 1 ? 'live' : a <= 30 ? 'recent' : 'stale')
let RID = 0

/* ======================================================================= *
 * BODY: the watch (health.ts)
 * ======================================================================= */
const H = { st: 'idle', days: [], sessions: [], lastRun: null, err: '', open: {}, sync: { phase: 'idle', msg: '' } }
const WCOLS = 'day,resting_hr,sleep_secs,sleep_score,steps,weight,ctl,atl,ramp_rate'
const SCOLS = 'id,start_date,start_date_local,type,name,moving_time,average_heartrate,max_heartrate,calories,icu_training_load,distance'
const dayOfS = (s) => String(s.start_date_local || s.start_date || '').slice(0, 10)

async function rest(table, cols, order) {
  const mod = X.REAL.mod; const t = mod && mod.token ? await mod.token() : null
  if (!t) { const e = new Error('signed-out'); e.out = true; throw e }
  const rows = []
  for (let off = 0; off < 20000; off += 1000) {
    const r = await fetch(`${SB}/rest/v1/${table}?select=${cols}&order=${order}&offset=${off}&limit=1000`, { headers: { apikey: SBK, Authorization: 'Bearer ' + t } })
    if (!r.ok) throw new Error(`${table} could not be read (${r.status})`)
    const j = await r.json(); if (!Array.isArray(j)) break
    rows.push(...j); if (j.length < 1000) break
  }
  return rows
}
async function readLastRun() {
  try { const r = await rest('zepp_sync_log', 'ran_at,ok,wellness_rows,activity_rows,error', 'ran_at.desc'); return r.length ? [...r].sort((a, b) => String(b.ran_at).localeCompare(String(a.ran_at)))[0] : null } catch { return null }
}
function loadHealth(force) {
  /* never let demo rows survive a sign-in (or real rows a sign-out) */
  const mode = real() ? 'r' : 'd'; if (H.mode !== mode) { Object.assign(H, { mode, st: 'idle', days: [], sessions: [], lastRun: null, err: '', open: {} }) }
  if (!real()) { if (H.st !== 'ok') { const d = demoHealth(); Object.assign(H, { st: 'ok', ...d }) } return }
  if (!X.REAL.mod) return
  if (H.st === 'loading' || (H.st !== 'idle' && !force)) return
  H.st = 'loading'; H.err = ''
  Promise.all([rest('zepp_wellness', WCOLS, 'day.asc'), rest('zepp_activities', SCOLS, 'start_date.desc'), readLastRun()]).then(([days, sessions, lastRun]) => {
    H.days = [...days].sort((a, b) => String(a.day).localeCompare(String(b.day)))
    H.sessions = [...sessions].sort((a, b) => dayOfS(b).localeCompare(dayOfS(a)))
    H.lastRun = lastRun
    H.st = days.length || sessions.length ? 'ok' : 'empty'
  }).catch((e) => { H.st = e.out ? 'signed-out' : 'error'; H.err = String((e && e.message) || e) }).then(() => X.render())
}
function dayRange(span) { const out = [], t = todayKey(); for (let i = span - 1; i >= 0; i--) out.push(addDays(t, -i)); return out }
function series(days, key, span) { const by = new Map(days.map((d) => [d.day, d])); return dayRange(span).map((day) => ({ day, value: by.get(day) ? (by.get(day)[key] ?? null) : null })) }
function lastReading(days, key) { for (let i = days.length - 1; i >= 0; i--) { const v = days[i][key]; if (v != null) return { day: days[i].day, value: v } } return null }
function rollUpByDay(sessions) {
  const by = new Map()
  for (const s of sessions) { const d = dayOfS(s); if (!d) continue; const l = by.get(d); if (l) l.push(s); else by.set(d, [s]) }
  const out = []
  for (const [day, parts] of by) {
    const secs = parts.reduce((a, s) => a + (s.moving_time || 0), 0)
    const lead = [...parts].sort((a, b) => (b.moving_time || 0) - (a.moving_time || 0))[0]
    const hrW = parts.reduce((a, s) => a + (s.average_heartrate != null ? s.average_heartrate * (s.moving_time || 0) : 0), 0)
    const hrS = parts.reduce((a, s) => a + (s.average_heartrate != null ? (s.moving_time || 0) : 0), 0)
    const maxes = parts.map((s) => s.max_heartrate).filter((v) => v != null)
    out.push({
      day, parts: parts.length, minutes: Math.round(secs / 60), calories: Math.round(parts.reduce((a, s) => a + (s.calories || 0), 0)),
      load: Math.round(parts.reduce((a, s) => a + (s.icu_training_load || 0), 0)), avgHr: hrS > 0 ? Math.round(hrW / hrS) : null,
      maxHr: maxes.length ? Math.max(...maxes) : null, type: (lead && lead.type) || 'Workout', title: (lead && lead.name) || 'Workout',
      items: [...parts].sort((a, b) => String(b.start_date_local || b.start_date || '').localeCompare(String(a.start_date_local || a.start_date || ''))),
    })
  }
  return out.sort((a, b) => b.day.localeCompare(a.day))
}
const prettyType = (t) => String(t || '').replace(/([a-z])([A-Z])/g, '$1 $2')

/* ---- charts: bars are divs (crisp at any width), the line is an svg with html hit columns ---- */
function bars(points, peak, fmt) {
  return `<div class="bxbars">${points.map((p) => {
    const v = p.value || 0, h = peak > 0 ? Math.max(v > 0 ? 4 : 1.5, (v / peak) * 100) : 1.5
    return `<i class="${v === 0 ? 'z' : ''}${peak > 0 && v === peak && v > 0 ? ' pk' : ''}" style="height:${h.toFixed(1)}%" data-bh="${p.value != null ? esc(fmt(p.value)) : ''}" data-bd="${esc(fmtDayFull(p.day))}"></i>`
  }).join('')}</div>`
}
function spark(points, fmt) {
  const W = 300, Hh = 100, vals = points.map((p) => p.value).filter((v) => v != null)
  if (vals.length < 2) return '<div class="bxthin">not enough readings to draw</div>'
  const hi = Math.max(...vals), lo = Math.min(...vals), span = hi - lo || 1
  const x = (i) => (points.length === 1 ? W / 2 : (i / (points.length - 1)) * W), y = (v) => 6 + (1 - (v - lo) / span) * (Hh - 12)
  let d = '', on = false; const drawn = []
  points.forEach((p, i) => { if (p.value == null) { on = false; return } d += `${on ? 'L' : 'M'} ${x(i).toFixed(1)} ${y(p.value).toFixed(1)} `; on = true; drawn.push(i) })
  const area = `${d} L ${x(drawn[drawn.length - 1]).toFixed(1)} ${Hh} L ${x(drawn[0]).toFixed(1)} ${Hh} Z`, id = 'bxf' + (++RID)
  return `<div class="bxspark"><svg viewBox="0 0 ${W} ${Hh}" preserveAspectRatio="none" aria-hidden="true"><defs><linearGradient id="${id}" x1="0" y1="0" x2="0" y2="1"><stop offset="0%" stop-color="#fff" stop-opacity=".22"/><stop offset="100%" stop-color="#fff" stop-opacity="0"/></linearGradient></defs><path d="${area}" fill="url(#${id})"/><path class="ln" d="${d}" vector-effect="non-scaling-stroke"/></svg><i class="bxdot" hidden></i><div class="bxhits">${points.map((p, i) => `<span data-bh="${p.value != null ? esc(fmt(p.value)) : ''}" data-bd="${esc(fmtDayFull(p.day))}"${p.value != null ? ` data-x="${(x(i) / W * 100).toFixed(2)}" data-y="${(y(p.value) / Hh * 100).toFixed(2)}"` : ''}></span>`).join('')}</div></div>`
}
function metricCard(o) {
  const { label, basis, span, points, chart, fmt, unit = '', foot = null, headline = null, i = 0 } = o
  const vals = points.map((p) => p.value).filter((v) => v != null), peak = vals.length ? Math.max(...vals) : 0
  const summary = basis === 'total' ? vals.reduce((a, v) => a + v, 0) : basis === 'average' ? (vals.length ? vals.reduce((a, v) => a + v, 0) / vals.length : null) : points.reduce((a, p) => (p.value != null ? p.value : a), null)
  const lastDay = points.reduce((a, p) => (p.value != null ? p.day : a), null)
  const word = basis === 'total' ? `${span}-day total` : basis === 'average' ? `${span}-day average` : 'latest reading'
  const value = headline ? headline.value : summary != null && vals.length ? fmt(summary) : null
  const note = headline ? headline.note : summary != null && vals.length ? word : 'no readings in this range'
  const mid = foot != null ? foot : lastDay && lastDay !== points[points.length - 1].day ? `<span class="bxlast">last read ${esc(fmtDay(lastDay))}</span>` : '<span></span>'
  return `<article class="card g bxc${vals.length ? '' : ' empty'}" data-bc style="--i:${i}">
 <header><span class="bxl">${esc(label)}</span>${vals.length ? `<span class="bxp">${esc(fmt(peak))} high</span>` : ''}</header>
 <div class="bxr"><b class="num${value == null ? ' q' : ''}" data-r0="${esc(value == null ? 'None' : value)}">${esc(value == null ? 'None' : value)}</b>${value != null && unit ? `<em>${esc(unit)}</em>` : ''}</div>
 <p class="bxn" data-n0="${esc(note)}">${esc(note)}</p>
 <div class="bxch">${vals.length === 0 ? '<div class="bxthin">nothing recorded in this range</div>' : chart === 'bar' ? bars(points, peak, fmt) : spark(points, fmt)}</div>
 <footer><span>${esc(fmtDay(points[0].day))}</span>${mid}<span>${esc(fmtDay(points[points.length - 1].day))}</span></footer></article>`
}
function bodyCard(o) {
  const pts = series(H.days, o.metric, o.span), from = dayRange(o.span)[0]
  const inRange = H.days.filter((d) => d.day >= from && d[o.metric] != null), last = lastReading(H.days, o.metric)
  const foot = !inRange.length && last ? `<span class="bxlast old">last ${esc(o.fmt(last.value))} on ${esc(fmtDay(last.day))}</span>` : null
  return metricCard({ ...o, points: pts, foot })
}
function sessionRow(d, hardest) {
  const effort = hardest > 0 ? Math.min(1, d.load / hardest) : 0, many = d.parts > 1, open = many && !!H.open[d.day]
  const top = Math.max(...d.items.map((p) => p.icu_training_load ?? (p.moving_time ? p.moving_time / 60 : 0)), 1)
  const inner = `<span class="bxd"><b>${at12(d.day).getDate()}</b><small>${esc(fmtWd(d.day))}</small></span>
  <span class="bxmid"><b>${esc(d.title)}</b><span class="bxmeta"><span class="bxtype">${esc(prettyType(d.type))}</span>${d.load > 0 && d.load === hardest ? '<span class="bxbest">hardest of the range</span>' : ''}</span>
  <span class="bxshape" aria-hidden="true">${d.items.map((s) => { const v = s.icu_training_load ?? (s.moving_time ? s.moving_time / 60 : 0); return `<i style="height:${Math.max(10, (v / top) * 100).toFixed(0)}%"></i>` }).join('')}</span></span>
  <span class="bxst"><span><b>${fmtHm(d.minutes)}</b><small>moving</small></span>${d.avgHr != null ? `<span><b>${d.avgHr}</b><small>avg bpm</small></span>` : ''}${d.maxHr != null ? `<span><b>${d.maxHr}</b><small>peak bpm</small></span>` : ''}<span><b>${en(d.calories)}</b><small>kcal</small></span></span>
  <span class="bxef"><b class="num">${d.load}</b><span class="jm"><i style="width:${Math.round(effort * 100)}%"></i></span><small>effort</small></span>
  ${many ? `<span class="bxmore"><b>${d.parts}</b>${X.I('down', 15)}</span>` : '<span></span>'}`
  const parts = open ? `<ul class="bxparts">${d.items.map((s) => {
    const a = s.start_date_local || s.start_date, w = a ? new Date(String(a).replace(' ', 'T')) : null
    const time = w && !Number.isNaN(w.getTime()) ? w.toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' }) : ''
    return `<li><span class="t">${esc(time)}</span><span class="n">${esc(s.name || prettyType(s.type) || 'Session')}</span><span class="v">${s.moving_time ? `<b>${Math.round(s.moving_time / 60)}m</b>` : ''}${s.average_heartrate ? `<b>${Math.round(s.average_heartrate)}<small>bpm</small></b>` : ''}${s.calories ? `<b>${Math.round(s.calories)}<small>kcal</small></b>` : ''}${s.icu_training_load ? `<b class="e">${Math.round(s.icu_training_load)}<small>effort</small></b>` : ''}</span></li>`
  }).join('')}</ul>` : ''
  return `<li class="bxday${open ? ' open' : ''}" data-k="hs${d.day}">${many ? `<button class="bxrow press" data-act="x_body_hday" data-v="${d.day}" aria-expanded="${open}" aria-label="${esc(d.title)}, ${d.parts} sessions. ${open ? 'Hide' : 'Show'} them">${inner}</button>` : `<div class="bxrow flat">${inner}</div>`}${parts}</li>`
}
function bodySection(full) {
  loadHealth(false)
  const span = X.S.x_body_span || 7, busy = H.sync.phase === 'asking' || H.sync.phase === 'running' || G.busy
  const ok = H.st === 'ok', days = ok ? H.days : [], sessions = ok ? H.sessions : []
  const all = rollUpByDay(sessions), nowDays = all.filter((r) => daysSince(r.day) < span)
  const last = nowDays[0] || all[0] || null
  const restingHr = lastReading(days, 'resting_hr')
  const seg = `<div class="seg g bxseg" data-seg role="tablist" aria-label="Range">${SPANS.map(([k, l]) => `<button class="press" role="tab" data-act="x_body_span" data-v="${k}" aria-pressed="${span === k}">${l}</button>`).join('')}<i class="lens g"></i></div>`
  const lead = last ? `Last session ${esc(fmtDay(last.day))}, <span class="age ${freshness(daysSince(last.day))}">${esc(ageText(last.day))}</span>` : ok ? 'No sessions on record.' : ''
  const head = `<section class="card g bxhead" style="--i:1"><span class="bxpulse${!H.lastRun || Date.now() - Date.parse(H.lastRun.ran_at) > 12 * 3600e3 ? ' still' : ''}" style="--bpm:${restingHr ? restingHr.value : 60}" aria-hidden="true"><i></i></span><p class="bxsince">${lead || (H.st === 'loading' || H.st === 'idle' ? 'Reading the watch' : 'The watch')}${H.lastRun ? `<small>Synced ${esc(agoFrom(H.lastRun.ran_at))}${H.lastRun.ok === false ? ', the last run failed' : ''}</small>` : ''}</p>${seg}<button class="pill m press bxsync" data-act="x_body_sync" ${busy ? 'disabled' : ''} title="Fetch everything new from Intervals.icu and Hevy">${X.I('sync', 15)}${busy ? 'Syncing' : 'Sync'}</button></section>`
  const sp = H.sync
  const line = sp.phase !== 'idle' ? `<p class="bxline ${sp.phase}"><span>${esc(sp.phase === 'asking' ? 'Asking the worker to run' : sp.phase === 'running' ? 'Running. It usually lands within a minute.' : sp.msg)}</span>${sp.phase === 'done' || sp.phase === 'failed' ? `<button class="ibs press" data-act="x_body_syncx" aria-label="Dismiss">${X.I('x', 14)}</button>` : ''}</p>` : ''
  let body = ''
  if (H.st === 'idle' || H.st === 'loading') body = '<p class="bxempty">Reading the watch</p>'
  else if (H.st === 'signed-out') body = '<p class="bxempty">Not signed in on this device.</p>'
  else if (H.st === 'empty') body = '<p class="bxempty">Nothing has synced from Intervals.icu yet.</p>'
  else if (H.st === 'error') body = `<p class="bxempty">${esc(H.err)} <button class="pill m press" data-act="x_body_retry">Try again</button></p>`
  else {
    const fr = dayRange(span), byS = new Map(all.map((d) => [d.day, d]))
    const sser = (k) => fr.map((day) => ({ day, value: byS.get(day) ? byS.get(day)[k] : 0 }))
    const peakCtl = days.reduce((m, d) => (d.ctl != null && d.ctl > m ? d.ctl : m), 0), fit = lastReading(days, 'ctl')
    const hardest = Math.max(0, ...nowDays.map((d) => d.load))
    const cards = [
      metricCard({ label: 'Fitness', basis: 'latest', span, points: series(days, 'ctl', span), chart: 'line', fmt: (v) => v.toFixed(1), headline: fit ? { value: fit.value.toFixed(1), note: peakCtl ? `${Math.round(fit.value / peakCtl * 100)}% of your ${peakCtl.toFixed(1)} peak, ${fmtDay(fit.day)}` : 'latest reading' } : null }),
      metricCard({ label: 'Effort', basis: 'total', span, points: sser('load'), chart: 'bar', fmt: (v) => en(v), foot: `<span class="bxlast">${nowDays.length} of ${span} days trained</span>` }),
      bodyCard({ metric: 'sleep_secs', label: 'Sleep', span, basis: 'average', chart: 'bar', fmt: (v) => `${(v / 3600).toFixed(1)}h` }),
      bodyCard({ metric: 'steps', label: 'Steps', span, basis: 'average', chart: 'bar', fmt: (v) => en(v) }),
      bodyCard({ metric: 'resting_hr', label: 'Resting heart rate', span, basis: 'latest', chart: 'line', fmt: (v) => String(Math.round(v)), unit: 'bpm' }),
      bodyCard({ metric: 'weight', label: 'Weight', span, basis: 'latest', chart: 'line', fmt: (v) => v.toFixed(1), unit: 'kg' }),
      ...(full ? [metricCard({ label: 'Moving time', basis: 'total', span, points: sser('minutes'), chart: 'bar', fmt: (v) => fmtHm(Math.round(v)) }), metricCard({ label: 'Calories', basis: 'total', span, points: sser('calories'), chart: 'bar', fmt: (v) => en(v), unit: 'kcal' })] : []),
    ]
    body = `<div class="bxcards">${cards.map((c, i) => c.replace('style="--i:0"', `style="--i:${i + 2}"`)).join('')}</div>
    <section class="card g bxsess"><div class="bxsh"><h3>Sessions</h3><small>${nowDays.length} ${nowDays.length === 1 ? 'day' : 'days'} in this range</small></div>${nowDays.length ? `<ul class="bxdays">${nowDays.map((d) => sessionRow(d, hardest)).join('')}</ul>` : '<p class="bxempty flat">Nothing logged in this range.</p>'}</section>`
  }
  return head + line + body
}
async function syncBody() {
  if (H.sync.phase === 'asking' || H.sync.phase === 'running') return
  if (!real()) { H.sync = { phase: 'failed', msg: 'Sign in on this device to sync. This is demo data.' }; X.render(); return }
  H.sync = { phase: 'asking', msg: '' }; X.render()
  /* V1 (2026-09-18): one sync covers both training sources, Hevy alongside Intervals */
  if (hevyKey()) syncHevy(true)
  setTimeout(() => { if (H.sync.phase === 'asking') { H.sync.phase = 'running'; X.render() } }, 1200)
  const r = await core.op('sync_health', {}, { server: true })
  if (!r.ok) { H.sync = { phase: 'failed', msg: r.text || 'Could not reach the sync worker.' }; X.render(); return }
  let j = null; try { j = JSON.parse(r.text) } catch { }
  const run = await readLastRun()
  if (run && run.ok === false) H.sync = { phase: 'failed', msg: String(run.error || 'The worker ran and reported a failure.').trim() }
  else if (j && j.synced) H.sync = { phase: 'done', msg: `Synced ${j.wellnessRows ?? (run && run.wellness_rows) ?? 0} days and ${j.activityRows ?? (run && run.activity_rows) ?? 0} sessions.` }
  else H.sync = { phase: 'done', msg: r.text }
  loadHealth(true)
}

/* ======================================================================= *
 * GYM: Hevy, read live (hevy.ts, gymcalc.ts, connector get_gym)
 * ======================================================================= */
const G = { st: 'idle', h: null, raw: null, src: '', err: '', busy: false, said: '', open: {}, more: false }
const hevyKey = () => { try { return (localStorage.getItem('mc-hevy-key') || '').trim() } catch { return '' } }
const lsGet = (k, d) => { try { const v = localStorage.getItem(k); return v ? JSON.parse(v) : d } catch { return d } }
const lsSet = (k, v) => { try { localStorage.setItem(k, typeof v === 'string' ? v : JSON.stringify(v)) } catch { } }
async function hevyPage(key, page) {
  const r = await fetch(`https://api.hevyapp.com/v1/workouts?pageSize=10&page=${page}`, { headers: { 'api-key': key } })
  if (r.status === 401 || r.status === 403) throw new Error('Hevy refused the key saved on this device')
  if (r.status === 429) throw new Error('Hevy is rate limiting, try in a minute')
  if (!r.ok) throw new Error(`Hevy could not be read (${r.status})`)
  const j = await r.json(); return { workouts: Array.isArray(j && j.workouts) ? j.workouts : [], pages: Number(j && j.page_count) || 1 }
}
async function hevyAll(key) {
  const first = await hevyPage(key, 1), last = Math.min(60, first.pages), out = [...first.workouts]
  for (let p = 2; p <= last; p += 6) { const b = await Promise.all(Array.from({ length: Math.min(6, last - p + 1) }, (_, k) => hevyPage(key, p + k))); for (const x of b) out.push(...x.workouts) }
  return out
}
/* Stairmaster floors per day since a day, for the Quarter page. Hevy keeps floors in custom_metric. null = not known */
const FL = { from: '', days: null, at: 0, busy: false, err: '' }
const pragueDay = (iso) => new Intl.DateTimeFormat('sv-SE', { timeZone: 'Europe/Prague' }).format(new Date(iso))
const floorsOf = (ws) => { const by = {}; for (const w of ws) for (const e of w.exercises || []) if (/stair|floors/i.test(e.title || '')) for (const s of e.sets || []) { const n = Number(s.custom_metric) || 0; if (n) { const d = pragueDay(w.start_time); by[d] = (by[d] || 0) + n } } return by }
export const floorStore = {
  get(from) {
    if (!X) return { days: null, at: 0, err: '' }
    if (!real()) { loadHevy(); return { days: floorsOf(G.raw || []), at: Date.now(), err: '' } }
    if (!hevyKey()) return { days: null, at: 0, err: 'nokey' }
    if (!FL.busy && !FL.err && (!FL.days || from < FL.from)) this.reload(from)
    return { days: FL.days && FL.from <= from ? FL.days : null, at: FL.at, err: FL.err }
  },
  async reload(from) {
    if (!real() || !hevyKey() || FL.busy || !from) return
    if (FL.from && FL.from < from) from = FL.from
    FL.busy = true; FL.err = ''
    try {
      const out = []
      for (let p = 1; p <= 40; p++) { const r = await hevyPage(hevyKey(), p); out.push(...r.workouts); const last = r.workouts[r.workouts.length - 1]; if (p >= r.pages || !last || pragueDay(last.start_time) < from) break }
      Object.assign(FL, { from, days: floorsOf(out), at: Date.now() })
    } catch (e) { FL.err = String((e && e.message) || e) }
    FL.busy = false; X.render()
  },
}
function parsed() {
  if (!core.ready) return null
  const ch = moneyStore.map('challenges')
  if (G.raw && (!G.h || G.ch !== JSON.stringify(ch))) { G.ch = JSON.stringify(ch); G.h = core.M.ops_body.parseHevy(G.raw, core.M.ops_challenges.challengeOnly(ch || {})) }
  return G.h
}
/* What V1 last cached on this device, shown until the live read lands (no titles, no stair days). */
function fromCache() {
  const history = lsGet('mc-hevy-exercises', null), stats = lsGet('mc-hevy-stats', null)
  if (!history || !stats) return null
  return { days: Object.keys(stats), stairDays: lsGet('mc-hevy-stair-days', []), stats, history, workouts: [] }
}
function loadHevy(force) {
  const mode = real() ? 'r' : 'd'; if (G.mode !== mode) { Object.assign(G, { mode, st: 'idle', h: null, raw: null, src: '', err: '', said: '', open: {} }) }
  if (!real()) { if (!G.raw) { G.raw = demoHevy(); G.st = 'ok'; G.src = 'demo' } return }
  const key = hevyKey()
  if (!key) { G.st = 'nokey'; return }
  if (G.st === 'loading' || (G.st === 'ok' && !force)) return
  if (!G.h) { const c = fromCache(); if (c) { G.h = c; G.src = 'cache' } }
  G.st = 'loading'; G.err = ''
  hevyAll(key).then((ws) => {
    G.raw = ws; G.h = null; G.src = 'live'; G.st = 'ok'
    const h = parsed()
    /* keep V1's per-device cache in step, same shapes it writes */
    if (h) { lsSet('mc-hevy-exercises', h.history); lsSet('mc-hevy-stats', h.stats); lsSet('mc-hevy-stair-days', h.stairDays) }
  }).catch((e) => { G.st = G.h ? 'ok' : 'error'; G.err = String((e && e.message) || e) }).then(() => X.render())
}
function gymDays(h, limit) {
  const titles = {}
  for (const w of h.workouts || []) if (w.title) (titles[w.day] ||= []).push(w.title)
  return Object.entries(h.stats).map(([day, st]) => {
    const exercises = Object.entries(h.history).map(([name, rows]) => ({ name, row: rows.find((r) => r.day === day) })).filter((x) => x.row)
      .map((x) => ({ name: x.name, weight: x.row.weight, reps: x.row.reps, e1rm: x.row.e1rm, repTotal: x.row.repTotal, isPR: x.row.isPR }))
    return { day, minutes: st.minutes, volumeKg: st.volumeKg, exercises, prCount: exercises.filter((e) => e.isPR).length, title: titles[day] ? [...new Set(titles[day])].join(', ') : '' }
  }).sort((a, b) => b.day.localeCompare(a.day)).slice(0, limit)
}
function goalCards(b, h) {
  const live = core.M.ops_body.gymGoalsLive(b, h || core.M.ops_body.parseHevy([]))
  const rows = (b.gymGoals || [])
  if (!rows.length) return `<p class="bxempty flat">No gym goals yet. Add one and it reads its number from Hevy.</p>`
  return `<div class="gycards">${live.map((g, i) => {
    const raw = rows.find((x) => x.id === g.id) || {}, noT = !(g.goal > 0), fromHevy = g.metric !== 'manual'
    const cur = g.current == null ? 'None' : num1(g.current)
    const waiting = fromHevy && g.metric !== 'sessions' && !h
    return `<article class="card g gyc" style="--i:${i + 2}" data-k="gg${esc(g.id)}"><header><span class="bxl">${esc(g.name)}</span><button class="ibs press" data-act="x_body_gedit" data-v="${esc(g.id)}" aria-label="Edit ${esc(g.name)}">${X.I('edit', 15)}</button></header>
    <div class="bxr"><b class="num${g.current == null ? ' q' : ''}">${waiting ? '...' : esc(cur)}</b><em>of ${noT ? 'no target set' : `${esc(num1(g.goal))} ${esc(g.unit)}`}</em></div>
    ${noT ? '' : `<span class="jm gybar"><i style="width:${g.pct}%"></i></span>`}
    <p class="bxn">${esc(g.status && !waiting ? g.status : fromHevy ? (g.metric === 'sessions' ? 'every Hevy day counts' : `best ${g.metric === 'e1rm' ? 'e1RM' : 'session rep total'}, ${raw.exerciseName || ''}`) : 'kept by hand')}${g.lowerIsBetter ? ', lower is better' : ''}</p>
    ${raw.note ? `<p class="gynote">${esc(raw.note)}</p>` : ''}</article>`
  }).join('')}</div>`
}
function gymDayRow(d, hardest) {
  const eff = hardest > 0 ? Math.min(1, d.volumeKg / hardest) : 0, many = d.exercises.length > 1, open = many && !!G.open[d.day]
  const title = d.title || (d.exercises.length === 1 ? d.exercises[0].name : d.exercises.length ? `${d.exercises.length} exercises` : 'Workout')
  const inner = `<span class="bxd"><b>${at12(d.day).getDate()}</b><small>${esc(fmtWd(d.day))}</small></span>
  <span class="bxmid"><b>${esc(title)}</b><span class="bxmeta">${d.title && d.exercises.length ? `<span class="bxtype">${plural(d.exercises.length, 'exercise', 'exercises')}</span>` : ''}${d.prCount ? `<span class="bxbest">${d.prCount} ${d.prCount === 1 ? 'PR' : 'PRs'} hit</span>` : ''}</span></span>
  <span class="bxst"><span><b>${en(d.volumeKg)}</b><small>kg lifted</small></span>${d.minutes ? `<span><b>${fmtHm(d.minutes)}</b><small>long</small></span>` : ''}</span>
  <span class="bxef"><b class="num">${Math.round(eff * 100)}</b><span class="jm"><i style="width:${Math.round(eff * 100)}%"></i></span><small>% of hardest</small></span>
  ${many ? `<span class="bxmore"><b>${d.exercises.length}</b>${X.I('down', 15)}</span>` : '<span></span>'}`
  const parts = open ? `<ul class="bxparts gy">${d.exercises.map((e) => `<li><span class="n">${esc(e.name)}</span><span class="v"><b>${esc(num1(e.weight))}<small>kg</small></b><b>${e.reps}<small>reps</small></b><b>${Math.round(e.e1rm)}<small>e1RM</small></b>${e.isPR ? '<b class="e">PR</b>' : ''}</span></li>`).join('')}</ul>` : ''
  return `<li class="bxday${open ? ' open' : ''}" data-k="gd${d.day}">${many ? `<button class="bxrow press" data-act="x_body_gday" data-v="${d.day}" aria-expanded="${open}">${inner}</button>` : `<div class="bxrow flat">${inner}</div>`}${parts}</li>`
}
function gymSection(full) {
  loadHevy(false)
  if (!core.ready) return '<p class="bxempty">Loading</p>'
  const b = core.blob(), h = parsed(), lastSync = Number(lsGet('mc-hevy-last-sync', 0)) || 0
  const n = h ? Object.keys(h.stats).length : 0
  const status = G.st === 'nokey' ? 'Add your Hevy key in Settings to fill this.' : G.st === 'error' && !h ? `Hevy could not be read: ${G.err}` : !h ? 'Reading Hevy' : `${plural(n, 'session', 'sessions')} on record from Hevy`
  const sub = G.busy ? 'Syncing' : G.said || (G.src === 'demo' ? 'demo workouts' : lastSync ? `synced ${agoFrom(new Date(lastSync).toISOString())}` : G.src === 'live' ? 'read live just now' : G.src === 'cache' ? 'last synced copy on this device, reading Hevy' : '')
  const head = `<section class="card g bxhead gyhead" style="--i:1"><p class="bxsince">${esc(status)}${sub ? `<small>${esc(sub)}${G.err && h ? `, ${esc(G.err)}` : ''}</small>` : ''}</p><button class="pill m press" data-act="x_body_gnew">${X.I('plus', 15)}Add goal</button><button class="pill m press bxsync" data-act="x_body_hevy" ${G.busy ? 'disabled' : ''} title="Pull workouts from Hevy and tick the Workout habit">${X.I('sync', 15)}${G.busy ? 'Syncing' : 'Sync Hevy'}</button></section>`
  let rest = ''
  if (h) {
    const list = gymDays(h, G.more ? 120 : 20), hardest = Math.max(0, ...list.map((d) => d.volumeKg))
    const cut = addDays(todayKey(), -30)
    const prs = Object.entries(h.history).flatMap(([name, rows]) => rows.filter((x) => x.isPR && x.day >= cut).map((x) => ({ day: x.day, name, e1rm: x.e1rm, set: `${num1(x.weight)} kg x ${x.reps}` }))).sort((a, c) => c.day.localeCompare(a.day))
    const prCard = `<section class="card g gyprs"><div class="bxsh"><h3>Records</h3><small>new all-time e1RM, last 30 days</small></div>${prs.length ? `<ul class="gypr">${prs.slice(0, 8).map((p) => `<li><span class="d">${esc(fmtDay(p.day))}</span><span class="n">${esc(p.name)}</span><span class="s">${esc(p.set)}</span><b class="num">${Math.round(p.e1rm)}<small>kg e1RM</small></b></li>`).join('')}</ul>` : '<p class="bxempty flat">No new record in the last 30 days.</p>'}</section>`
    const total = Object.keys(h.stats).length
    const sess = `<section class="card g bxsess"><div class="bxsh"><h3>Workouts</h3><small>${total} logged</small></div>${list.length ? `<ul class="bxdays">${list.map((d) => gymDayRow(d, hardest)).join('')}</ul>${total > list.length || G.more ? `<button class="pill m press gymore" data-act="x_body_gmore">${G.more ? 'Show fewer' : `Show more`}</button>` : ''}` : '<p class="bxempty flat">Nothing logged in Hevy yet.</p>'}</section>`
    rest = prCard + sess
  }
  return head + goalCards(b, h) + rest
}
async function syncHevy(quiet) {
  if (G.busy) return
  if (!real()) { G.said = 'Demo data. Sign in to sync Hevy.'; X.render(); return }
  if (!hevyKey()) { G.said = 'Add your Hevy key in Settings'; X.render(); return }
  G.busy = true; G.said = ''; X.render()
  const before = (core.blob().habitLog || []).length
  const r = await core.op('sync_hevy', {})
  G.busy = false
  if (r.ok) {
    lsSet('mc-hevy-last-sync', String(Date.now()))
    const added = Math.max(0, (core.blob().habitLog || []).length - before)
    loadHevy(true)
    const days = parsed() ? parsed().days.length : null
    G.said = `${days != null ? plural(days, 'day', 'days') + ' from Hevy, ' : ''}${added ? plural(added, 'day', 'days') + ' newly ticked' : 'habit already up to date'}`
  } else G.said = /refused/.test(r.text) ? 'Hevy refused that key' : /too many/.test(r.text) ? 'Hevy is rate limiting, try in a minute' : /no habit named|There is no habit/.test(r.text) ? 'No habit named Workout / Gym / Fitness' : r.text
  X.render()
  if (!quiet && !r.ok) X.toast(G.said)
}

/* ---- the goal sheet: add, edit, delete through the connector ops ---- */
let SH = null
const METRICS = [['e1rm', 'Best e1RM'], ['repTotal', 'Rep total'], ['sessions', 'Sessions'], ['manual', 'By hand']]
function openGoal(id) {
  const b = core.blob(), g = id ? (b.gymGoals || []).find((x) => x.id === id) : null
  if (id && !g) return
  SH = { id: g ? g.id : null, arm: false, list: false, f: g ? { name: g.name, metric: g.metric || 'manual', exercise: g.exerciseName || '', goal: String(g.goal ?? ''), unit: g.unit || '', current: g.current == null ? '' : String(g.current), lower: !!g.lowerIsBetter, note: g.note || '' } : { name: '', metric: 'e1rm', exercise: '', goal: '', unit: 'kg', current: '', lower: false, note: '' } }
}
function readSheet() { if (!SH) return; document.querySelectorAll('.bsh [data-f]').forEach((el) => { SH.f[el.dataset.f] = el.value }) }
function exerciseNames() { const h = parsed(); return h ? Object.keys(h.history).sort() : [] }
function sheetHtml() {
  if (!SH) return ''
  const f = SH.f, isNew = !SH.id, needEx = f.metric === 'e1rm' || f.metric === 'repTotal'
  const inp = (n, l, ph = '', mode = '') => `<label>${l}<input data-f="${n}" value="${esc(f[n])}" placeholder="${esc(ph)}" autocomplete="off"${mode ? ` inputmode="${mode}"` : ''}></label>`
  const q = f.exercise.trim().toLowerCase(), names = exerciseNames().filter((n) => !q || n.toLowerCase().includes(q)).slice(0, 8)
  const ex = needEx ? `<div class="bsel"><label>Hevy exercise<input data-f="exercise" value="${esc(f.exercise)}" placeholder="Exact Hevy title" autocomplete="off" role="combobox" aria-expanded="${SH.list && names.length > 0}" aria-controls="bxexl"></label>${SH.list && names.length ? `<div class="bopts g" id="bxexl" role="listbox">${names.map((n) => `<button type="button" role="option" class="press" data-act="x_body_gex" data-v="${esc(n)}" aria-selected="${n === f.exercise}">${esc(n)}</button>`).join('')}</div>` : ''}</div>` : ''
  const body = `${inp('name', 'Name', 'Bench e1RM')}<div class="plbl">Measured by</div><div class="pchs">${METRICS.map(([k, l]) => `<button type="button" class="pill ${f.metric === k ? 'w' : 'm'} press" data-act="x_body_gmetric" data-v="${k}" aria-pressed="${f.metric === k}">${l}</button>`).join('')}</div>${ex}
  <div class="bsh2">${inp('goal', 'Target', '100', 'decimal')}${inp('unit', 'Unit', 'kg')}</div>${f.metric === 'manual' ? inp('current', 'Where you are now', '', 'decimal') : ''}
  <div class="pchs"><button type="button" class="pill ${f.lower ? 'w' : 'm'} press" data-act="x_body_glower" aria-pressed="${f.lower}">Lower is better</button></div>
  ${inp('note', 'Note', 'Optional')}
  <div class="pchs" style="margin-top:6px"><button class="pill w press" data-act="x_body_gsave">${isNew ? 'Add goal' : 'Save'}</button><button class="pill m press" data-act="x_body_gclose">Cancel</button>${isNew ? '' : `<button class="pill m press bdel${SH.arm ? ' arm' : ''}" data-act="x_body_gdel">${X.I('trash', 15)}${SH.arm ? 'Tap again to delete' : 'Delete'}</button>`}</div>`
  return `<div class="bsh-bg"><div class="bsh g" role="dialog" aria-label="${isNew ? 'New gym goal' : 'Edit gym goal'}"><div class="pd"><div class="t"><h2>${isNew ? 'New gym goal' : 'Edit gym goal'}</h2><small>${needEx ? 'Read live from your Hevy sets' : f.metric === 'sessions' ? 'Counts every day you trained in Hevy' : 'A number you keep yourself'}</small></div><button class="x press" data-act="x_body_gclose" aria-label="Close">${X.I('x', 16)}</button></div><div class="pform">${body}</div></div></div>`
}
const numOf = (s) => { const n = Number(String(s).replace(',', '.').trim()); return String(s).trim() !== '' && Number.isFinite(n) ? n : null }
async function saveGoal() {
  readSheet(); if (!SH) return
  const f = SH.f, b = core.blob(), g = SH.id ? (b.gymGoals || []).find((x) => x.id === SH.id) : null
  const goal = numOf(f.goal), cur = numOf(f.current), needEx = f.metric === 'e1rm' || f.metric === 'repTotal'
  if (!f.name.trim()) return X.toast('Give the goal a name')
  if (goal == null || goal < 0) return X.toast('Enter a target number')
  if (!f.unit.trim()) return X.toast('Enter a unit, like kg or reps')
  if (needEx && !f.exercise.trim()) return X.toast('Pick the Hevy exercise it reads')
  if (f.metric === 'manual' && f.current.trim() && cur == null) return X.toast('Where you are now must be a number')
  let r
  if (!g) {
    r = await core.op('add_gym_goal', { name: f.name.trim(), goal, unit: f.unit.trim(), metric: f.metric, ...(needEx ? { exercise: f.exercise.trim() } : {}), ...(f.lower ? { lower_is_better: true } : {}) })
    if (!r.ok) return X.toast(r.text)
    const made = (core.blob().gymGoals || []).find((x) => String(x.name).trim().toLowerCase() === f.name.trim().toLowerCase())
    const extra = {}; if (f.metric === 'manual' && cur != null) extra.current = cur; if (f.note.trim()) extra.note = f.note.trim()
    if (made && Object.keys(extra).length) { const r2 = await core.op('edit_gym_goal', { id: made.id, ...extra }); if (!r2.ok) return }
    X.toast('Goal added')
  } else {
    const p = {}
    if (f.name.trim() !== g.name) p.new_name = f.name.trim()
    if (goal !== g.goal) p.goal = goal
    if (f.unit.trim() !== g.unit) p.unit = f.unit.trim()
    if (f.metric !== (g.metric || 'manual')) p.metric = f.metric
    if (needEx && f.exercise.trim() !== (g.exerciseName || '')) p.exercise = f.exercise.trim()
    if (f.metric === 'manual' && cur != null && cur !== g.current) p.current = cur
    if (f.lower !== !!g.lowerIsBetter) p.lower_is_better = f.lower
    if (f.note.trim() !== (g.note || '')) p.note = f.note.trim() ? f.note.trim() : null
    if (!Object.keys(p).length) { SH = null; X.render(); return }
    r = await core.op('edit_gym_goal', { id: g.id, ...p })
    if (!r.ok) return
    X.toast('Saved')
  }
  SH = null; X.render()
}
async function delGoal() {
  if (!SH || !SH.id) return
  if (!SH.arm) { SH.arm = true; X.render(); return }
  const id = SH.id; SH = null
  const r = await core.op('delete_gym_goal', { id })
  X.render(); if (r.ok) X.toast('Goal removed')
}

/* ======================================================================= *
 * LONGEVITY (longevity.tsx), computed from the row with the connector helpers
 * ======================================================================= */
const WEEKS = 26
const DAY_FULL = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday']
const DAY_PLURAL = ['Mondays', 'Tuesdays', 'Wednesdays', 'Thursdays', 'Fridays', 'Saturdays', 'Sundays']
const DAY_SHORT = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun']
const RING_C = ['#fff', 'var(--acc)', 'rgba(255,255,255,.5)']
function longModel(b) {
  const Gr = core.M.ops_growth, Go = core.M.ops_goals, today = todayKey()
  const habits = b.habits || [], habitLog = b.habitLog || [], routines = b.routines || [], routineLog = b.routineLog || [], stepTicks = b.stepTicks || [], goals = b.goals || [], slips = b.slips || [], focus = b.focusSessions || []
  const mon = addDays(today, -dowOf(today)), sun = addDays(mon, 6)
  const live = habits.filter((h) => !h.archivedAt)
  const folderIds = new Set(routines.filter((r) => r.habitId).map((r) => r.habitId))
  const keptBy = new Map()
  for (const t of habitLog) { let s = keptBy.get(t.habitId); if (!s) { s = new Set(); keptBy.set(t.habitId, s) } s.add(t.day) }
  const kept = (h, d) => !!(keptBy.get(h.id) && keptBy.get(h.id).has(d))
  const first = new Map()
  const firstTick = (h) => { if (first.has(h.id)) return first.get(h.id); const s = keptBy.get(h.id); const f = s && s.size ? [...s].sort()[0] : today; const v = h.startedOn && h.startedOn < f ? h.startedOn : f; first.set(h.id, v); return v }
  const daily = live.filter((h) => h.kind !== 'break' && !h.paused && !folderIds.has(h.id) && !h.optional && (h.frequency === undefined || h.frequency === 'daily' || h.frequency === 'weekdays'))
  const quits = live.filter((h) => h.kind === 'break')
  const expects = (h, d) => d >= firstTick(h) && (h.frequency !== 'weekdays' || dowOf(d) < 5)
  const weekKept = (h) => new Set(habitLog.filter((t) => t.habitId === h.id && t.day >= mon && t.day <= sun).map((t) => t.day)).size
  const focusH = live.filter((h) => h.auto && h.auto.from === 'focus').sort((a, c) => (c.dailyTargetMin ?? (c.auto && c.auto.minutes) ?? 0) - (a.dailyTargetMin ?? (a.auto && a.auto.minutes) ?? 0))[0]
  const gymH = live.find((h) => String(h.name || '').trim().toLowerCase() === 'workout / gym / fitness')
  const bedR = routines.find((r) => !r.archivedAt && r.habitId && /before bed/i.test(r.title || '')), bedH = bedR ? live.find((h) => h.id === bedR.habitId) : null
  const rings = []
  if (focusH) rings.push({ name: focusH.name, now: weekKept(focusH), target: 7, unit: 'days' })
  if (gymH) { const t = Gr.habitTarget(gymH); rings.push({ name: 'Train', now: weekKept(gymH), target: t === 7 ? 5 : Math.max(1, t), unit: 'days' }) }
  if (bedH && bedR) rings.push({ name: bedR.title, now: weekKept(bedH), target: 7, unit: 'nights' })
  rings.forEach((r, i) => { r.hue = RING_C[i % 3] })
  const dayInfo = {}
  for (let i = 0; i < WEEKS * 7; i++) { const d = addDays(today, -i); let k = 0, n = 0; for (const h of daily) { if (!expects(h, d)) continue; n++; if (kept(h, d)) k++ } dayInfo[d] = { kept: k, of: n } }
  const past = Object.entries(dayInfo).filter(([d, s]) => d < today && s.of >= 3)
  const perfectDays = past.filter(([, s]) => s.kept === s.of).length
  const avgKept = past.length ? past.reduce((a, [, s]) => a + s.kept / s.of, 0) / past.length : 0
  const todayInfo = dayInfo[today] || { kept: 0, of: 0 }
  const wdSum = [0, 0, 0, 0, 0, 0, 0], wdN = [0, 0, 0, 0, 0, 0, 0]
  for (const [d, s] of past) { wdSum[dowOf(d)] += s.kept / s.of; wdN[dowOf(d)]++ }
  const wd = wdSum.map((x, i) => (wdN[i] >= 2 ? x / wdN[i] : null))
  const known = wd.map((x, i) => ({ x, i })).filter((p) => p.x !== null)
  const weakest = known.length >= 4 ? known.reduce((a, c) => (c.x < a.x ? c : a)) : null
  const strongest = known.length >= 4 ? known.reduce((a, c) => (c.x > a.x ? c : a)) : null
  let strongWeeks = 0
  for (let w = 1; w <= WEEKS; w++) { let k = 0, n = 0; for (let i = 0; i < 7; i++) { const s = dayInfo[addDays(mon, -7 * w + i)]; if (s) { k += s.kept; n += s.of } } if (n >= 15 && k / n >= 0.8) strongWeeks++ }
  const streakRows = [
    ...daily.map((h) => ({ name: h.name, now: Gr.currentStreak(habitLog, h.id, today), best: Gr.bestStreak(habitLog, h.id), quit: false })),
    ...quits.map((h) => ({ name: h.name, now: Gr.daysClean(h, slips, today) ?? 0, best: Gr.bestCleanRun(h, slips, today), quit: true })),
  ].filter((s) => s.best >= 3).sort((a, c) => c.now - a.now).slice(0, 6)
  const nearRecord = streakRows.filter((s) => s.now > 0 && s.now < s.best).sort((a, c) => (a.best - a.now) - (c.best - c.now))[0]
  const atRecord = streakRows.filter((s) => s.now > 0 && s.now >= s.best)
  const days56 = []; for (let d = addDays(today, -56); d < today; d = addDays(d, 1)) days56.push(d)
  let keystone = null
  for (const Hb of daily) {
    const yes = days56.filter((d) => expects(Hb, d) && kept(Hb, d)), no = days56.filter((d) => expects(Hb, d) && !kept(Hb, d))
    if (yes.length < 10 || no.length < 10) continue
    const rows = []
    for (const O of daily) {
      if (O.id === Hb.id) continue
      const ey = yes.filter((d) => expects(O, d)), enn = no.filter((d) => expects(O, d))
      if (ey.length < 8 || enn.length < 8) continue
      rows.push({ name: O.name, a: ey.filter((d) => kept(O, d)).length / ey.length, b: enn.filter((d) => kept(O, d)).length / enn.length })
    }
    rows.sort((x, y) => (y.a - y.b) - (x.a - x.b))
    const top = rows.slice(0, 5); if (top.length < 2) continue
    const lift = top.reduce((a, r) => a + (r.a - r.b), 0) / top.length
    if (!keystone || lift > keystone.lift) keystone = { name: Hb.name, rows: top, lift, yes: yes.length, no: no.length }
  }
  const from84 = addDays(today, -84)
  const routineRows = routines.filter((r) => !r.archivedAt && (r.steps || []).length > 0).map((r) => {
    const steps = r.steps.map((st) => ({ title: st.title, n: new Set(stepTicks.filter((t) => t.routineId === r.id && t.stepId === st.id && t.day >= from84).map((t) => t.day)).size })).filter((s) => s.n > 0)
    const started = steps.length ? Math.max(...steps.map((s) => s.n)) : 0
    const finished = new Set(routineLog.filter((x) => x.routineId === r.id && x.day >= from84).map((x) => x.day)).size
    let cliffAt = -1, drop = 0
    for (let i = 1; i < steps.length; i++) { const d = steps[i - 1].n - steps[i].n; if (d > drop) { drop = d; cliffAt = i } }
    return { id: r.id, title: r.title, steps, started: Math.max(started, finished), finished, cliffAt, drop }
  }).filter((r) => r.started > 0)
  const leak = routineRows.filter((r) => r.started >= 8 && r.steps.length >= 3 && r.drop >= 3 && r.cliffAt > 0).sort((a, c) => c.drop / c.started - a.drop / a.started)[0] || null
  const rank = { behind: 0, drift: 1, on: 2, reached: 3 }
  const goalRows = goals.filter((g) => !g.closed).map((g) => {
    const tf = ['weekly', 'monthly', 'quarter', 'half'].includes(g.timeframe) ? g.timeframe : 'quarter'
    let range; try { range = Go.goalPeriodRange(tf, g.periodKey ?? Go.goalPeriodKey(tf, today)) } catch { range = Go.goalPeriodRange(tf, Go.goalPeriodKey(tf, today)) }
    const now = Go.goalNow(b, g, today)
    const a = new Date(range.from + 'T00:00:00').getTime(), c = new Date(range.to + 'T23:59:59').getTime()
    const elapsed = Math.max(0, Math.min(1, (Date.now() - a) / (c - a))), p = g.target > 0 ? Math.min(1, now / g.target) : 0
    const st = p >= 1 ? 'reached' : p >= elapsed - 0.06 ? 'on' : p >= elapsed - 0.25 ? 'drift' : 'behind'
    return { g, now, p, elapsed, st, daysLeft: Math.max(0, Math.ceil((c - Date.now()) / 86400000)) }
  }).sort((x, y) => rank[x.st] - rank[y.st])
  const goalsReached = goals.filter((g) => g.closed && g.closed.final >= g.target).length
  const h = parsed() || fromCache()
  let prsEver = 0, prs30 = 0; const cut30 = addDays(today, -30)
  if (h) for (const rows of Object.values(h.history)) for (const r of rows) if (r.isPR) { prsEver++; if (r.day >= cut30) prs30++ }
  const gymSessions = h ? Object.keys(h.stats).length : 0
  const focusHours = Math.floor(focus.reduce((a, s) => a + (s.minutes || 0), 0) / 60)
  const cut7 = addDays(today, -6), focusWeekMin = focus.filter((s) => s.day >= cut7).reduce((a, s) => a + (s.minutes || 0), 0)
  const allDays = new Set(); for (const s of keptBy.values()) for (const d of s) allDays.add(d)
  let perfectEver = 0
  for (const d of allDays) { if (d >= today) continue; let k = 0, of = 0; for (const hb of daily) { if (!expects(hb, d)) continue; of++; if (kept(hb, d)) k++ } if (of >= 3 && k === of) perfectEver++ }
  const bestHabit = daily.map((hb) => ({ name: hb.name, best: Gr.bestStreak(habitLog, hb.id) })).sort((a, c) => c.best - a.best)[0]
  const quitBests = quits.map((hb) => ({ name: hb.name, best: Gr.bestCleanRun(hb, slips, today), now: Gr.daysClean(hb, slips, today) ?? 0 }))
  return { today, todayIndex: dowOf(today), rings, dayInfo, perfectDays, avgKept, todayInfo, wd, weakest, strongest, strongWeeks, streakRows, nearRecord, atRecord, keystone, routineRows, leak, goalRows, goalsReached, prsEver, prs30, gymSessions, focusHours, focusWeekMin, routinesFinished: routineLog.length, perfectEver, bestHabit, quitBests, dailyCount: daily.length, hevy: !!h }
}
const lcard = (label, inner, i, cls = '', peak = '') => `<article class="card g bxc lvc ${cls}" style="--i:${i}"><header><span class="bxl">${esc(label)}</span>${peak ? `<span class="bxp">${esc(peak)}</span>` : ''}</header>${inner}</article>`
const stat = (label, value, unit, note, i) => lcard(label, `<div class="bxr"><b class="num${value === 0 ? ' q' : ''}">${esc(value.toLocaleString('en-GB'))}</b>${unit ? `<em>${esc(unit)}</em>` : ''}</div><p class="bxn">${esc(note)}</p>`, i)
function ringsSvg(rings) {
  const C = 100, W = 16, gap = 5
  return `<svg class="lvrings" viewBox="0 0 200 200" role="img" aria-label="This week's rings">${rings.map((r, i) => { const R = 90 - i * (W + gap), len = 2 * Math.PI * R, off = len * (1 - Math.min(1, r.now / r.target)); return `<circle cx="${C}" cy="${C}" r="${R}" fill="none" stroke="rgba(255,255,255,.1)" stroke-width="${W}"/><circle class="lvsweep" style="--len:${len.toFixed(1)};animation-delay:${120 + i * 110}ms" cx="${C}" cy="${C}" r="${R}" fill="none" stroke="${r.hue}" stroke-width="${W}" stroke-linecap="round" stroke-dasharray="${len.toFixed(1)}" stroke-dashoffset="${off.toFixed(1)}" transform="rotate(-90 ${C} ${C})"/>` }).join('')}</svg>`
}
const sh = (title, sub) => `<div class="lvh"><h3>${esc(title)}</h3>${sub ? `<small>${esc(sub)}</small>` : ''}</div>`
function longevitySection(full) {
  if (!core.ready) return '<p class="bxempty">Loading</p>'
  const v = longModel(core.blob()), rings = v.rings
  const elapsed = (v.todayIndex + 1) / 7, daysLeft = 7 - v.todayIndex
  const behind = rings.filter((r) => r.now < r.target && r.now / r.target < elapsed - 0.15).sort((a, c) => a.now / a.target - c.now / c.target)
  const open = rings.filter((r) => r.now < r.target), closing = [...open].sort((a, c) => (a.target - a.now) - (c.target - c.now))[0]
  const weekNow = rings.reduce((a, r) => a + r.now, 0), weekOf = rings.reduce((a, r) => a + r.target, 0), need = closing ? closing.target - closing.now : 0
  const weekLine = rings.length === 0 ? 'No weekly rings yet. They come from a focus habit, the gym habit and a Before bed routine.' : open.length === 0 ? 'Every ring is closed this week.' : behind.length === 0 ? 'Every ring is on pace this week.' : behind.length === 1 ? `${behind[0].name} is the one slipping this week.` : `${behind[0].name} and ${behind[1].name} are slipping this week.`
  const spread = v.weakest && v.strongest ? Math.round(v.strongest.x * 100) - Math.round(v.weakest.x * 100) : 0
  const bestQuit = v.quitBests.length ? v.quitBests.reduce((a, c) => (c.best > a.best ? c : a)) : null
  const week = lcard('This week', `<div class="lvweek">${ringsSvg(rings)}<div class="lvwc"><div class="bxr"><b class="num${weekOf === 0 ? ' q' : ''}">${weekNow}</b><em>of ${weekOf} kept</em></div><p class="bxn">${esc(weekLine)}</p><div class="lvkey">${rings.map((r) => `<span><i style="background:${r.hue}"></i><span>${esc(r.name)}</span><b>${r.now}<small>/${r.target}</small></b></span>`).join('')}</div></div></div>`, 2, 'lvwide', daysLeft === 1 ? 'last day' : `${daysLeft} days left`)
  const next = lcard('Next win', closing ? `<div class="bxr"><b class="num">${need}</b><em>${closing.unit === 'nights' ? (need === 1 ? 'night' : 'nights') : (need === 1 ? 'day' : 'days')}</em></div><p class="bxn">to close ${esc(closing.name)}. ${need > daysLeft ? 'Out of reach this week, so bank what you can.' : need === daysLeft ? 'No room for a miss.' : `${plural(daysLeft - need, 'day', 'days')} of slack.`}</p><div class="lvblocks">${Array.from({ length: closing.target }, (_, i) => `<i class="${i < closing.now ? 'on' : ''}"></i>`).join('')}</div>`
    : `<div class="bxr"><b class="num${rings.length ? '' : ' q'}">${rings.length ? 'Done' : 'None'}</b></div><p class="bxn">${rings.length ? 'All rings closed. Anything more this week is extra.' : 'Nothing weekly to close yet.'}</p>`, 3)
  const tops = [week, next, stat('Perfect days', v.perfectDays, '', `every habit kept, last ${WEEKS} weeks`, 4), stat('Strong weeks', v.strongWeeks, '', '80% or more of habits kept', 5),
    ...(full ? [stat('Gym PRs', v.prs30, '', v.hevy ? 'new records, last 30 days' : 'Hevy not read on this device', 6)] : []),
    stat('Longest clean run', bestQuit ? bestQuit.best : 0, 'days', bestQuit ? bestQuit.name : 'no quit tracked yet', 7),
    ...(full ? [stat('Focus', Math.round(v.focusWeekMin / 6) / 10, 'hours', 'in focus blocks, last 7 days', 8)] : [])]
  /* streaks */
  const stTitle = v.nearRecord ? `${v.nearRecord.name}: ${plural(v.nearRecord.best - v.nearRecord.now, 'day', 'days')} from a record` : v.atRecord.length === 1 ? `${v.atRecord[0].name} is on a record run` : v.atRecord.length > 1 ? `${v.atRecord.length} streaks are on a record run` : 'Streaks'
  const chains = v.streakRows.map((s, i) => {
    const show = Math.min(Math.max(s.best, s.now), 30), cur = Math.min(s.now, show), rec = s.now > 0 && s.now >= s.best
    return lcard(s.name, `<div class="bxr"><b class="num">${s.now}</b><em>${s.quit ? 'days clean' : 'in a row'}</em></div><div class="lvlinks">${Array.from({ length: show }, (_, k) => `<i class="${k < cur ? 'on' : ''}${k === cur - 1 ? ' now' : ''}"></i>`).join('')}</div><p class="bxn">${rec ? 'Record run. Every day adds to it.' : s.now === 0 ? `Best run ${s.best}. It starts again with the next tick.` : `${plural(s.best - s.now, 'more day ties', 'more days tie')} your best of ${s.best}.`}${s.now > show ? ` The last ${show} days are drawn.` : ''}</p>`, i + 2, 'lvchain')
  }).join('')
  const streaks = `${sh(stTitle, v.streakRows.length ? 'current run against your best' : '')}${v.streakRows.length ? `<div class="lvgrid3">${chains}</div>` : '<p class="bxempty flat">No streak longer than 3 days yet. The first one shows up here.</p>'}`
  const key = `${sh(v.keystone ? `${v.keystone.name} carries the rest of your day` : 'Which habit carries the others', v.keystone ? `${v.keystone.yes} days with it, ${v.keystone.no} without, last 8 weeks` : '')}${v.keystone ? `<article class="card g lvkeyc">${v.keystone.rows.map((r) => `<div class="lvd"><div class="lvdn"><span>${esc(r.name)}</span><em class="${r.a - r.b >= 0 ? 'up' : 'down'}">${r.a - r.b >= 0 ? '+' : ''}${Math.round((r.a - r.b) * 100)} points</em></div><div class="lvpair"><span class="w"><span class="jm"><i style="width:${pct(r.a)}"></i></span><b>${pct(r.a)}</b></span><span class="wo"><span class="jm"><i style="width:${pct(r.b)}"></i></span><b>${pct(r.b)}</b></span></div></div>`).join('')}<div class="lvdkey"><span><i class="w"></i>on days you kept ${esc(v.keystone.name)}</span><span><i class="wo"></i>on days you did not</span></div></article>` : '<p class="bxempty flat">Needs about 8 weeks of ticks, with at least 10 days kept and 10 missed, before one habit can be said to carry the others.</p>'}`
  /* days */
  const firstI = (WEEKS - 1) * 7 + dowOf(v.today); let cells = ''
  for (let i = 0; i < WEEKS * 7; i++) {
    const day = addDays(v.today, -(firstI - i))
    if (day > v.today) { cells += '<i class="lvday none"></i>'; continue }
    const s = v.dayInfo[day] || { kept: 0, of: 0 }, f = s.of ? s.kept / s.of : 0, perfect = s.of >= 3 && s.kept === s.of
    const lvl = s.of === 0 ? 0 : perfect ? 6 : f === 0 ? 0 : Math.min(5, 1 + Math.floor(f * 5))
    const tip = `${longDate(day)}: ${s.of === 0 ? 'nothing expected' : perfect ? `perfect, all ${s.of} habits kept` : `${s.kept} of ${s.of} habits kept`}`
    cells += `<i class="lvday l${lvl}${perfect ? ' perfect' : ''}${day === v.today ? ' lvnow' : ''}" data-lt="${esc(tip)}" aria-label="${esc(tip)}"></i>`
  }
  const kn = v.wd.filter((x) => x !== null), lo = kn.length >= 4 ? Math.min(...kn) : -1, hi = kn.length >= 4 ? Math.max(...kn) : -1
  const wdb = `<div class="lvwd">${v.wd.map((x, i) => `<div><b>${x === null ? '' : pct(x)}</b><span class="lvtr"><i class="${x === lo ? 'low' : x === hi ? 'high' : ''}" style="height:${x === null ? 0 : pct(x)}"></i></span><small>${DAY_SHORT[i]}</small></div>`).join('')}</div>`
  const daysT = !v.weakest || !v.strongest ? 'How your days go' : spread < 5 ? 'Every day of your week holds about the same' : `${DAY_PLURAL[v.weakest.i]} are where your week leaks`
  const daysS = v.weakest && v.strongest && spread >= 5 ? `${DAY_FULL[v.strongest.i]} ${pct(v.strongest.x)}, ${DAY_FULL[v.weakest.i]} ${pct(v.weakest.x)}` : v.weakest ? `${pct(v.avgKept)} on an average day` : 'needs a few weeks of ticks to compare days'
  const RO = 'Hover a day. Brighter squares kept more of your habits, a square with a hole kept all of them.'
  const daysB = `${sh(daysT, daysS)}<article class="card g lvdays"><div class="lvdg"><div class="lvcal" style="grid-template-columns:repeat(${WEEKS},1fr)">${cells}</div>${wdb}</div><p class="bxn lvread" data-ro="${esc(RO)}">${esc(RO)}</p></article>`
  /* routines */
  const rt = v.leak ? `${v.leak.title} loses you at ${v.leak.steps[v.leak.cliffAt].title.toLowerCase()}` : v.routineRows.length ? 'Your routines hold from start to finish' : 'Routines'
  let routinesB = sh(rt, 'last 12 weeks')
  if (!v.routineRows.length) routinesB += '<p class="bxempty flat">No routine has been run in the last 12 weeks.</p>'
  else {
    const L = v.leak, max = L ? Math.max(...L.steps.map((s) => s.n)) : 1
    const funnel = L ? `<div class="lvfun">${L.steps.map((s, i) => `<div class="lvfs${i === L.cliffAt ? ' cliff' : ''}">${i === L.cliffAt ? `<small>${L.steps[i - 1].n - s.n} days stopped here</small>` : ''}<div class="lvfb"><i style="width:${Math.round(s.n / max * 100)}%"></i><span>${esc(s.title)}</span><b>${s.n}</b></div></div>`).join('')}</div><p class="bxn">${L.steps[L.cliffAt - 1].n - L.steps[L.cliffAt].n} of ${L.steps[L.cliffAt - 1].n} days stopped right before this step. Shorten it, or move it earlier.</p>` : '<p class="bxn">No step loses more than 2 days against the one before it.</p>'
    const list = [...v.routineRows].sort((a, c) => c.finished / c.started - a.finished / a.started).map((r) => { const rate = r.finished / r.started; return `<div class="lvrr"><div class="lvrt"><span>${esc(r.title)}</span><b>${r.finished}<small>/${r.started}</small></b></div><span class="jm${rate < 0.5 ? ' low' : ''}"><i style="width:${pct(rate)}"></i></span></div>` }).join('')
    routinesB += `<div class="lvtwo">${lcard(L ? L.title : 'Step by step', funnel, 2, '', 'days each step was done')}${lcard('Finished against started', `<div class="lvrl">${list}</div>`, 3, '', 'days')}</div>`
  }
  /* goals: on the Jar they live on Habits & Goals (V1 embedded), shown on the full page only */
  let goalsB = ''
  if (full) {
    const off = v.goalRows.filter((r) => r.st === 'behind' || r.st === 'drift').length, done = v.goalRows.filter((r) => r.st === 'reached').length
    const gt = v.goalRows.length === 0 ? 'Goals' : done === v.goalRows.length ? 'Every open goal is reached' : off === 0 ? `All ${v.goalRows.length} goals on pace` : `${plural(off, 'goal', 'goals')} off pace, ${v.goalRows.length - off} on`
    const nm = (n) => (Number.isInteger(n) ? n.toLocaleString('en-GB') : n.toFixed(1))
    goalsB = sh(gt, v.goalsReached ? `${plural(v.goalsReached, 'goal', 'goals')} reached before this` : '') + (v.goalRows.length ? `<div class="lvgrid3">${v.goalRows.map((r, i) => { const g = r.g, word = r.st === 'reached' ? 'Reached' : r.st === 'on' ? 'On pace' : r.st === 'drift' ? 'Drifting' : 'Behind', needG = Math.max(0, g.target - r.now), should = Math.round(g.target * r.elapsed * 10) / 10; return lcard(word, `<p class="lvgn">${esc(g.name)}</p><div class="bxr"><b class="num">${nm(r.now)}</b><em>of ${nm(g.target)}${g.unit ? ' ' + esc(g.unit) : ''}</em></div><div class="lvpace"><span class="jm"><i style="width:${pct(r.p)}"></i></span><u style="left:${pct(r.elapsed)}"></u></div><p class="bxn">${r.st === 'reached' ? 'Done. Anything more is extra.' : r.st === 'on' ? `${nm(needG)} to go, ahead of the line.` : `${nm(needG)} to go. The line says ${nm(should)} by today.`}</p>`, i + 2, r.st, r.daysLeft === 0 ? 'ends today' : `${plural(r.daysLeft, 'day', 'days')} left`) }).join('')}</div>` : '<p class="bxempty flat">No open goals. Add one on the Goals tab and it shows up here with its pace.</p>')
  }
  /* badges */
  const ladders = [
    ...v.quitBests.map((q) => ({ id: 'q' + q.name, title: q.name, unit: 'days clean', have: q.best, steps: [1, 3, 7, 14, 30, 60, 90, 180, 365] })),
    { id: 'streak', title: 'Habit streak', unit: 'days', have: v.bestHabit ? v.bestHabit.best : 0, steps: [3, 7, 14, 21, 30, 60, 100, 365], who: v.bestHabit && v.bestHabit.name },
    { id: 'perfect', title: 'Perfect days', unit: 'days', have: v.perfectEver, steps: [1, 5, 10, 25, 50, 100, 200] },
    { id: 'weeks', title: 'Strong weeks', unit: 'weeks', have: v.strongWeeks, steps: [1, 4, 8, 12, 26, 52] },
    { id: 'routines', title: 'Routines finished', unit: 'runs', have: v.routinesFinished, steps: [10, 25, 50, 100, 250, 500, 1000] },
    { id: 'focus', title: 'Focus time', unit: 'hours', have: v.focusHours, steps: [10, 25, 50, 100, 250, 500, 1000] },
    { id: 'gym', title: 'Gym sessions', unit: 'sessions', have: v.gymSessions, steps: [10, 25, 50, 100, 250, 500] },
    { id: 'prs', title: 'Personal records', unit: 'PRs', have: v.prsEver, steps: [1, 10, 25, 50, 100, 250] },
    { id: 'goals', title: 'Goals reached', unit: 'goals', have: v.goalsReached, steps: [1, 5, 10, 25, 50] },
  ]
  const total = ladders.reduce((a, l) => a + l.steps.length, 0), earned = ladders.reduce((a, l) => a + l.steps.filter((s) => l.have >= s).length, 0)
  const nextUp = ladders.map((l) => { const n = l.steps.find((s) => l.have < s); return n ? { l, n, left: n - l.have, frac: l.have / n } : null }).filter(Boolean).sort((a, c) => c.frac - a.frac)[0]
  const badges = `${sh(earned === 0 ? 'Badges' : `${earned} of ${total} badges earned`, nextUp ? `closest: ${nextUp.l.title.toLowerCase()} ${nextUp.n}, ${nextUp.left.toLocaleString('en-GB')} ${nextUp.l.unit} away` : 'every badge earned')}<div class="lvgrid3">${ladders.map((l, i) => {
    const nx = l.steps.find((s) => l.have < s), got = l.steps.filter((s) => l.have >= s).length
    return lcard(l.title, `<div class="bxr"><b class="num${l.have === 0 ? ' q' : ''}">${l.have.toLocaleString('en-GB')}</b><em>${esc(l.unit)}</em></div><p class="bxn">${nx ? `${(nx - l.have).toLocaleString('en-GB')} to the ${nx.toLocaleString('en-GB')} badge.` : 'Every badge on this ladder is yours.'}${l.who ? ` Best: ${esc(l.who)}.` : ''}</p><div class="lvrungs">${l.steps.map((s) => `<span class="${l.have >= s ? 'got' : s === nx ? 'next' : 'far'}" title="${l.have >= s ? `Earned: ${s} ${esc(l.unit)}` : `${(s - l.have).toLocaleString('en-GB')} away`}">${s >= 1000 ? s / 1000 + 'k' : s}</span>`).join('')}</div>${nx ? `<span class="jm lvnext"><i style="width:${pct(Math.min(1, l.have / nx))}"></i></span>` : ''}`, i + 2, 'lvlad', `${got} of ${l.steps.length}`)
  }).join('')}</div>`
  const top = `<p class="lvsince">${v.todayInfo.of > 0 ? `Today ${v.todayInfo.kept} of ${v.todayInfo.of} habits kept` : 'Nothing expected today yet'}${v.dailyCount > 0 && v.avgKept > 0 ? `<small>${pct(v.avgKept)} kept on an average day, last ${WEEKS} weeks</small>` : ''}</p>`
  return `${top}<div class="lvtop">${tops.join('')}</div>${streaks}${key}${daysB}${routinesB}${goalsB}${badges}`
}

/* ======================================================================= *
 * THE JAR: section bar, scroll-spy, sections
 * ======================================================================= */
function navSlot(here) {
  const cur = here === 'why' ? null : here === 'jar' ? (X.S.x_body_sec || 'momentum') : here
  return `<div class="seg g jnav" data-seg role="tablist" aria-label="Jar sections">${SECS.map(([k, l]) => `<button class="press" data-act="x_body_sec" data-v="${k}" aria-pressed="${cur === k}"${cur === k ? ' aria-current="location"' : ''}>${l}</button>`).join('')}<i class="lens g"></i></div><button class="g calbtn press jwhy${here === 'why' ? ' on' : ''}" data-act="x_body_page" data-v="board" ${here === 'why' ? 'aria-current="page"' : ''}><span>Why</span></button><button class="g jgu press" data-act="${here === 'jar' ? 'jar_giveup' : 'x_body_giveup'}">I want to give up</button>`
}
const secHead = (id, label) => `<div class="jsh" id="jar-${id}" data-sec="${id}"><h2>${label}</h2></div>`
function jarSections() {
  RID = 0
  return `<section class="jsec jbx" aria-label="Body">${secHead('body', 'Body')}${bodySection(false)}</section>
  <section class="jsec jbx" aria-label="Gym">${secHead('gym', 'Gym')}${gymSection(false)}</section>
  <section class="jsec jbx lv" aria-label="Longevity">${secHead('longevity', 'Longevity')}${longevitySection(false)}</section>${sheetHtml()}`
}
function scroller() { return document.querySelector('main .jx') && document.querySelector('main') }
function jumpTo(id, smooth = true) {
  let tries = 15
  const go = () => {
    const sc = scroller(), el = document.getElementById('jar-' + id)
    if (!sc || !el) { if (tries-- > 0) setTimeout(go, 100); return }
    const top = id === 'momentum' ? 0 : sc.scrollTop + el.getBoundingClientRect().top - sc.getBoundingClientRect().top - 96 * (window.__u || 1)
    sc.scrollTo({ top: Math.max(0, top), behavior: smooth && !reduce() ? 'smooth' : 'auto' })
  }
  go()
}
let spyLock = 0
function spy() {
  if (!X || X.S.p !== 'jar' || Date.now() < spyLock) return
  const sc = scroller(); if (!sc) return
  const r = sc.getBoundingClientRect(), lim = r.top + sc.clientHeight / 3
  let best = 'momentum'
  for (const [k] of SECS) { const el = document.getElementById('jar-' + k); if (el && el.getBoundingClientRect().top <= lim) best = k }
  if (sc.scrollTop + sc.clientHeight >= sc.scrollHeight - 6) { const el = document.getElementById('jar-longevity'); if (el && el.getBoundingClientRect().top < r.bottom) best = 'longevity' }
  if (best !== X.S.x_body_sec) { X.S.x_body_sec = best; X.render() }
}

/* ======================================================================= *
 * WHY: the wall (board.tsx). His own wall, copied as V1 ships it.
 * ======================================================================= */
const IMG = { 'amg-gtr': ['amg-gtr-1800.webp', 'amg-gtr-600.webp 600w,amg-gtr-900.webp 900w,amg-gtr-1400.webp 1400w,amg-gtr-1800.webp 1800w', 1800, 1125, 1], 'aventador-sv': ['aventador-sv-1800.webp', 'aventador-sv-600.webp 600w,aventador-sv-900.webp 900w,aventador-sv-1400.webp 1400w,aventador-sv-1800.webp 1800w', 1800, 1200, 1], 'diamond-gym': ['diamond-gym-900.webp', 'diamond-gym-450.webp 450w,diamond-gym-675.webp 675w,diamond-gym-900.webp 900w', 900, 900, 0], gle63s: ['gle63s-1800.webp', 'gle63s-600.webp 600w,gle63s-900.webp 900w,gle63s-1400.webp 1400w,gle63s-1800.webp 1800w', 1800, 1200, 1], 'late-desk': ['late-desk-1800.webp', 'late-desk-600.webp 600w,late-desk-900.webp 900w,late-desk-1400.webp 1400w,late-desk-1800.webp 1800w', 1800, 1350, 1], newborn: ['newborn-900.webp', 'newborn-450.webp 450w,newborn-675.webp 675w,newborn-900.webp 900w', 736, 877, 0], 'noel-deyzel': ['noel-deyzel-900.webp', 'noel-deyzel-450.webp 450w,noel-deyzel-675.webp 675w,noel-deyzel-900.webp 900w', 900, 1350, 0], 'one-light': ['one-light-1800.webp', 'one-light-600.webp 600w,one-light-900.webp 900w,one-light-1400.webp 1400w,one-light-1800.webp 1800w', 1800, 1200, 1], villa: ['villa-1800.webp', 'villa-600.webp 600w,villa-900.webp 900w,villa-1400.webp 1400w,villa-1800.webp 1800w', 1800, 1125, 1], workspace: ['workspace-900.webp', 'workspace-450.webp 450w,workspace-675.webp 675w,workspace-900.webp 900w', 900, 1416, 0], zyzz: ['zyzz-900.webp', 'zyzz-450.webp 450w,zyzz-675.webp 675w,zyzz-900.webp 900w', 900, 1575, 0] }
const S_ = (text, size) => ({ k: 's', text, size: size || 'lg' }), Q = (text, by) => ({ k: 'q', text, by }), N = (value, label) => ({ k: 'n', value, label }), R = (text) => ({ k: 'r', text }), P_ = (photo, caption) => ({ k: 'i', photo, caption })
const WALL = [
  P_('amg-gtr', 'AMG GT R'), S_('She doesn’t need promises. She needs to see it.', 'xl'), N('226', 'kilometres in one Ironman day. Swim, then bike, then run, and nothing stops in between.'), P_('noel-deyzel', 'Noel Deyzel'),
  S_('You were never lazy. You were scared. Scared is a thing you can fix.', 'xl'), R('Do it anyway'), Q('We suffer more often in imagination than in reality.', 'Seneca'), P_('aventador-sv', 'Aventador SV'),
  S_('You will not feel like it. That was never part of the deal.', 'xl'), N('100', 'kilometres on your own legs. There is no metaphor in that number.'), R('Open it the day it arrives'),
  Q('You do not rise to the level of your goals. You fall to the level of your systems.', 'James Clear'), P_('zyzz', 'Zyzz'), S_('The kid who watched those games wanted exactly this. He is still watching.', 'xl'),
  N('42.2', 'the marathon that starts when you are already empty. That is the point of it.'), R('Bed by midnight'), S_('You were never short on ability. You were short on permission. Nobody else is going to sign it.'),
  P_('villa', 'the house, eventually'), Q('Kdo chce, hledá způsob. Kdo nechce, hledá důvod.', 'České přísloví'), N('17', 'hours to get it done. Nobody will ask how you looked at hour twelve.'),
  S_('The 2 AM version of you is not owed your company.'), R('Train on the days you least want to'), Q('At dawn, when you have trouble getting out of bed, tell yourself: I have to go to work as a human being.', 'Marcus Aurelius'),
  P_('late-desk', 'the desk at 23:00, not 02:00'), S_('Every year you talked yourself out of it is a year you do not get back. Today is not one of them.', 'xl'), N('3.8', 'kilometres of open water before the day has even started.'),
  R('Hardest call before 11:00'), S_('Your future kids will only ever meet the man you are building now.', 'xl'), Q('The most important conversations you will ever have are the ones you have with yourself.', 'David Goggins'),
  P_('newborn', 'the day you carry him out'), N('180', 'kilometres on the bike, and the marathon is still waiting at the end of it.'), R('One task, then the next'),
  S_('The fear was never about the weight. It was about finding out what you can actually do.'), Q('Hard choices, easy life. Easy choices, hard life.', 'Jerzy Gregorek'), S_('In ten years this is the year you will point at.', 'xl'),
  N('1', 'the rep that counts is the one after the one you wanted to quit on.'), P_('gle63s', 'GLE 63 S Coupé'), R('Log the set before you rest'),
  S_('Nobody is coming to fix this. Good. You would not have respected it if they had.'), Q('Beyond a certain point there is no return. That point has to be reached.', 'Franz Kafka'), N('0', 'people are coming to carry you over that line.'),
  S_('You have spent your whole life negotiating with your own head. Stop taking its calls.'), R('Phone stays out of the first ten minutes'), Q('Motivation is crap. Motivation comes and goes.', 'David Goggins'),
  P_('workspace', 'the room you build it in'), S_('Off-Plate exists because you kept the evening promises nobody checked.'), N('3', 'the hours nobody sees. They are the ones that decide it.'), R('No 2 AM sessions'),
  Q('The world breaks everyone, and afterward many are strong at the broken places.', 'Ernest Hemingway'), S_('Your kids will inherit your habits long before they inherit anything else.', 'xl'), R('Tell her the truth, early'),
  S_('The boy who wanted the loud car grew up and kept it. Keep the rest too.'), Q('Discipline equals freedom.', 'Jocko Willink'), P_('diamond-gym', 'Diamond Gym'), N('2', 'people have to believe this before it happens. You first, then her.'),
  S_('A calm man is not a man without problems. He is a man who wrote them down.'), R('If it takes two minutes, it happens now'), Q('First say to yourself what you would be, then do what you have to do.', 'Epictetus'),
  S_('Nobody sees the Tuesday. The Tuesday is the whole thing.', 'xl'), N('365', 'days between wanting this and having done it. Day one is whichever one you pick.'), S_('You are the first one in this family to open every letter.'),
  R('Finish what is open before starting what is new'), S_('One day she will say we got through that, and she will mean you.', 'xl'), P_('one-light', 'one light still on'),
  Q('When we are no longer able to change a situation, we are challenged to change ourselves.', 'Viktor Frankl'), S_('None of this got here overnight. None of it leaves overnight either. Show up tomorrow, then do it again.'),
  N('10', 'years from now you will have either the story or the excuse.'), R('Write it down or it did not happen'), S_('Stop waiting to feel ready. Ready is something you feel afterwards.'),
  Q('You have power over your mind, not outside events. Realize this, and you will find strength.', 'Marcus Aurelius'), S_('The man who fixes this is the same man who avoided it. That is the entire point.'), R('Eat before you train, not after'),
  S_('Every hard thing you have finished started as a thing you did not want to start.'), Q('You are in danger of living a life so comfortable and soft that you will die without ever realizing your true potential.', 'David Goggins'),
  S_('There is a version of this life where money is boring. It is closer than it feels.'), S_('You already did the hardest part. You looked.', 'xl'),
]
const TILT = [-2, 1.5, -1, 2, -1.5, 1, -2.5, 0.5]
const SPAN = []
function boardPage() {
  const cards = WALL.map((c, i) => {
    const st = `--tilt:${TILT[i % TILT.length]}deg${SPAN[i] ? `;grid-row-end:span ${SPAN[i]}` : ''}`
    if (c.k === 'i') { const m = IMG[c.photo]; const base = 'v1/wall/'; return `<figure class="bcard bi${m && m[4] ? ' wide' : ''}" style="${st}" data-wi="${i}">${m ? `<img src="${base}${m[0]}" srcset="${m[1].split(',').map((x) => base + x).join(', ')}" sizes="${m[4] ? '(min-width:1900px) 40vw, 50vw' : '(min-width:1900px) 20vw, 25vw'}" width="${m[2]}" height="${m[3]}" alt="${esc(c.caption)}" decoding="async">` : ''}<figcaption>${esc(c.caption)}</figcaption></figure>` }
    if (c.k === 'q') return `<blockquote class="bcard bq" style="${st}" data-wi="${i}"><p>“${esc(c.text)}”</p>${c.by ? `<cite>${esc(c.by)}</cite>` : ''}</blockquote>`
    if (c.k === 'n') return `<div class="bcard bn" style="${st}" data-wi="${i}"><b class="num">${esc(c.value)}</b><span>${esc(c.label)}</span></div>`
    if (c.k === 'r') return `<div class="bcard br" style="${st}" data-wi="${i}"><span>${esc(c.text)}</span></div>`
    return `<div class="bcard bs ${c.size}" style="${st}" data-wi="${i}">${esc(c.text)}</div>`
  }).join('')
  requestAnimationFrame(fitWall)
  return `<div class="in jx bwall"><div class="bwg" id="bwall">${cards}</div></div>`
}
function fitWall() {
  const w = document.getElementById('bwall'); if (!w) return
  for (const el of w.children) { const i = Number(el.dataset.wi), h = el.offsetHeight; if (!h) continue; const s = Math.ceil((h + 18) / 4); if (SPAN[i] !== s) { SPAN[i] = s; el.style.gridRowEnd = `span ${s}` } }
}

/* ======================================================================= *
 * demo data (invented, generic)
 * ======================================================================= */
function rng(seed) { let s = seed; return () => { s = (s * 16807) % 2147483647; return s / 2147483647 } }
function demoHealth() {
  const r = rng(11), t = todayKey(), days = [], sessions = []
  for (let i = 400; i >= 0; i--) {
    const day = addDays(t, -i)
    days.push({ day, steps: Math.round(4500 + r() * 7500), sleep_secs: Math.round((5.6 + r() * 2.6) * 3600), sleep_score: Math.round(60 + r() * 30), resting_hr: i <= 2 ? null : Math.round(56 + Math.sin(i / 30) * 3 + r() * 2), weight: i > 44 ? Math.round((84 - (400 - i) * 0.008 + r() * 0.6) * 10) / 10 : null, ctl: Math.round((38 + Math.sin(i / 50) * 9 + (400 - i) * 0.01) * 10) / 10, atl: Math.round((40 + r() * 18) * 10) / 10, ramp_rate: null })
    if (r() < 0.45) {
      const kind = r(), id = 'd' + i
      if (kind < 0.5) { const n = 3 + Math.floor(r() * 4); for (let k = 0; k < n; k++) { const min = 6 + Math.floor(r() * 12); sessions.push({ id: id + 'w' + k, start_date: `${day}T${p2(17 + Math.floor(k / 3))}:${p2((k * 14) % 60)}:00Z`, start_date_local: `${day}T${p2(18 + Math.floor(k / 3))}:${p2((k * 14) % 60)}:00`, type: 'WeightTraining', name: 'Strength session', moving_time: min * 60, average_heartrate: 105 + Math.round(r() * 20), max_heartrate: 140 + Math.round(r() * 20), calories: min * 7, icu_training_load: Math.round(min * 0.9), distance: null }) } }
      else { const run = kind > 0.8, min = run ? 28 + Math.round(r() * 20) : 40 + Math.round(r() * 35); sessions.push({ id, start_date: `${day}T06:30:00Z`, start_date_local: `${day}T07:30:00`, type: run ? 'Run' : 'Ride', name: run ? 'Easy run' : 'Morning ride', moving_time: min * 60, average_heartrate: 128 + Math.round(r() * 22), max_heartrate: 160 + Math.round(r() * 20), calories: min * 10, icu_training_load: Math.round(min * 1.3), distance: run ? min * 170 : min * 450 }) }
    }
  }
  return { days, sessions: sessions.sort((a, b) => dayOfS(b).localeCompare(dayOfS(a))), lastRun: { ran_at: new Date(Date.now() - 2 * 3600e3).toISOString(), ok: true, wellness_rows: 60, activity_rows: 24, error: null } }
}
function demoHevy() {
  const r = rng(29), t = todayKey(), out = []
  const plans = [['Push day', [['Bench Press (Barbell)', 70], ['Overhead Press (Barbell)', 40], ['Triceps Pushdown', 25]]], ['Pull day', [['Deadlift (Barbell)', 120], ['Pull Up', 0], ['Seated Row (Cable)', 55]]], ['Leg day', [['Squat (Barbell)', 90], ['Leg Press', 140], ['Stair Machine', -1]]]]
  let n = 0
  for (let i = 220; i >= 0; i--) {
    if (r() > 0.36) continue
    const day = addDays(t, -i), [title, exs] = plans[n++ % 3], prog = (220 - i) / 220
    const start = new Date(`${day}T17:30:00`), mins = 50 + Math.round(r() * 30)
    out.push({ title, start_time: start.toISOString(), end_time: new Date(start.getTime() + mins * 60000).toISOString(), exercises: exs.map(([name, w]) => ({ title: name, sets: w < 0 ? [{ duration_seconds: 900, custom_metric: 20 }] : Array.from({ length: 3 + Math.floor(r() * 2) }, () => ({ weight_kg: w ? Math.round((w * (0.85 + prog * 0.25) + r() * 4) / 2.5) * 2.5 : null, reps: w ? 5 + Math.floor(r() * 5) : 6 + Math.floor(prog * 6 + r() * 3) })) })) })
  }
  return out
}
function seedDemo() {
  core.seed((b) => {
    b.gymGoals = b.gymGoals || []
    if (!b.gymGoals.some((g) => g.id && String(g.id).startsWith('x_body'))) b.gymGoals.push(
      { id: 'x_body_g1', name: 'Bench e1RM', metric: 'e1rm', exerciseName: 'Bench Press (Barbell)', goal: 115, unit: 'kg', createdAt: 1, updatedAt: 1 },
      { id: 'x_body_g2', name: 'Squat e1RM', metric: 'e1rm', exerciseName: 'Squat (Barbell)', goal: 150, unit: 'kg', createdAt: 1, updatedAt: 1 },
      { id: 'x_body_g3', name: 'Pull-up day total', metric: 'repTotal', exerciseName: 'Pull Up', goal: 70, unit: 'reps', createdAt: 1, updatedAt: 1 },
      { id: 'x_body_g4', name: 'Sessions logged', metric: 'sessions', goal: 100, unit: 'sessions', createdAt: 1, updatedAt: 1 },
      { id: 'x_body_g5', name: 'Bodyweight', metric: 'manual', goal: 78, unit: 'kg', current: 82, lowerIsBetter: true, note: 'Weighed on Monday mornings.', createdAt: 1, updatedAt: 1 })
    const t = todayKey(), r = rng(5)
    b.habits = b.habits || []; b.habitLog = b.habitLog || []; b.routines = b.routines || []; b.routineLog = b.routineLog || []; b.stepTicks = b.stepTicks || []; b.slips = b.slips || []
    const has = (n) => b.habits.some((h) => String(h.name || '').trim().toLowerCase() === n)
    const add = (h, rate) => { b.habits.push({ space: 'personal', frequency: 'daily', kind: 'build', days: [false, false, false, false, false, false, false], createdAt: 1, ...h }); for (let i = 160; i >= 1; i--) if (r() < rate) b.habitLog.push({ habitId: h.id, day: addDays(t, -i) }) }
    if (!has('workout / gym / fitness')) add({ id: 'x_body_hw', name: 'Workout / Gym / Fitness', frequency: 'times-per-week', targetPerWeek: 4 }, 0.5)
    if (b.habits.filter((h) => h.kind !== 'break' && !h.archivedAt).length < 4) { add({ id: 'x_body_h1', name: 'Morning walk' }, 0.7); add({ id: 'x_body_h2', name: 'Read 20 pages' }, 0.6); add({ id: 'x_body_h3', name: 'Stretch' }, 0.55) }
    if (!b.routines.some((x) => /before bed/i.test(x.title || ''))) {
      add({ id: 'x_body_hb', name: 'Before bed' }, 0.65)
      const steps = [['x_body_s1', 'Phone on the charger'], ['x_body_s2', 'Lay out tomorrow'], ['x_body_s3', 'Ten minutes of reading'], ['x_body_s4', 'Lights out by midnight']].map(([id, title]) => ({ id, title }))
      b.routines.push({ id: 'x_body_rb', title: 'Before bed', space: 'personal', cadence: 'daily', habitId: 'x_body_hb', steps, doneStepIds: [] })
      for (const l of b.habitLog.filter((x) => x.habitId === 'x_body_hb')) { if (l.day < addDays(t, -84)) continue; let k = 4; if (r() < 0.35) k = 2; steps.slice(0, k).forEach((s) => b.stepTicks.push({ routineId: 'x_body_rb', stepId: s.id, day: l.day })); if (k === 4) b.routineLog.push({ routineId: 'x_body_rb', day: l.day }) }
    }
    if (!b.habits.some((h) => h.kind === 'break')) { b.habits.push({ id: 'x_body_q1', name: 'Late scrolling', kind: 'break', space: 'personal', quitSince: addDays(t, -60), createdAt: 1 }); b.slips.push({ habitId: 'x_body_q1', day: addDays(t, -41) }, { habitId: 'x_body_q1', day: addDays(t, -12) }) }
  })
}

/* ======================================================================= *
 * module contract
 * ======================================================================= */
export function init(ctx) {
  X = ctx
  ctx.P.edit = '<path d="M12 20h9"/><path d="M16.5 3.5a2.1 2.1 0 0 1 3 3L7 19l-4 1 1-4Z"/>'
  document.head.insertAdjacentHTML('beforeend', '<link rel="stylesheet" href="body.css?v=011912x">')
  seedDemo()
  core.onReady(() => X.render())
  globalThis.__mcJarExt = { sections: () => { try { return jarSections() } catch (e) { console.error('body', e); return `<section class="card g" style="padding:22px"><p class="sub">This part of the Jar could not draw: ${esc(e && e.message)}</p></section>` } }, slot: () => navSlot('jar') }
  document.addEventListener('scroll', (e) => { if (e.target && e.target.tagName === 'MAIN' && e.target.querySelector('.jx')) spy() }, true)
  /* chart hover: the headline becomes that day, as in V1 */
  let hov = null
  const restore = (c) => { const b = c.querySelector('.bxr b'); if (b) b.textContent = b.dataset.r0; const n = c.querySelector('.bxn'); if (n) n.textContent = n.dataset.n0; c.classList.remove('live'); c.querySelectorAll('.at').forEach((x) => x.classList.remove('at')); const d = c.querySelector('.bxdot'); if (d) d.hidden = true }
  document.addEventListener('mouseover', (e) => {
    const t = e.target.closest && e.target.closest('[data-bh]'), c = t && t.closest('[data-bc]')
    if (hov && hov !== c) { restore(hov); hov = null }
    const lt = e.target.closest && e.target.closest('[data-lt]'), ro = document.querySelector('.lvread')
    if (ro) ro.textContent = lt ? lt.dataset.lt : ro.dataset.ro
    if (!c) return
    hov = c; c.querySelectorAll('.at').forEach((x) => x.classList.remove('at'))
    if (!t.dataset.bh) return
    const b = c.querySelector('.bxr b'), n = c.querySelector('.bxn'), d = c.querySelector('.bxdot')
    if (b) b.textContent = t.dataset.bh; if (n) n.textContent = t.dataset.bd; c.classList.add('live'); t.classList.add('at')
    if (d && t.dataset.x) { d.style.left = t.dataset.x + '%'; d.style.top = t.dataset.y + '%'; d.hidden = false }
  })
  document.addEventListener('input', (e) => { const t = e.target.closest && e.target.closest('.bsh [data-f]'); if (!t || !SH) return; readSheet(); if (t.dataset.f === 'exercise') { SH.list = true; X.render() } })
  document.addEventListener('focusin', (e) => { const t = e.target.closest && e.target.closest('.bsh [data-f=exercise]'); if (t && SH && !SH.list) { SH.list = true; X.render() } })
  document.addEventListener('click', (e) => { if (SH && e.target.classList && e.target.classList.contains('bsh-bg')) { SH = null; X.render() } })
  document.addEventListener('click', (e) => { if (SH && SH.list && !(e.target.closest && e.target.closest('.bsel'))) { SH.list = false; X.render() } }, true)
  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && SH) { e.stopPropagation(); e.preventDefault(); if (SH.list) SH.list = false; else SH = null; X.render(); return }
    if (e.key === 'Escape' && X.S.p === 'board' && !(e.target.closest && e.target.closest('input,textarea'))) { e.stopPropagation(); X.go('jar') }
    if (e.key === 'Enter' && SH && e.target.closest && e.target.closest('.bsh input')) { e.preventDefault(); saveGoal() }
  }, true)
  addEventListener('resize', () => { if (X.S.p === 'board') { SPAN.length = 0; requestAnimationFrame(fitWall) } })
  document.addEventListener('load', (e) => { if (e.target && e.target.closest && e.target.closest('#bwall')) requestAnimationFrame(fitWall) }, true)
  /* the old addresses land on their section of the one page (V1 SECTION_OF) */
  const alias = (sec) => ({ title: 'Jar', render() { setTimeout(() => { X.S.x_body_sec = sec; X.go('jar'); jumpTo(sec, false) }, 0); return '<div class="in"><section class="card g" style="padding:22px"><p class="sub">Opening the Jar</p></section></div>' } })
  return {
    pages: {
      board: { title: 'The wall', render: boardPage, slot: () => navSlot('why') },
      health: alias('body'), gym: alias('gym'), longevity: alias('longevity'),
    },
    act,
  }
}
function act(a, v) {
  if (a === 'sec') {
    if (X.S.p !== 'jar') { X.S.x_body_sec = v; X.go('jar'); jumpTo(v, false); return }
    X.S.x_body_sec = v; spyLock = Date.now() + 700; X.render(); jumpTo(v); return
  }
  if (a === 'page') { X.go(v); return }
  if (a === 'giveup') { X.go('jar'); setTimeout(() => { const b = document.querySelector('.jgu'); if (b) b.click() }, 60); return }
  if (a === 'span') { X.S.x_body_span = Number(v) || 7; X.render(); return }
  if (a === 'sync') { syncBody(); return }
  if (a === 'syncx') { H.sync = { phase: 'idle', msg: '' }; X.render(); return }
  if (a === 'retry') { loadHealth(true); X.render(); return }
  if (a === 'hday') { H.open[v] = !H.open[v]; X.render(); return }
  if (a === 'gday') { G.open[v] = !G.open[v]; X.render(); return }
  if (a === 'gmore') { G.more = !G.more; X.render(); return }
  if (a === 'hevy') { syncHevy(false); return }
  if (a === 'gnew') { openGoal(null); X.render(); setTimeout(() => { const i = document.querySelector('.bsh [data-f=name]'); if (i) i.focus() }, 30); return }
  if (a === 'gedit') { openGoal(v); X.render(); return }
  if (a === 'gclose') { SH = null; X.render(); return }
  if (a === 'gmetric') { readSheet(); SH.f.metric = v; if (v === 'sessions' && !SH.f.unit) SH.f.unit = 'sessions'; X.render(); return }
  if (a === 'glower') { readSheet(); SH.f.lower = !SH.f.lower; X.render(); return }
  if (a === 'gex') { readSheet(); SH.f.exercise = v; SH.list = false; X.render(); const i = document.querySelector('.bsh [data-f=exercise]'); if (i) i.value = v; return }
  if (a === 'gsave') { saveGoal(); return }
  if (a === 'gdel') { delGoal(); return }
}
