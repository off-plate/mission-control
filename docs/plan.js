/* Plan, Projects and Day pages of the glass app (V1 parity on his real data).

   Reads the tasks straight from the state row (core.blob(), his row or the demo copy) and changes
   them ONLY through connector operations (core.op): update_task, complete_task, log_task_time,
   set_task_steps, plan_day, add_project and the rest. index.html keeps a small derived copy of the
   tasks (T0, S.pl, S.done) for the calendar, the zone pane and the yesterday sheet; it is rebuilt
   from the row on every render, so there is no second write path left to fight with. */
let C = null
const S = () => C.S
const esc = (s) => C.esc(s)

/* ---------- small helpers ---------- */
const dur = (m) => { m = Math.round(m || 0); const a = Math.abs(m), s = m < 0 ? '-' : ''; return a < 60 ? `${s}${a}m` : `${s}${Math.floor(a / 60)}h${a % 60 ? ` ${a % 60}m` : ''}` }
const hmin = (m) => `${Math.floor(Math.abs(m) / 60)}h ${String(Math.round(Math.abs(m)) % 60).padStart(2, '0')}m`
const toHM = (m) => { const c = Math.max(0, Math.min(1439, Math.round(m))); return `${String(Math.floor(c / 60)).padStart(2, '0')}:${String(c % 60).padStart(2, '0')}` }
const fromHM = (s) => { const [h, m] = String(s).split(':').map(Number); return (h || 0) * 60 + (m || 0) }
const pad = (n) => String(n).padStart(2, '0')
const dkey = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`
const parseK = (k) => { const [y, m, d] = k.split('-').map(Number); return new Date(y, m - 1, d, 12) }
const addK = (k, n) => { const d = parseK(k); d.setDate(d.getDate() + n); return dkey(d) }
const today = () => C.DAYS[C.TODAY].k
const nowMin = () => { const d = new Date(); return d.getHours() * 60 + d.getMinutes() }
const fold = (s) => String(s || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase()
const slug = (n) => fold(n).replace(/[^a-z0-9]+/g, '').slice(0, 40) || 'project'
const cleanTag = (w) => fold(w).replace(/^#+/, '').replace(/[^a-z0-9_-]+/g, '').replace(/^[-_]+|[-_]+$/g, '').slice(0, 40)
const tagOf = (p) => p.tag || slug(p.name)
const short = (t, n = 34) => (t.length > n ? t.slice(0, n) + '…' : t)
const daysSince = (k) => Math.round((parseK(today()) - parseK(k)) / 864e5)
const longDate = (k, y) => parseK(k).toLocaleDateString('en-GB', { weekday: 'long', day: 'numeric', month: 'long', ...(y ? { year: 'numeric' } : {}) })

const SLOTS = [['morning', 'Morning', 'until noon', 360, 720], ['noon', 'Noon', 'noon to 2 PM', 720, 840], ['afternoon', 'Afternoon', '2 to 6 PM', 840, 1080], ['evening', 'Evening', '6 PM to midnight', 1080, 1440]]
const BUCKETS = [['any', 'Anytime', 'no part of the day yet', 0, 0], ...SLOTS]
const slotForTime = (m) => (m < 720 ? 'morning' : m < 840 ? 'noon' : m < 1080 ? 'afternoon' : 'evening')
const SORTS = [['new', 'Newest'], ['old', 'Oldest'], ['post', 'Most postponed'], ['long', 'Longest'], ['short', 'Shortest']]
const WSV = [['all', 'All'], ['personal', 'Personal'], ['work', 'Work']]
/* src/hues.ts HUES, lifted so they read on dark glass */
const HUE = { sky: '#7cb8e4', teal: '#63c7bc', terra: '#ea9274', ochre: '#e6b85c', rose: '#e889ad', slate: '#a3b2cf', olive: '#bccd62', brown: '#cfa27a' }
const HUEN = { sky: 'Sky', teal: 'Teal', terra: 'Terracotta', ochre: 'Ochre', rose: 'Rose', slate: 'Slate', olive: 'Olive', brown: 'Brown' }
const HK = Object.keys(HUE)

/* ---------- data ---------- */
const blob = () => (C.core && C.core.pending && !C.REAL.on ? null : C.blob())
const projs = () => ((blob() && blob().projects) || []).filter((p) => p && p.id && p.name)
const hueOf = (p) => HUE[p.hue] || HUE[HK[Math.max(0, projs().findIndex((x) => x.id === p.id)) % 6]]
const projOf = (t) => (t.projectId ? projs().find((p) => p.id === t.projectId) : null)
const gone = new Set()
const tasksAll = () => ((blob() && blob().tasks) || []).filter((t) => t && t.id && t.title && !gone.has(t.id))
const taskOf = (id) => tasksAll().find((t) => t.id === id)
const taskMin = (t) => (Array.isArray(t.subtasks) && t.subtasks.length ? t.subtasks.reduce((a, s) => a + (Number(s.estimateMin) || 0), 0) : Number(t.estimateMin) || 0)
const isEst = (t) => (Array.isArray(t.subtasks) && t.subtasks.length) || (t.estimated === true && Number(t.estimateMin) > 0)
const subs = (t) => (Array.isArray(t.subtasks) ? t.subtasks : [])
const ws = () => (['personal', 'work'].includes(S().pl_ws) ? S().pl_ws : 'all')
const inWs = (sp) => ws() === 'all' || sp === ws()
const sel = () => (S().pl_proj || []).filter((id) => id === 'unsorted' || projs().some((p) => p.id === id))
const inSel = (t) => { const s = sel(); return !s.length || (t.projectId ? s.includes(t.projectId) : s.includes('unsorted')) }
const scoped = () => tasksAll().filter((t) => inWs(t.space) && inSel(t))
const planDay = () => C.DAYS[S().pday].k
const onDay = (t, k = planDay()) => t.list === 'today' && (t.plannedOn || today()) === k
const colOf = (t) => { const p = projOf(t); return p ? hueOf(p) : C.WCOL(t.space === 'work' ? 'W' : 'P') }
const goalsRun = () => {
  const b = blob(); if (!b) return []
  const M = C.core && C.core.M
  let key = null
  try { key = M && M.ops_goals && M.ops_goals.goalPeriodKey ? M.ops_goals.goalPeriodKey('weekly', today()) : null } catch (e) { key = null }
  return (b.goals || []).filter((g) => g && g.id && g.timeframe === 'weekly' && !g.closed && !g.habitId && (!key || g.periodKey === key) && inWs(g.space || 'personal'))
}
const goalOf = (t) => (t.goalId ? ((blob() && blob().goals) || []).find((g) => g.id === t.goalId) : null)
const amtFrom = (title) => { const m = title.match(/\d+/); return m ? Math.max(1, Math.min(1000, Number(m[0]))) : 1 }
function tracked(title) {
  const want = String(title).trim().toLowerCase()
  const n = ((blob() && blob().focusSessions) || []).filter((f) => f && f.day === today() && String(f.label || '').trim().toLowerCase() === want).reduce((a, f) => a + (f.minutes || 0), 0)
  return n > 0 ? n : null
}
const actualOf = (t) => (t.actualMin != null ? t.actualMin : t.done ? tracked(t.title) : null)

/* ---------- links in titles: a URL shows as a short host/path you can click ---------- */
const URLRE = /https?:\/\/[^\s<>"')]+/g
function shortUrl(raw) {
  try { const u = new URL(raw), seg = u.pathname.split('/').filter(Boolean), s = u.hostname.replace(/^www\./, '') + (seg[0] ? '/' + seg[0] : ''); return s.length > 34 ? s.slice(0, 33) + '…' : s + (seg.length > 1 ? '/…' : '') } catch (e) { return short(raw) }
}
function lk(text) {
  let out = '', last = 0
  for (const m of String(text).matchAll(URLRE)) { out += esc(text.slice(last, m.index)) + `<a class="lk" href="${esc(m[0])}" target="_blank" rel="noopener" draggable="false" title="${esc(m[0])}">${esc(shortUrl(m[0]))}</a>`; last = m.index + m[0].length }
  return out + esc(String(text).slice(last))
}

/* ---------- writes: every change is a connector operation ---------- */
async function op(name, args, ok) {
  const core = C.core
  if (!core) { C.toast('Still loading, try again in a moment'); return { ok: false } }
  const r = await core.op(name, args)
  if (r.ok && ok) C.toast(ok)
  return r
}
const opAt = (id, args, ok) => op('update_task', { id, ...args }, ok)

/* Delete with Undo: the row disappears at once and the operation is sent when the Undo bar
   goes away (10 s, as V1), or at once when the page is hidden. Undo just cancels it. */
let pend = null
function undoBar() {
  let el = document.getElementById('plundo')
  if (!el) { el = document.createElement('div'); el.id = 'plundo'; el.className = 'g pundo'; el.setAttribute('role', 'status'); document.body.appendChild(el)
    el.addEventListener('click', (e) => { const b = e.target.closest('[data-u]'); if (!b) return; if (undoFn) { const f = undoFn; undoFn = null; clearTimeout(undoT); el.classList.remove('on'); if (b.dataset.u === 'undo') f(); return } if (b.dataset.u === 'undo') undo(); else flush() }) }
  return el
}
function defer(label, ids, run) {
  if (pend) flush()
  undoFn = null; clearTimeout(undoT)
  ids.forEach((id) => gone.add(id))
  const t = setTimeout(flush, 10000)
  pend = { label, ids, run, t }
  const el = undoBar(); el.innerHTML = `<span>${esc(label)}</span><button class="pill w press" data-u="undo">Undo</button><button class="ibs press" data-u="x" aria-label="Dismiss">${C.I('x', 14)}</button>`
  el.classList.add('on'); C.render()
}
function flush() {
  const p = pend; if (!p) return; pend = null; clearTimeout(p.t); undoBar().classList.remove('on')
  Promise.resolve(p.run()).finally(() => { p.ids.forEach((id) => gone.delete(id)); C.render() })
}
function undo() { const p = pend; if (!p) return; pend = null; clearTimeout(p.t); p.ids.forEach((id) => gone.delete(id)); undoBar().classList.remove('on'); C.toast('Put back'); C.render() }
addEventListener('pagehide', flush)
document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'hidden') flush() })

/* A task delete goes to the server at once; Undo sends restore_task with the row as it was, so a
   closed tab can never lose the delete or the undo. */
let undoFn = null, undoT = 0
/* The one Undo bar of the app: a delete that already reached the server offers its way back for 10 seconds. */
function offerUndo(label, fn) {
  if (pend) flush()
  undoFn = fn; clearTimeout(undoT); undoT = setTimeout(() => { undoFn = null; undoBar().classList.remove('on') }, 10000)
  const el = undoBar(); el.innerHTML = `<span>${esc(label)}</span><button class="pill w press" data-u="undo">Undo</button><button class="ibs press" data-u="x" aria-label="Dismiss">${C.I('x', 14)}</button>`
  el.classList.add('on')
}
globalThis.__mcUndo = offerUndo
async function delTask(id) {
  const t = taskOf(id); if (!t) return
  S().pl_open = null
  if (pend) flush()
  const row = JSON.parse(JSON.stringify(t))
  const r = await op('delete_task', { id }); if (!r.ok) return
  offerUndo(`Deleted "${short(row.title, 40)}"`, async () => { const u = await op('restore_task', { task: row }); if (u.ok) C.toast('Put back') })
}

/* ---------- estimates: AI when there is a key, else the local rule (src/estimate.ts) calibrated on his own ledger ---------- */
const BUFFER = 1.3
const BASE = { quick: 10, call: 15, admin: 20, deep: 45 }
const SIGNALS = [[/\b(quick|krátk|rychl|just|jen)\b/i, 0.6], [/\b(reply|respond|odepsat|odpov)\b/i, 0.8], [/\b(read|přečíst|check|zkontrolovat)\b/i, 0.8], [/\b(draft|write|napsat|sepsat)\b/i, 1.4], [/\b(plan|plán|prepare|připravit|research|rešerš)\b/i, 1.6], [/\b(review|projít|audit|revize)\b/i, 1.3], [/\b(call|zavolat|phone|telefon)\b/i, 1.1], [/\b(form|formulář|application|žádost|tax|daň)\b/i, 1.5], [/\b(and|a také|plus|then|potom)\b/i, 1.25]]
/* How far off his past estimates ran: actual over estimate on his last 40 timed tasks (focus blocks left out). */
function calibration() {
  const b = blob(); if (!b) return null
  const fromFocus = new Set((b.focusSessions || []).map((f) => f && f.ledgerId).filter(Boolean))
  const rows = (b.ledger || []).filter((l) => l && !fromFocus.has(l.id) && l.estimateMin > 0 && l.actualMin > 0).slice(0, 40)
  if (rows.length < 8) return null
  const r = rows.reduce((a, l) => a + l.actualMin, 0) / rows.reduce((a, l) => a + l.estimateMin, 0)
  return Math.max(0.7, Math.min(2.5, r))
}
function localEst(title, cat = 'quick') {
  const base = BASE[cat] || 10, mul = SIGNALS.filter(([re]) => re.test(title)).reduce((a, [, m]) => a * m, 1)
  const len = Math.min(1.4, 1 + Math.max(0, title.trim().split(/\s+/).length - 6) * 0.04), cal = calibration()
  return { minutes: Math.max(5, Math.round((base * mul * len * BUFFER * (cal || 1)) / 5) * 5), cal: !!cal }
}
async function aiReq(body) {
  const pv = C.aiProv(), c = C.AIP[pv], key = C.aiKey()
  if (!key) return { err: 'no-key' }
  try {
    let h = { Authorization: 'Bearer ' + key, 'Content-Type': 'application/json' }
    if (pv === 'zai') { const m = C.REAL.mod || (C.REAL.mod = await import('./data.js?v=' + C.V)); const tk = m.token ? await m.token() : null; h = { ...(tk ? { Authorization: 'Bearer ' + tk } : {}), 'x-zai-key': key, 'Content-Type': 'application/json' } }
    let r = await fetch(c.ep, { method: 'POST', headers: h, body: JSON.stringify({ ...body, ...c.quiet }) })
    if (r.status === 400) r = await fetch(c.ep, { method: 'POST', headers: h, body: JSON.stringify(body) })
    if (r.status === 401 || r.status === 403) return { err: 'bad-key' }
    if (r.status === 429) return { err: 'rate-limit' }
    if (!r.ok) return { err: 'failed' }
    const d = await r.json()
    let raw = (d.choices && d.choices[0] && d.choices[0].message && d.choices[0].message.content) || ''
    raw = raw.replace(/<think>[\s\S]*?<\/think>/gi, ''); const o = raw.search(/<(think|thinking|reasoning)\b/i); if (o !== -1) raw = raw.slice(0, o)
    return { json: JSON.parse(raw.replace(/<\/?(think|thinking|reasoning)>/gi, '').trim() || '{}') }
  } catch (e) { return { err: 'failed' } }
}
async function aiEst(title, cat) {
  const r = await aiReq({ model: C.AIP[C.aiProv()].model, temperature: 0.2, response_format: { type: 'json_object' }, messages: [{ role: 'system', content: 'You estimate how long a personal task realistically takes for one focused person, including the usual friction (finding things, small interruptions). Reply as JSON: {"minutes": <integer 5-1440>}. Round to a sensible 5-minute step. No text outside the JSON.' }, { role: 'user', content: `Task: ${title}\nKind of work: ${cat || 'quick'}` }] })
  const n = r.json && Number(r.json.minutes)
  return Number.isFinite(n) && n > 0 ? Math.max(5, Math.min(1440, Math.round(n / 5) * 5)) : null
}
async function estimateNow(id) {
  const t = taskOf(id); if (!t || subs(t).length) return
  C.toast('Estimating')
  const n = await aiEst(t.title, t.category)
  const l = n ? null : localEst(t.title, t.category)
  const m = n || l.minutes
  await opAt(id, { minutes: m }, `Estimated ${dur(m)}${n ? '' : l.cal ? ', from your own pace' : ', rough local guess'}`)
}
function setEst(id, n) { const t = taskOf(id); if (!t || subs(t).length || !(n >= 1 && n <= 1440) || n === taskMin(t)) return; opAt(id, { minutes: n }, 'Estimate ' + dur(n)) }

/* ---------- adding: words, a time, a length, a day, #project or #work / #personal ---------- */
function matchProjects(q, list) {
  q = fold(q).replace(/[^a-z0-9]/g, '')
  if (!q) return list
  const rank = (p) => { const tg = tagOf(p).replace(/[-_]/g, ''), w = fold(p.name).replace(/['’`]/g, '').split(/[^a-z0-9]+/).filter(Boolean); return tg.startsWith(q) ? 0 : w.some((x) => x.startsWith(q)) ? 1 : tg.includes(q) ? 2 : -1 }
  return list.map((p, i) => ({ p, i, r: rank(p) })).filter((x) => x.r >= 0).sort((a, b) => a.r - b.r || a.i - b.i).map((x) => x.p)
}
const SPT = { work: 'work', personal: 'personal' }
function takeTags(text) {
  let project = null, space = null
  const title = String(text).replace(/(^|\s)#([\p{L}\p{N}_-]+)/gu, (whole, lead, word) => {
    const w = fold(word)
    if (!space && SPT[w]) { space = SPT[w]; return lead }
    if (project) return whole
    const hit = projs().find((p) => tagOf(p) === w); if (!hit) return whole
    project = hit; return lead
  })
  return { title: title.replace(/\s{2,}/g, ' ').trim(), project, space }
}
/* A day counts only where people write a day: at the start or the end, after "on", or beside the time or the
   length. In the middle of a title it is part of the name, so "Watch Friday Night Lights" stays whole. */
function dayIn(s, times) {
  let m = s; times.forEach((x) => { if (x) m = m.replace(x, '\u0001'.repeat(x.length)) })
  m = m.replace(/(^|\s)#[\p{L}\p{N}_-]+/gu, (x) => '\u0001'.repeat(x.length))
  const re = /\b((?:on|by|for|this|next)\s+)?(today|tomorrow|monday|tuesday|wednesday|thursday|friday|saturday|sunday|mon|tues?|wed|thurs?|thu|fri|sat|sun)\b/gi
  for (let x; (x = re.exec(m));) {
    const w = x[2], k = w.toLowerCase(), pre = m.slice(0, x.index), post = m.slice(x.index + x[0].length)
    const named = /^[A-Z]/.test(w) && /^\s+[A-Z]/.test(post) || /\b(black|good|casual)\s+$/i.test(pre) // "Friday Night Lights", "Black Friday"
    const end = /^[\s,.!\u0001]*$/.test(post) || /^\s+(morning|noon|afternoon|evening)[\s,.!\u0001]*$/i.test(post), start = !pre.replace(/[\s\u0001]/g, '')
    const beside = /\u0001\s*$/.test(pre) || /^\s*(?:(?:at|for)\s+)?\u0001/.test(post)
    const ok = x[1] || beside || end || (k === 'today' || k === 'tomorrow' ? !named || start : start && !/^(wed|sat|sun)$/.test(k))
    if (ok && !(named && !x[1] && !beside)) return { i: x.index, n: x[0].length, k }
  }
  return null
}
function parse(str) {
  let s = str.trim(); if (!s) return null
  let at = null, min = null, day = null
  const tm = s.match(/\b(\d{1,2}):(\d{2})\b|\b(\d{1,2})\s*(am|pm)\b/i)
  if (tm) { let h = +(tm[1] ?? tm[3]); const ap = tm[4] && tm[4].toLowerCase(); if (ap === 'pm' && h < 12) h += 12; if (ap === 'am' && h === 12) h = 0; if (h < 24) at = h * 60 + (+tm[2] || 0) }
  const dm = s.match(/\b(\d+)\s*(?:h|hr|hrs)\s*(\d{1,2})\s*(?:m|min|mins)?\b|\b(\d+)\s*(m|min|mins|h|hr|hrs)\b/i); if (dm) min = dm[1] ? +dm[1] * 60 + +dm[2] : /^h/i.test(dm[4]) ? +dm[3] * 60 : +dm[3]
  /* whole day names only: "money", "sunscreen" and "wedding" are not days. "sun", "sat" and "wed" are words too, so alone they count only after "on" or at the end */
  const dd = dayIn(s, [tm && tm[0], dm && dm[0]])
  if (dd) { s = s.slice(0, dd.i) + ' ' + s.slice(dd.i + dd.n); const k = dd.k; if (k === 'today') day = today(); else if (k === 'tomorrow') day = addK(today(), 1); else { const w = ['sun', 'mon', 'tue', 'wed', 'thu', 'fri', 'sat'].indexOf(k.slice(0, 3)); day = addK(today(), (w - new Date().getDay() + 7) % 7) } }
  /* "at", "for" and "on" go only together with the time, length or day they introduce */
  ;[tm && tm[0], dm && dm[0]].forEach((x) => { if (x) s = s.replace(new RegExp('(?:\\b(?:at|for|on)\\s+)?' + x.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + '(?![\\w:])', 'i'), '') })
  const tg = takeTags(s)
  let t = tg.title.replace(/[,\s]+$/, '').replace(/\s{2,}/g, ' ').trim()
  return { t: t.charAt(0).toUpperCase() + t.slice(1), at, min, day, project: tg.project, space: tg.space }
}
/* where: todo (the To do box), cmd (Cmd+K), or a clock time on the plan day */
async function addTask(str, where, atMin) {
  const p = parse(str); if (!p || !p.t) return false
  const s1 = sel(), fp = !p.project && s1.length === 1 && s1[0] !== 'unsorted' ? projs().find((x) => x.id === s1[0]) : null
  const proj = p.project || fp
  const space = proj ? proj.space : p.space || (ws() !== 'all' ? ws() : 'personal')
  const at = atMin != null ? atMin : p.at != null ? p.at : S().addAt != null ? S().addAt : null
  S().addAt = null
  const date = p.day || (at != null ? (where === 'cmd' && !p.day ? today() : planDay()) : null)
  const est = p.min ? null : localEst(p.t)
  const args = { title: p.t, space, ...(proj ? { project: tagOf(proj) } : {}), minutes: Math.min(1440, p.min || est.minutes), ...(date ? { date } : { list: 'backlog' }), ...(at != null ? { at: toHM(at) } : {}) }
  const r = await op('add_task', args)
  if (!r.ok) return false
  C.toast(`Added ${short(p.t)}${date ? `, ${dayWord(date)}${at != null ? ' at ' + toHM(at) : ''}` : ' to To do'}, ${dur(args.minutes)}`)
  if (!p.min && C.aiKey()) aiEst(p.t).then((n) => {
    const t = tasksAll().filter((x) => !x.done && x.title === p.t).sort((a, b) => (b.addedAt || 0) - (a.addedAt || 0))[0]
    if (n && t && !subs(t).length && t.estimateMin === args.minutes && n !== args.minutes) opAt(t.id, { minutes: n }, `Estimated ${dur(n)}: ${short(p.t)}`)
  })
  return true
}
const dayWord = (k) => (k === today() ? 'today' : k === addK(today(), 1) ? 'tomorrow' : parseK(k).toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric' }))

/* ---------- the #tag listbox under a text field ---------- */
const TAGIN = { tdIn: ['tq'], cmdIn: ['q'], pfTitle: ['sheet'] }
const tagVal = (id) => (id === 'pfTitle' ? (S().pl_sheet && S().pl_sheet.f ? S().pl_sheet.f.title : '') : S()[TAGIN[id][0]] || '')
function setTagVal(id, v) { if (id === 'pfTitle') { if (S().pl_sheet && S().pl_sheet.f) S().pl_sheet.f.title = v } else S()[TAGIN[id][0]] = v }
function activeTag(text, caret) {
  let i = caret; while (i > 0 && /[\p{L}\p{N}_-]/u.test(text[i - 1])) i--
  if (i === 0 || text[i - 1] !== '#') return null
  const h = i - 1; if (h > 0 && !/\s/.test(text[h - 1])) return null
  return { start: h, query: text.slice(i, caret) }
}
function tagOpts() {
  const id = S().pl_tagIn; if (!id) return null
  const v = tagVal(id), caret = Math.min(S().pl_caret ?? v.length, v.length), at = activeTag(v, caret)
  if (!at || S().pl_tagX === at.start) return null
  if (id === 'cmdIn' && !v.slice(0, at.start).trim()) return null
  const sp = id === 'pfTitle' && S().pl_sheet ? S().pl_sheet.f.space : ws() !== 'all' ? ws() : 'personal'
  const list = [...projs().filter((p) => p.space === sp), ...projs().filter((p) => p.space !== sp)]
  const o = matchProjects(at.query, list).slice(0, 6).map((p) => ({ k: 'p', p, tag: tagOf(p) }))
  Object.keys(SPT).filter((w) => w.startsWith(fold(at.query))).forEach((w) => { if (!o.some((x) => x.tag === w)) o.push({ k: 's', tag: w }) })
  const typed = cleanTag(at.query)
  if (typed && !list.some((p) => tagOf(p).startsWith(typed)) && !SPT[typed]) { const nm = at.query.replace(/[-_]+/g, ' ').trim(); o.push({ k: 'new', tag: typed, name: nm.charAt(0).toUpperCase() + nm.slice(1), sp }) }
  return o.length ? { at, caret, o, id } : null
}
function tagPop() {
  const st = tagOpts(); if (!st) return ''
  const hi = Math.min(S().pl_tagHi || 0, st.o.length - 1)
  return `<div class="flb tagpop" id="tagpop" role="listbox" aria-label="Projects" data-for="${st.id}">${st.o.map((x, i) => `<button type="button" role="option" tabindex="-1" aria-selected="${i === hi}" data-act="pl_tagpick" data-v="${i}">${x.k === 'p' ? `<i class="tdot" style="--pc:${hueOf(x.p)}"></i><b>#${esc(x.tag)}</b><span>${esc(x.p.name)}${x.p.space === 'work' ? ', Work' : ''}</span>` : x.k === 's' ? `<i class="tdot" style="--pc:${C.WCOL(x.tag === 'work' ? 'W' : 'P')}"></i><b>#${x.tag}</b><span>Workspace</span>` : `<i class="tdot plus">${C.I('plus', 11)}</i><b>#${esc(x.tag)}</b><span>New project in ${x.sp === 'work' ? 'Work' : 'Personal'}</span>`}</button>`).join('')}</div>`
}
async function tagPick(i) {
  const st = tagOpts(); if (!st) return
  const x = st.o[i]; if (!x) return
  const put = (tag) => {
    const v = tagVal(st.id), after = v.slice(st.caret), next = `${v.slice(0, st.at.start)}#${tag}${after.startsWith(' ') ? '' : ' '}${after}`
    setTagVal(st.id, next); S().pl_caret = st.at.start + tag.length + 2; S().pl_tagHi = 0
    C.render(); const el = document.getElementById(st.id); if (el) { el.value = next; el.focus(); el.setSelectionRange(S().pl_caret, S().pl_caret) }
  }
  if (x.k !== 'new') return put(x.tag)
  const r = await op('add_project', { name: x.name, space: x.sp }); if (!r.ok) return
  const p = projs().find((q) => fold(q.name) === fold(x.name))
  if (p && tagOf(p) !== x.tag) await op('set_project_tag', { id: p.id, tag: x.tag })
  C.toast(`New project ${x.name}`)
  put(p ? tagOf(projs().find((q) => q.id === p.id) || p) : x.tag)
}
/* keydown on a tag field: arrows move, Enter or Tab take, Escape leaves the text alone */
function tagKey(e) {
  const st = tagOpts(); if (!st || e.target.id !== st.id) return false
  const n = st.o.length, hi = Math.min(S().pl_tagHi || 0, n - 1)
  if (e.key === 'ArrowDown') { S().pl_tagHi = (hi + 1) % n } else if (e.key === 'ArrowUp') { S().pl_tagHi = (hi - 1 + n) % n }
  else if (e.key === 'Enter' && st.o[hi].k !== 'new' && st.o[hi].tag === cleanTag(st.at.query)) return false // the tag is already complete: Enter adds the task
  else if (e.key === 'Enter' || e.key === 'Tab') { e.preventDefault(); e.stopPropagation(); tagPick(hi); return true }
  else if (e.key === 'Escape') { S().pl_tagX = st.at.start } else return false
  e.preventDefault(); e.stopPropagation(); C.render(); return true
}
function tagTrack(el) {
  if (!el || !TAGIN[el.id]) return
  const was = JSON.stringify([S().pl_tagIn, !!tagOpts()])
  S().pl_tagIn = el.id; S().pl_caret = el.selectionStart ?? el.value.length
  if (S().pl_tagX != null && !el.value.includes('#')) S().pl_tagX = null
  return was !== JSON.stringify([S().pl_tagIn, !!tagOpts()])
}

/* ---------- the Line: src/line.ts ---------- */
const NO_EST = 30
function layoutDay(list, now) {
  const busy = [], out = []
  const take = (t, s, pinned) => { const g = !(taskMin(t) > 0 && isEst(t)), d = g ? NO_EST : taskMin(t); out.push({ id: t.id, s, d, pinned, guess: g, t }); busy.push([s, s + d]) }
  list.filter((t) => t.at).forEach((t) => take(t, fromHM(t.at), true))
  const fits = (s, d) => busy.every(([a, b]) => s + d <= a || s >= b)
  const firstFree = (from, d) => { let s = from; for (let i = 0; i < 200; i++) { if (fits(s, d)) return s; s = Math.max(s + 5, ...busy.filter(([a, b]) => s < b && s + d > a).map(([, b]) => b)) } return s }
  const rank = (t) => { const i = SLOTS.findIndex((x) => x[0] === t.slot); return i < 0 ? SLOTS.length : i }
  const nf = now == null ? 0 : Math.ceil(now / 5) * 5
  list.filter((t) => !t.at).map((t, i) => ({ t, i })).sort((a, b) => Number(b.t.done) - Number(a.t.done) || rank(a.t) - rank(b.t) || a.i - b.i).forEach(({ t }) => {
    const sl = SLOTS.find((x) => x[0] === t.slot); let from = sl ? sl[3] : 480
    if (!t.done && now != null) from = Math.max(from, nf)
    take(t, firstFree(from, isEst(t) && taskMin(t) > 0 ? taskMin(t) : NO_EST), false)
  })
  return out.sort((a, b) => a.s - b.s || Number(b.pinned) - Number(a.pinned))
}
function placeAt(items, id, start, d) {
  const s0 = Math.max(0, Math.min(1425, Math.round(start / 5) * 5)), w = [{ id, at: toHM(s0) }]
  let end = s0 + d
  items.filter((x) => x.id !== id && x.pinned && !x.t.done && x.s >= s0).sort((a, b) => a.s - b.s).forEach((x) => {
    if (x.s < end) { const ns = Math.min(1425, end); w.push({ id: x.id, at: toHM(ns) }); end = ns + x.d } else end = Math.max(end, x.s + x.d)
  })
  return w
}
const lineItems = () => layoutDay(scoped().filter((t) => onDay(t)), planDay() === today() ? nowMin() : null)

/* ---------- pieces of a row ---------- */
const GRIP = '<svg class="grip" viewBox="0 0 24 24" aria-hidden="true"><circle cx="9" cy="6" r="1.4"/><circle cx="15" cy="6" r="1.4"/><circle cx="9" cy="12" r="1.4"/><circle cx="15" cy="12" r="1.4"/><circle cx="9" cy="18" r="1.4"/><circle cx="15" cy="18" r="1.4"/></svg>'
const tagChip = (t) => { const p = projOf(t); return p ? `<button class="ptag press" data-act="pl_ptag" data-v="${p.id}" style="--pc:${hueOf(p)}" title="Show only ${esc(p.name)}">#${esc(tagOf(p))}</button>` : '' }
const goalChip = (t) => { const g = goalOf(t); return g ? `<span class="pgoal" title="Finishing this adds ${t.goalAmt || 1} to ${esc(g.name)}">${esc(short(g.name, 22))} +${t.goalAmt || 1}</span>` : '' }
function stepsChip(t) {
  const n = subs(t).length; if (!n) return ''
  const o = !!(S().pl_exp || {})[t.id]
  return `<button class="psteps press" data-act="pl_exp" data-v="${t.id}" aria-expanded="${o}">${n ? `${subs(t).filter((x) => x.done).length} of ${n} steps` : 'Add steps'}${C.I('down', 12)}</button>`
}
function estChip(t, compact) {
  if (subs(t).length) return `<span class="chip num" title="The sum of the steps">${dur(taskMin(t))}</span>`
  if (S().est === t.id) return `<input id="estIn" class="chip estin num" data-est="${t.id}" value="${isEst(t) ? taskMin(t) : ''}" inputmode="numeric" autocomplete="off" spellcheck="false" aria-label="Estimate, for example 45, 1h 30 or 90m">`
  return `<button class="chip num press${isEst(t) ? '' : ' noest'}" data-act="est" data-v="${t.id}" aria-label="Change the estimate" title="Change the estimate">${isEst(t) ? dur(taskMin(t)) : compact ? C.I('hour', 14) : 'no estimate'}</button>`
}
const titleSpan = (t) => `<span class="tl${(S().pl_tx || {})[t.id] ? ' open' : ''}" data-act="pl_tx" data-v="${t.id}">${lk(t.title)}</span>`
function logRow(t, k) {
  const L = S().pl_log; if (!L || L.id !== t.id || (L.k || 0) !== (k || 0)) return ''
  const s = k ? subs(t)[k - 1] : null; if (k && !s) return ''
  const est = s ? s.estimateMin || 15 : taskMin(t) || 30, tr = tracked(s ? s.title : t.title)
  const chips = [...new Set([Math.max(1, Math.round(est / 2)), est, est * 2])].filter((m) => m !== tr && m <= 1440)
  return `<form class="plog" data-form="pl_log" data-v="${t.id}|${k || 0}"><span>How long did it take?</span>${tr ? `<button type="button" class="pill w press" data-act="pl_logm" data-v="${t.id}|${k || 0}|${tr}">${dur(tr)} tracked</button>` : ''}${chips.map((m) => `<button type="button" class="pill m press" data-act="pl_logm" data-v="${t.id}|${k || 0}|${m}">${dur(m)}</button>`).join('')}<input class="plogin num" inputmode="numeric" placeholder="min" aria-label="Minutes it took" autocomplete="off"><button type="button" class="pill m press" data-act="pl_logskip" data-v="${t.id}|${k || 0}">${k ? 'Skip' : 'Skip'}</button></form>`
}
function stepList(t) {
  if (!(S().pl_exp || {})[t.id]) return ''
  const ed = S().pl_sedit
  const rows = subs(t).map((s, i) => {
    const k = i + 1
    if (ed && ed.id === t.id && ed.k === k) return `<form class="pst edit" data-form="pl_sedit" data-v="${t.id}|${k}"><input name="t" value="${esc(s.title)}" aria-label="Step name" autocomplete="off"><input name="m" class="num" value="${s.estimateMin || ''}" inputmode="numeric" aria-label="Minutes for this step" autocomplete="off"><button class="pill w press">Save</button><button type="button" class="pill m press" data-act="pl_sedit" data-v="">Cancel</button></form>`
    const fig = s.done && s.actualMin != null ? `${dur(s.estimateMin)} to ${dur(s.actualMin)}` : dur(s.estimateMin || 0)
    return `<div class="pst${s.done ? ' on' : ''}" data-k="st${t.id}${i}"><button class="press" data-act="pl_stick" data-v="${t.id}|${k}" aria-label="${s.done ? 'Not done' : 'Done'}: ${esc(s.title)}" style="display:contents">${C.CK}</button><span class="pstt"><span class="tl">${lk(s.title)}</span></span><span class="chip num">${fig}</span>${!s.done && !t.done ? `<button class="ibs press" data-act="pl_sfocus" data-v="${t.id}|${k}" aria-label="Focus on this step" title="Focus ${dur(s.estimateMin || 15)} on this step">${C.I('play', 13)}</button><button class="ibs press" data-act="pl_sedit" data-v="${t.id}|${k}" aria-label="Edit step" title="Edit">${C.I('pen', 14)}</button><button class="ibs press" data-act="pl_sdel" data-v="${t.id}|${k}" aria-label="Remove step" title="Remove">${C.I('x', 14)}</button>` : ''}</div>${logRow(t, k)}`
  }).join('')
  const add = t.done ? '' : `<form class="pst add" data-form="pl_sadd" data-v="${t.id}"><i>${C.I('plus', 13)}</i><input name="t" placeholder="${subs(t).length ? 'Add a step' : 'Add a first step'}" aria-label="New step" autocomplete="off"><input name="m" class="num" placeholder="min" inputmode="numeric" aria-label="Minutes for the new step" autocomplete="off"><button class="pill m press">Add</button></form>`
  return `<div class="psteps-l">${rows}${add}</div>`
}
function rowMenu(t) {
  if (S().pl_open !== t.id) return ''
  const tid = t.id, del = `<button class="pill m press del${S().delArm === tid ? ' arm' : ''}" data-act="del" data-v="${tid}">${S().delArm === tid ? 'Sure? Delete it' : 'Delete'}</button>`
  if (t.done) return `<div class="tr-menu">${del}</div>`
  const isNext = nextUp() && nextUp().id === tid
  const mv = S().pl_mv === tid
  let out = `<div class="tr-menu">${!isNext && onDay(t) ? `<button class="pill m press" data-act="pl_next" data-v="${tid}">Make it next up</button>` : ''}<button class="pill m press" data-act="pl_edit" data-v="${tid}">Edit</button><button class="pill m press" data-act="pl_bd" data-v="${tid}">Break it down</button><button class="pill m press" data-act="pl_addstep" data-v="${tid}">Add a step</button>${subs(t).length ? '' : `<button class="pill m press" data-act="pl_estnow" data-v="${tid}">Estimate the time</button>`}<button class="pill m press" data-act="pl_mv" data-v="${tid}" aria-expanded="${mv}">Move and file${C.I('down', 13)}</button>${del}</div>`
  if (mv) {
    const g = (label, body) => (body ? `<div class="pmv-g"><span class="plbl">${label}</span><div>${body}</div></div>` : '')
    const cur = t.slot || 'any'
    const part = t.list === 'today' ? BUCKETS.map(([k, l]) => `<button class="pill ${cur === k ? 'w' : 'm'} press" data-act="pl_slot" data-v="${tid}|${k}">${l}</button>`).join('') : ''
    const day = `${!onDay(t, addK(today(), 1)) ? `<button class="pill m press" data-act="tom" data-v="${tid}">Move to tomorrow</button>` : ''}${t.at ? `<button class="pill m press" data-act="pl_noat" data-v="${tid}">Remove the set time</button>` : ''}${t.list === 'today' ? `<button class="pill m press" data-act="unplan" data-v="${tid}">Back to the list</button>` : `<button class="pill m press" data-act="pull" data-v="${tid}">Plan for ${dayWord(planDay())}</button>`}`
    const gl = goalsRun().map((gg) => `<button class="pill ${t.goalId === gg.id ? 'w' : 'm'} press" data-act="pl_goal" data-v="${tid}|${gg.id}">${t.goalId === gg.id ? 'Stop counting toward ' + esc(short(gg.name, 24)) : esc(short(gg.name, 24)) + ' +' + amtFrom(t.title)}</button>`).join('')
    const inSp = projs().filter((p) => p.space === t.space)
    const pj = inSp.length ? `${t.projectId ? `<button class="pill m press" data-act="pl_proj" data-v="${tid}|">No project</button>` : ''}${inSp.filter((p) => p.id !== t.projectId).map((p) => `<button class="pill m press" data-act="pl_proj" data-v="${tid}|${p.id}"><i class="tdot" style="--pc:${hueOf(p)}"></i>${esc(p.name)}</button>`).join('')}` : ''
    const sp = `<button class="pill m press" data-act="pl_space" data-v="${tid}|${t.space === 'work' ? 'personal' : 'work'}">Move to ${t.space === 'work' ? 'Personal' : 'Work'}</button>`
    out += `<div class="pmv">${g('Part of the day', part)}${g('Day', day)}${g('Counts toward', gl)}${g('Project', pj)}${g('Workspace', sp)}</div>`
  }
  return out
}
function focusBtn(t) { return t.done || planDay() !== today() ? '' : `<button class="ibs press" data-act="focusOn" data-v="${t.id}" aria-label="Focus on it" title="${isEst(t) ? 'Focus ' + dur(taskMin(t)) : 'Focus'}">${C.I('play', 15)}</button>` }
function dayRow(t) {
  const fl = S().flash && S().flash.includes(t.id)
  const meta = [tagChip(t), t.at ? `<span class="pat num">${t.at}</span>` : '', goalChip(t), stepsChip(t)].filter(Boolean).join('')
  return `<div class="pi" data-k="d-${t.id}"><div class="tr${t.done ? ' on' : ''}${fl ? ' flash' : ''}" data-drag="${t.id}" style="--c:${colOf(t)}">${GRIP}<button class="press" data-act="done" data-v="${t.id}" aria-label="${t.done ? 'Not done' : 'Done'}" style="display:contents">${C.CK}</button><span class="t">${titleSpan(t)}${meta ? `<span class="m pm">${meta}</span>` : ''}</span>${estChip(t)}${focusBtn(t)}<button class="ibs press" data-act="more" data-v="${t.id}" aria-label="More" aria-expanded="${S().pl_open === t.id}">${C.I('dots', 18)}</button></div>${logRow(t, 0)}${rowMenu(t)}${stepList(t)}</div>`
}
function todoRow(t) {
  const fl = S().flash && S().flash.includes(t.id), age = t.createdAt ? daysSince(t.createdAt) : 0, n = subs(t).length
  const meta = [`<span>${t.space === 'work' ? 'Work' : 'Personal'}</span>`, monthTag(t), tagChip(t), goalChip(t), age > 0 ? `<span class="page${age > 30 ? ' stale' : ''}" title="On the list since ${t.createdAt}">${age === 1 ? '1 day' : age + ' days'}</span>` : '', t.carried ? `<span class="pcar" title="Carried to the next day ${t.carried} times">carried ${t.carried}x</span>` : '', n ? `<button class="psteps press" data-act="pl_exp" data-v="${t.id}" aria-expanded="${!!(S().pl_exp || {})[t.id]}">${subs(t).filter((x) => x.done).length}/${n}${C.I('down', 12)}</button>` : ''].filter(Boolean).join('')
  return `<div class="pi" data-k="q-${t.id}"><div class="tr${fl ? ' flash' : ''}" data-drag="${t.id}" style="--c:${colOf(t)}">${GRIP}<span class="t">${titleSpan(t)}<span class="m pm">${meta}</span></span>${estChip(t, true)}<button class="ibs press" data-act="pl_edit" data-v="${t.id}" aria-label="Edit" title="Edit">${C.I('pen', 15)}</button><button class="ibs press del${S().delArm === t.id ? ' arm' : ''}" data-act="del" data-v="${t.id}" aria-label="${S().delArm === t.id ? 'Click again to delete' : 'Delete'}" title="${S().delArm === t.id ? 'Click again to delete' : 'Delete'}">${C.I('trash', 15)}</button><button class="ibs press" data-act="pull" data-v="${t.id}" aria-label="Plan it for ${dayWord(planDay())}" title="Plan it for ${dayWord(planDay())}">${C.I('arrow', 17)}</button></div>${stepList(t)}</div>`
}

/* ---------- the day ---------- */
const slotRank = (t) => { const i = SLOTS.findIndex((x) => x[0] === t.slot); return i < 0 ? 4 : i }
const dayList = () => scoped().filter((t) => onDay(t))
const dayOpen = () => dayList().filter((t) => !t.done).sort((a, b) => slotRank(a) - slotRank(b) || (a.at || '99').localeCompare(b.at || '99'))
function nextUp() { const o = dayOpen(), pick = (S().pl_next || {})[planDay()]; return o.find((t) => t.id === pick) || o[0] || null }
function nextStrip() {
  const t = nextUp(), list = dayList(), isT = planDay() === today()
  if (!t) return `<div class="pnext empty" data-drop="next"><span class="pnk">${isT ? 'Next' : 'First'}</span><div class="pnt"><b>${list.length ? 'Everything planned is done' : 'Nothing planned for ' + dayWord(planDay())}</b><span>${list.length ? 'Pull one more from the list, or call it a day.' : 'Pull something from To do with its arrow, or drag it here.'}</span></div></div>`
  const p = projOf(t), meta = [dur(taskMin(t)) + (isEst(t) ? '' : ', no estimate'), p ? '#' + tagOf(p) : '', t.at ? t.at : t.slot ? BUCKETS.find((x) => x[0] === t.slot)[1] : 'Anytime', subs(t).length ? `${subs(t).filter((x) => x.done).length} of ${subs(t).length} steps` : ''].filter(Boolean).join(', ')
  return `<div class="pi" data-k="nx-${t.id}"><div class="pnext${S().flash && S().flash.includes(t.id) ? ' flash' : ''}" data-drop="next"><span class="pnk">${isT ? 'Next' : 'First'}</span><div class="pnt"><b>${lk(t.title)}</b><span>${esc(meta)}</span></div><div class="pna">${isT ? `<button class="pill w press" data-act="focusOn" data-v="${t.id}">${C.I('play', 13)}Focus${isEst(t) ? ' ' + dur(taskMin(t)) : ''}</button>` : ''}<button class="pill m press" data-act="done" data-v="${t.id}">${C.I('habits', 14)}Done</button><button class="ibs press" data-act="pl_nmore" data-v="${t.id}" aria-label="More" aria-expanded="${S().pl_open === 'nx' + t.id}">${C.I('dots', 18)}</button></div></div>${logRow(t, 0)}${S().pl_open === 'nx' + t.id ? rowMenu({ ...t, id: t.id, _nx: 1 }).replace(/^/, '') : ''}</div>`
}
function sections() {
  const k = planDay(), list = dayList(), isT = k === today(), nm = nowMin(), fold_ = S().pl_fold || {}
  const curSec = isT ? (SLOTS.find((x) => nm >= x[3] && nm < x[4]) || [null])[0] : null
  return BUCKETS.map(([id, l, hint, a, b]) => {
    const ts = list.filter((t) => (t.slot || 'any') === id).sort((x, y) => Number(x.done) - Number(y.done) || (x.at || '99').localeCompare(y.at || '99') || (x.addedAt || 0) - (y.addedAt || 0))
    const open = ts.filter((t) => !t.done), tot = ts.reduce((s, t) => s + taskMin(t), 0), used = open.reduce((s, t) => s + taskMin(t), 0)
    if (id === 'any' && !ts.length) return ''
    const over = id !== 'any' ? used - (b - a) : 0, shut = !!fold_[id] && ts.length > 0
    const free = id === curSec ? Math.max(0, b - Math.max(nm, a) - used) : 0, atq = Math.ceil((nm + used) / 15) * 15
    const adding = S().pl_addAt && S().pl_addAt.sec === id
    return `<div class="sec${shut ? ' shut' : ''}" data-drop="${id}" data-k="sec-${id}"><div class="sec-h"><button class="pfold press" data-act="pl_fold" data-v="${id}" aria-expanded="${!shut}" ${ts.length ? '' : 'disabled'}>${C.I('down', 14)}<h3>${l}</h3></button><span class="sub">${hint}</span>${over > 0 ? `<span class="x pover num" title="More planned than this part of the day holds">over by ${dur(over)}</span>` : tot ? `<span class="x sub num">${shut ? `${ts.length} ${ts.length === 1 ? 'task' : 'tasks'}, ` : ''}${dur(tot)}</span>` : ''}</div>
  ${shut ? '' : ts.map(dayRow).join('') || (id === curSec ? '' : '<div class="drop">Drop a task here.</div>')}
  ${id === curSec && !shut ? (adding ? addAtForm(S().pl_addAt.at) : `<div class="free">Free <b class="num">${dur(free)}</b> until ${b >= 1440 ? 'midnight' : toHM(b)}<button class="pill press" data-act="pl_addat" data-v="${id}|${Math.min(atq, 1425)}">${C.I('plus', 14)}Add at ${toHM(Math.min(atq, 1425))}</button></div>`) : ''}</div>`
  }).join('')
}
const addAtForm = (at) => `<form class="pin padd" data-form="pl_addat" data-v="${at}">${C.I('plus', 16)}<input id="plAddIn" placeholder="What goes at ${toHM(at)}?" aria-label="New task at ${toHM(at)}" autocomplete="off"><button class="go" aria-label="Add">${C.I('plus', 16)}</button></form>`
function lineView() {
  const isT = planDay() === today(), now = nowMin(), items = lineItems(), H = (d) => Math.max(46, Math.min(240, Math.round(d * 0.8)))
  const raw = [], lead = isT ? Math.max(360, Math.ceil(now / 15) * 15) : 360
  if (!items.length) raw.push({ k: 'gap', s: lead, e: 1440 })
  else if (items[0].s - lead >= 15) raw.push({ k: 'gap', s: lead, e: items[0].s })
  let reach = 0
  items.forEach((it, i) => { raw.push({ k: 'task', it }); reach = Math.max(reach, it.s + it.d); const nx = items[i + 1]; if (!nx) { if (1440 - reach >= 15) raw.push({ k: 'gap', s: reach, e: 1440 }); return } if (nx.s - reach >= 15) raw.push({ k: 'gap', s: reach, e: nx.s }) })
  const cuts = [720, 840, 1080], spans = []
  for (const b of raw) { if (b.k !== 'gap') { spans.push(b); continue } let f = b.s; for (const c of cuts) if (c > f && c < b.e) { spans.push({ k: 'gap', s: f, e: c }); f = c } spans.push({ k: 'gap', s: f, e: b.e }) }
  let last = '', out = ''
  const nowL = (p, px) => (p == null ? '' : `<div class="plnow" style="top:${px ? p * px + 'px' : p * 100 + '%'}"><span class="num">${toHM(now)}</span></div>`)
  for (const b of spans) {
    const st = b.k === 'task' ? b.it.s : b.s, sl = [...SLOTS].reverse().find((x) => st >= x[3]) || SLOTS[0]
    if (sl[0] !== last) { out += `<div class="plslot"><b>${sl[1]}</b><span>${sl[2]}</span><i></i></div>`; last = sl[0] }
    if (b.k === 'task') {
      const { it } = b, t = it.t, e = it.s + it.d, h = H(it.d), live = isT && !t.done && now >= it.s && now < e, pct = live ? (now - it.s) / it.d : null
      out += `<div class="pi" data-k="l-${t.id}"><div class="plrow pltask${t.done ? ' on' : ''}${it.pinned ? '' : ' flex'}${S().flash && S().flash.includes(t.id) ? ' flash' : ''}" data-drag="${t.id}" data-drop="lt" data-s="${it.s}" data-e="${e}" style="--c:${colOf(t)}"><div class="pltc num">${toHM(it.s)}</div><div class="plrail"><i style="height:${h}px${live ? `;--p:${Math.round(pct * 100)}%` : ''}"${live ? ' class="live"' : ''}></i></div><div class="plcard g clear" style="min-height:${h}px"><button class="press" data-act="done" data-v="${t.id}" aria-label="${t.done ? 'Not done' : 'Done'}" style="display:contents">${C.CK}</button><span class="t">${titleSpan(t)}<span class="m pm">${tagChip(t)}<span class="num">${toHM(it.s)} to ${toHM(e)}, ${it.guess ? 'no estimate yet' : dur(it.d)}</span>${stepsChip(t)}${!it.pinned && !t.done ? '<span class="pflex" title="No set time. It moves with the day until you drag it somewhere.">Flexible</span>' : ''}${live ? `<span class="pleft">${dur(e - now)} left</span>` : ''}</span></span>${focusBtn(t)}${!t.done && it.pinned ? `<button class="ibs press" data-act="pl_noat" data-v="${t.id}" aria-label="Remove the set time" title="Remove the set time">${C.I('clockx', 16)}</button>` : ''}<button class="ibs press" data-act="more" data-v="${t.id}" aria-label="More">${C.I('dots', 18)}</button></div>${nowL(pct, h)}<i class="pldrop"></i></div>${logRow(t, 0)}${rowMenu(t)}${stepList(t)}</div>`
    } else {
      const g = isT && now >= b.e, from = isT && now > b.s && !g ? Math.ceil(now / 5) * 5 : b.s
      if (g) { out += `<div class="plrow plgap gone"><div class="pltc"></div><div class="plrail"></div><div class="plgc"><span>Free ${dur(b.e - b.s)}</span></div></div>`; continue }
      const adding = S().pl_addAt && S().pl_addAt.sec === 'line' && S().pl_addAt.at === from
      out += `<div class="plrow plgap" data-drop="gap" data-s="${from}" data-e="${b.e}" data-k="g${from}"><div class="pltc"></div><div class="plrail"></div><div class="plgc">${adding ? addAtForm(from) : `<span>Free <b class="num">${dur(b.e - from)}</b>${b.e === 1440 ? ' until midnight' : ''}</span><button class="pill press" data-act="pl_addat" data-v="line|${from}">${C.I('plus', 14)}Add at ${toHM(from)}</button>`}</div>${nowL(isT && now >= b.s && now < b.e ? (now - b.s) / Math.max(1, b.e - b.s) : null)}<i class="pldrop"></i></div>`
    }
  }
  return `<div class="pline">${out}</div>`
}

/* ---------- the To do list ---------- */
function todoList() {
  const q = takeTags(S().tq || '')
  const qt = q.title.toLowerCase()
  const pool = scoped().filter((t) => !t.done && t.list === 'backlog')
  const shown = pool.filter((t) => (!qt || t.title.toLowerCase().includes(qt)) && (!q.project || t.projectId === q.project.id) && (!q.space || t.space === q.space))
  const nw = (a, b) => (b.addedAt || 0) - (a.addedAt || 0), s = S().sort
  const sorted = shown.sort(s === 'old' ? (a, b) => -nw(a, b) : s === 'post' ? (a, b) => (b.carried || 0) - (a.carried || 0) || -nw(a, b) : s === 'long' ? (a, b) => taskMin(b) - taskMin(a) || nw(a, b) : s === 'short' ? (a, b) => taskMin(a) - taskMin(b) || nw(a, b) : nw)
  return { pool, sorted }
}
function filterBar() {
  const s = sel(); if (!s.length) return ''
  const live = (t) => inWs(t.space) && !t.done && (t.list === 'backlog' || t.list === 'today')
  const hidden = tasksAll().filter((t) => live(t) && !inSel(t)).length
  const names = s.map((id) => (id === 'unsorted' ? 'Unsorted' : (projs().find((p) => p.id === id) || {}).name || 'a project'))
  return `<div class="ret pfbar" role="status"><span>Showing only <b>${esc(names.join(', '))}</b>. ${hidden} ${hidden === 1 ? 'task is' : 'tasks are'} hidden.</span><div class="ract"><button class="pill m press" data-act="pl_projall">Show everything</button></div></div>`
}

/* ---------- the page ---------- */
function tPlan() {
  const b = blob()
  if (!b) return '<div class="in"><section class="card g" style="padding:22px"><p class="sub">Loading</p></section></div>'
  const k = planDay(), list = dayList(), isT = k === today()
  const dayMin = list.reduce((a, t) => a + taskMin(t), 0), done = list.filter((t) => t.done)
  const worked = list.reduce((a, t) => (t.done ? a + (actualOf(t) ?? taskMin(t)) : a + subs(t).filter((x) => x.done).reduce((n, x) => n + (x.actualMin ?? x.estimateMin ?? 0), 0)), 0)
  const logged = list.some((t) => actualOf(t) != null || subs(t).some((x) => x.actualMin != null))
  const saved = list.reduce((a, t) => { if (subs(t).length) return a + subs(t).reduce((n, x) => n + (x.done && x.actualMin != null ? (x.estimateMin || 0) - x.actualMin : 0), 0); const ac = actualOf(t); return a + (t.done && ac != null ? taskMin(t) - ac : 0) }, 0)
  const cap = 1080, over = dayMin - cap
  const segs = dayMin ? [...list].sort((a, c) => Number(c.done) - Number(a.done)).map((t) => `<i class="${t.done ? 'f' : ''}" style="width:${(taskMin(t) / dayMin) * 100}%;${t.done ? '' : `--pc:${colOf(t)}`}" title="${esc(short(t.title, 50))}"></i>`).join('') : ''
  const { pool, sorted } = todoList()
  const s1 = sel(), plab = !s1.length ? 'All projects' : s1.length === 1 ? (s1[0] === 'unsorted' ? 'Unsorted' : (projs().find((p) => p.id === s1[0]) || {}).name || 'Project') : s1.length + ' projects'
  const mode = S().pl_mode === 'line' ? 'line' : 'list'
  const dayIdx = [6, 7, 8, 9, 10, 11, 12]
  return `<div class="in"><div class="plan3">
 <div class="pcolA">
  <section class="card g ptoday" style="--i:1"><div class="ch"><h3>${isT ? 'Today' : C.DAYS[S().pday].l + ' ' + C.DAYS[S().pday].n}</h3><span class="x sub num">${done.length} of ${list.length} done</span></div>
   ${segs ? `<div class="psegs" role="img" aria-label="${dur(done.reduce((a, t) => a + taskMin(t), 0))} of ${dur(dayMin)} done">${segs}</div>` : ''}
   <div class="stat"><div class="st big${over > 0 ? ' warn' : ''}"><b class="num">${hmin(dayMin)}</b><span>${over > 0 ? `planned, ${dur(over)} more than the day holds` : 'planned'}</span></div><div class="st"><b class="num">${hmin(worked)}</b><span>worked</span></div><div class="st${logged && saved < 0 ? ' warn' : ''}"><b class="num">${logged ? (saved >= 0 ? '+' : '-') + dur(Math.abs(saved)) : hmin(0)}</b><span>saved</span></div></div>
   <button class="pill m press pdays" data-act="pl_dayp" data-v="${addK(today(), -1)}">${C.I('hour', 14)}Past days</button></section>
  ${C.weekCard()}
 </div>
 <section class="card g daycol" style="--i:3">${C.meetBar ? C.meetBar() : ''}
  <div class="seg g clear dayseg" data-seg>${dayIdx.map((i) => `<button data-act="pday" data-v="${i}" data-drop="day:${i}" aria-pressed="${S().pday === i}"><b class="num">${C.DAYS[i].n}</b><small>${i === C.TODAY ? 'Today' : i === C.TODAY + 1 ? 'Tmrw' : C.DAYS[i].l}</small></button>`).join('')}<i class="lens g"></i></div>
  <div class="ptools">${nextStrip()}<div class="seg g clear pmode" data-seg role="tablist" aria-label="How to show the day"><button data-act="pl_mode" data-v="list" aria-pressed="${mode === 'list'}">Parts</button><button data-act="pl_mode" data-v="line" aria-pressed="${mode === 'line'}">Line</button><i class="lens g"></i></div></div>
  <div class="dsc">${mode === 'line' ? lineView() : `<div class="psecs">${sections()}</div>`}</div></section>
 <section class="card g todo" style="--i:4" data-drop="todo"><div class="ch"><h3>To do</h3><span class="cnt num">${pool.length}</span>
   <div class="x pchs2"><div class="sel"><button class="press" id="plProjB" data-act="pl_menu" data-v="proj" aria-haspopup="listbox" aria-expanded="${S().pl_menu === 'proj'}" title="Projects: ${esc(plab)}">${C.I('folder', 14)}<span>${esc(short(plab, 16))}</span>${C.I('down', 14)}</button></div><div class="sel"><button class="press" id="plSortB" data-act="pl_menu" data-v="sort" aria-haspopup="listbox" aria-expanded="${S().pl_menu === 'sort'}">${(SORTS.find((o) => o[0] === S().sort) || SORTS[0])[1]}${C.I('down', 14)}</button></div></div></div>
  ${filterBar()}${C.retBar()}
  <form class="pin" data-form="todo">${C.I('search', 17)}<input id="tdIn" value="${esc(S().tq || '')}" placeholder="Search or add a task" aria-label="Search or add a task" autocomplete="off" spellcheck="false" role="combobox" aria-expanded="${!!(S().pl_tagIn === 'tdIn' && tagOpts())}"></form>
  <div class="todo-list">${sorted.map(todoRow).join('') || `<p class="sub" style="padding:6px">${S().tq ? 'Nothing matches. Press Enter to add it.' : pool.length ? 'Nothing matches.' : 'Nothing waiting. Type above to add the first task.'}</p>`}</div></section>
 </div></div>`
}
function slot() {
  return `<div class="seg g pws" data-seg role="tablist" aria-label="Workspace">${WSV.map(([k, l]) => `<button class="press" data-act="pl_ws" data-v="${k}" aria-pressed="${ws() === k}">${l}</button>`).join('')}<i class="lens g"></i></div>`
}

/* ---------- menus (custom listboxes) ---------- */
function menus() {
  const m = S().pl_menu
  if (m === 'sort') return `<div class="flb" id="plmenu" data-at="plSortB" role="listbox">${SORTS.map(([k, l]) => `<button role="option" data-act="sort" data-v="${k}" aria-selected="${S().sort === k}">${l}</button>`).join('')}</div>`
  if (m === 'proj') {
    const s = sel(), open = (id) => tasksAll().filter((t) => t.projectId === id && !t.done && inWs(t.space)).length
    const ps = projs().filter((p) => inWs(p.space)), un = tasksAll().filter((t) => !t.projectId && !t.done && inWs(t.space)).length
    return `<div class="flb pmenu" id="plmenu" data-at="plProjB" role="listbox" aria-multiselectable="true"><button role="option" data-act="pl_projall" aria-selected="${!s.length}"><span>All projects</span></button>${ps.map((p) => `<button role="option" data-act="pl_projpick" data-v="${p.id}" aria-selected="${s.includes(p.id)}"><i class="tdot" style="--pc:${hueOf(p)}"></i><span>${esc(p.name)}</span><small class="num">${open(p.id)}</small></button>`).join('')}<button role="option" data-act="pl_projpick" data-v="unsorted" aria-selected="${s.includes('unsorted')}"><i class="tdot" style="--pc:rgba(255,255,255,.4)"></i><span>Unsorted</span><small class="num">${un}</small></button><i class="fsep"></i><button data-act="page" data-v="projects"><span>Manage projects</span></button><p class="fhint">Shift-click to pick several</p></div>`
  }
  if (m === 'eproj' || m === 'egoal') {
    const f = S().pl_sheet && S().pl_sheet.f; if (!f) return ''
    if (m === 'eproj') return `<div class="flb" id="plmenu" data-at="peProjB" role="listbox"><button role="option" data-act="pl_ef" data-v="project|" aria-selected="${!f.project}">No project</button>${projs().filter((p) => p.space === f.space).map((p) => `<button role="option" data-act="pl_ef" data-v="project|${p.id}" aria-selected="${f.project === p.id}"><i class="tdot" style="--pc:${hueOf(p)}"></i>${esc(p.name)}</button>`).join('')}</div>`
    return `<div class="flb" id="plmenu" data-at="peGoalB" role="listbox"><button role="option" data-act="pl_ef" data-v="goal|" aria-selected="${!f.goal}">No goal</button>${goalsRun().map((g) => `<button role="option" data-act="pl_ef" data-v="goal|${g.id}" aria-selected="${f.goal === g.id}">${esc(g.name)}</button>`).join('')}</div>`
  }
  return ''
}
function placeMenus() {
  const f = document.getElementById('plmenu')
  if (f && !f.dataset.leaving) { const b = document.getElementById(f.dataset.at); if (b) { const r = b.getBoundingClientRect(), w = Math.max(f.offsetWidth, 180); f.style.top = r.bottom + 8 + 'px'; f.style.left = Math.max(8, Math.min(innerWidth - w - 8, r.right - w)) + 'px'; f.style.right = 'auto' } }
  const tp = document.getElementById('tagpop')
  if (tp && !tp.dataset.leaving) { const i = document.getElementById(tp.dataset.for); if (i) { const r = (i.closest('.pin,.pfield') || i).getBoundingClientRect(); tp.style.top = r.bottom + 6 + 'px'; tp.style.left = r.left + 'px'; tp.style.width = Math.min(380, r.width) + 'px'; tp.style.right = 'auto' } }
}

/* ---------- sheets: Edit, Break it down, projects ---------- */
function sheetWrap(title, body, cls = '') { return `<div class="cmdk psheet-w" data-act="pl_close" data-k="psheet"><div class="box g psheet ${cls}" role="dialog" aria-modal="true" aria-label="${esc(title)}"><div class="psh"><h3>${esc(title)}</h3><button class="ibs press" data-act="pl_close2" aria-label="Close">${C.I('x', 16)}</button></div>${body}</div></div>` }
function sheets() {
  const sh = S().pl_sheet; if (!sh) return ''
  if (sh.k === 'edit') {
    const t = taskOf(sh.id); if (!t) return ''
    const f = sh.f, pj = projs().find((p) => p.id === f.project), g = goalsRun().find((x) => x.id === f.goal) || (f.goal ? goalOf(t) : null), steps = subs(t).length
    return sheetWrap('Edit this task', `<label class="plb" for="pfTitle">What is it?</label><div class="pin pfield"><input id="pfTitle" data-pf="title" value="${esc(f.title)}" autocomplete="off" spellcheck="false" aria-label="What is it" role="combobox"></div>
   <div class="pgrid2s"><div><span class="plb">Workspace</span><div class="seg g pseg" data-seg>${[['personal', 'Personal'], ['work', 'Work']].map(([k, l]) => `<button class="press" data-act="pl_ef" data-v="space|${k}" aria-pressed="${f.space === k}">${l}</button>`).join('')}<i class="lens g"></i></div></div>
   <div><span class="plb">Project</span><div class="sel"><button class="press pselb" id="peProjB" data-act="pl_menu" data-v="eproj" aria-haspopup="listbox" aria-expanded="${S().pl_menu === 'eproj'}"><span class="pselv">${pj ? `<i class="tdot" style="--pc:${hueOf(pj)}"></i>${esc(pj.name)}` : 'No project'}</span>${C.I('down', 14)}</button></div></div>
   <div><label class="plb" for="pfMin">Estimate, minutes</label><div class="pin pfield sm"><input id="pfMin" data-pf="min" class="num" value="${steps ? taskMin(t) : esc(f.min)}" inputmode="numeric" autocomplete="off" ${steps ? 'disabled title="The sum of the steps"' : ''}></div>${steps ? '<small class="sub">The sum of its steps</small>' : ''}</div>
   <div><span class="plb">Counts toward</span><div class="sel"><button class="press pselb" id="peGoalB" data-act="pl_menu" data-v="egoal" aria-haspopup="listbox" aria-expanded="${S().pl_menu === 'egoal'}">${g ? esc(short(g.name, 26)) : 'No goal'}${C.I('down', 14)}</button></div></div></div>
   <p class="sample">Type a #tag in the title to file it into a project, or a new #tag to make one.</p>
   <div class="pacts"><button class="pill m press del${S().delArm === 'sh' + t.id ? ' arm' : ''}" data-act="pl_edel" data-v="${t.id}">${S().delArm === 'sh' + t.id ? 'Sure? Delete it' : 'Delete'}</button><span class="sp"></span><button class="pill m press" data-act="pl_close2">Cancel</button><button class="pill w press" data-act="pl_esave">Save changes</button></div>`)
  }
  if (sh.k === 'bd') {
    const t = taskOf(sh.id); if (!t) return ''
    const rows = sh.steps || [], keep = rows.filter((s) => s.title.trim()), total = keep.reduce((a, s) => a + (+s.min || 0), 0)
    const seg = `<div class="seg g pseg" data-seg role="tablist" aria-label="How detailed">${[['light', 'Just the shape'], ['normal', 'Normal'], ['deep', 'Every move'], ['own', 'Mine']].map(([k, l]) => `<button class="press" data-act="pl_bdmode" data-v="${k}" aria-pressed="${sh.mode === k}">${l}</button>`).join('')}<i class="lens g"></i></div>`
    const list = sh.busy ? '<p class="sub pbusy">Reading this task and working out the steps.</p>' : `<div class="pbd">${rows.map((s, i) => `<div class="pbdr" data-k="bd${i}"><span class="n num">${i + 1}</span><div class="pin pfield"><input data-pf="bd|${i}|title" value="${esc(s.title)}" placeholder="What happens in this step" aria-label="Step ${i + 1}" autocomplete="off"></div><div class="pin pfield sm"><input class="num" data-pf="bd|${i}|min" value="${esc(String(s.min))}" inputmode="numeric" aria-label="Minutes for step ${i + 1}" autocomplete="off"><span class="sub">m</span></div><button class="ibs press" data-act="pl_bddrop" data-v="${i}" aria-label="Remove step ${i + 1}">${C.I('x', 14)}</button>${s.why ? `<small class="sub pwhy">${esc(s.why)}</small>` : ''}</div>`).join('')}<button class="pill m press" data-act="pl_bdadd">${C.I('plus', 14)}Add a step</button></div>`
    return sheetWrap('Break it down', `<p class="ptask">${lk(t.title)}</p>${sh.why ? `<p class="pwarn">${esc(sh.why)}</p>` : ''}${seg}${list}
   ${sh.busy ? '' : `<div class="ptotal"><span>Planned <b class="num">${dur(total)}</b></span><span class="sub">${sh.mode === 'own' ? 'Your steps, your minutes.' : 'Estimated per step by the model. Change anything before you add it.'}</span></div>
   <div class="pacts"><span class="sp"></span><button class="pill m press" data-act="pl_close2">Cancel</button><button class="pill w press" data-act="pl_bdok" ${keep.length ? '' : 'disabled'}>${keep.length ? `Add ${keep.length} ${keep.length === 1 ? 'step' : 'steps'} to this task` : 'Write a step first'}</button></div>`}`, 'wide')
  }
  if (sh.k === 'pnew') return sheetWrap(`New project in ${sh.space === 'work' ? 'Work' : 'Personal'}`, `<label class="plb" for="ppName">Name</label><div class="pin pfield"><input id="ppName" data-pf="name" value="${esc(sh.f.name)}" placeholder="A client name, a workstream" autocomplete="off"></div><p class="sample" id="ppHint">${sh.f.name.trim() ? `Tasks file here with <b>#${esc(slug(sh.f.name))}</b>` : 'Its hashtag follows the name.'}</p><div class="pacts"><span class="sp"></span><button class="pill m press" data-act="pl_close2">Cancel</button><button class="pill w press" data-act="pl_pnew">Create project</button></div>`)
  if (sh.k === 'pren') {
    const p = projs().find((x) => x.id === sh.id); if (!p) return ''
    return sheetWrap('Rename project', `<label class="plb" for="ppName">Name</label><div class="pin pfield"><input id="ppName" data-pf="name" value="${esc(sh.f.name)}" autocomplete="off"></div><label class="plb" for="ppTag">Hashtag</label><div class="pin pfield"><input id="ppTag" data-pf="tag" value="${esc(sh.f.tag)}" placeholder="#${esc(slug(sh.f.name || p.name))}" autocomplete="off"></div><p class="sample">Leave the hashtag empty and it follows the name.</p><div class="pacts"><span class="sp"></span><button class="pill m press" data-act="pl_close2">Cancel</button><button class="pill w press" data-act="pl_pren">Save</button></div>`)
  }
  if (sh.k === 'pdel') {
    const p = projs().find((x) => x.id === sh.id); if (!p) return ''
    const n = tasksAll().filter((t) => t.projectId === p.id).length
    return sheetWrap(`Delete "${p.name}"?`, `<p class="sub">${n} ${n === 1 ? 'task is' : 'tasks are'} filed in this project. They can stay, as ordinary tasks in ${p.space === 'work' ? 'Work' : 'Personal'}, or go with the project.</p><div class="pacts wrap"><button class="pill m press" data-act="pl_close2">Cancel</button><span class="sp"></span><button class="pill w press" data-act="pl_pdel" data-v="move">Keep the tasks, delete the project</button><button class="pill m press del arm" data-act="pl_pdel" data-v="delete">Delete the project and its tasks</button></div>`)
  }
  return ''
}
function openEdit(id) {
  const t = taskOf(id); if (!t) return
  const p = projOf(t)
  S().pl_sheet = { k: 'edit', id, f: { title: p ? `${t.title} #${tagOf(p)}` : t.title, space: t.space === 'work' ? 'work' : 'personal', project: t.projectId || '', min: isEst(t) ? String(taskMin(t)) : '', goal: t.goalId || '' } }
  S().pl_open = null; S().pl_menu = null
  setTimeout(() => { const i = document.getElementById('pfTitle'); if (i) { i.focus(); i.setSelectionRange(i.value.length, i.value.length) } }, 30)
}
async function saveEdit() {
  const sh = S().pl_sheet, t = sh && taskOf(sh.id); if (!t) return
  const f = sh.f, tg = takeTags(f.title)
  if (!tg.title) { C.toast('A task needs a title'); return }
  const space = tg.project ? tg.project.space : tg.space || f.space, project = tg.project ? tg.project.id : f.project
  const args = {}
  if (tg.title !== t.title) args.new_title = tg.title
  if (space !== (t.space === 'work' ? 'work' : 'personal')) args.space = space
  if ((project || '') !== (t.projectId || '')) { const p = projs().find((x) => x.id === project); if (p && p.space !== space) { C.toast(`${p.name} is a ${p.space === 'work' ? 'Work' : 'Personal'} project`); return } args.project = p ? tagOf(p) : null }
  else if (args.space && project) { const p = projs().find((x) => x.id === project); if (p && p.space === space) args.project = tagOf(p) }
  const n = parseInt(f.min, 10)
  if (!subs(t).length && n >= 1 && n !== taskMin(t)) args.minutes = Math.min(1440, n)
  S().pl_sheet = null; S().pl_menu = null; C.render()
  let ok = true
  if (Object.keys(args).length) ok = (await op('update_task', { id: t.id, ...args })).ok
  if (ok && (f.goal || '') !== (t.goalId || '')) ok = (await op('set_task_goal', f.goal ? { id: t.id, goal_id: f.goal, amount: amtFrom(tg.title) } : { id: t.id })).ok
  if (ok) C.toast('Saved')
}

/* Break it down: src/ai.ts breakdownTask with the detail levels; without an answer he writes his own steps */
const DEPTH = { light: '3 to 5 steps. The shape of the job, not every movement.', normal: '6 to 9 steps. Cover the whole job start to finish, including the checking and the finishing.', deep: '10 to 14 steps. Assume executive dysfunction: every step is one unambiguous action with nothing implied between them.' }
function detectLang(text) {
  if (/[ěščřžýáíéúůňťďó]/i.test(text)) return 'cs'
  if (/\b(zavolat|napsat|odepsat|poslat|vyridit|dokoncit|zkontrolovat|udelat|zaplatit|objednat|domluvit|pripravit|schranka|ucetni|faktur\w*|splatk\w*|zadost|urad|pojisten\w*)\b/i.test(text)) return 'cs'
  return (text.match(/\b(se|na|do|je|to|pro|od|za|ve|pri|kdyz|nebo|musim|potreba|jeste|uz)\b/gi) || []).length >= 2 ? 'cs' : 'en'
}
const sysFor = (detail, lang) => `You break a task into the concrete steps it actually takes, and estimate each one.\n\nHOW MANY STEPS\n${DEPTH[detail]}\n\nWHAT A STEP IS\n- One physical action that can be started and finished. "Find the contract number in the last letter", not "Preparation".\n- Cover the FULL arc of the job: work out what is needed, gather it, do it, check it, finish and file it. Do not stop at the doing.\n- Steps run in the order they happen. No step assumes work that no earlier step did.\n- No step is a restatement of the task itself.\n- The first step is small and frictionless, the one that gets someone moving when they are avoiding it.\n\nESTIMATES\n- Minutes per step, realistic for someone not yet in flow, and for the real size of the work. A step that is genuinely two hours says 120.\n- Do not make every step the same length.\n\nLANGUAGE\n- Write every step in ${lang === 'cs' ? 'CZECH' : 'ENGLISH'}. The task was written in ${lang === 'cs' ? 'Czech' : 'English'}, so match it. Do not switch languages.\n\nSTYLE\n- Czech admin is ordinary context: health insurer, splatkovy kalendar, invoicing, financni urad.\n- No preamble, no encouragement, no em dashes.\n\nReturn ONLY JSON: {"steps":[{"title":"...","why":"optional short reason","estimateMin":10}]}`
async function bdLoad() {
  const sh = S().pl_sheet; if (!sh || sh.k !== 'bd' || sh.mode === 'own') return
  const t = taskOf(sh.id); if (!t) return
  const mode = sh.mode, ticket = (sh.ticket = (sh.ticket || 0) + 1)
  sh.busy = true; C.render()
  const r = await aiReq({ model: C.AIP[C.aiProv()].model, temperature: 0.3, response_format: { type: 'json_object' }, messages: [{ role: 'system', content: sysFor(mode, detectLang(t.title)) }, { role: 'user', content: `Task: ${t.title}\nKind of work: ${t.category || 'quick'}` }] })
  const cur = S().pl_sheet; if (!cur || cur !== sh || sh.ticket !== ticket) return
  const steps = r.json && Array.isArray(r.json.steps) ? r.json.steps.filter((s) => s && typeof s.title === 'string' && s.title.trim()).slice(0, 14).map((s) => ({ title: s.title.trim(), why: typeof s.why === 'string' ? s.why.trim() : '', min: Math.max(1, Math.round(Number(s.estimateMin) || 10)) })) : []
  if (steps.length) { sh.steps = steps; sh.why = '' }
  else {
    const lab = C.AIP[C.aiProv()].label, e = r.err || 'failed'
    sh.why = e === 'no-key' ? `There is no ${lab} key yet, so write your own steps here. With a key in Settings it reads the task and suggests them.` : e === 'bad-key' ? `The ${lab} key was rejected. Check it in Settings, or write your own steps here.` : e === 'rate-limit' ? `${lab} is busy right now. Try again shortly, or write your own steps here.` : `${lab} could not be reached. Try again, or write your own steps here.`
    sh.mode = 'own'; if (!(sh.steps || []).some((x) => x.title.trim())) sh.steps = [{ title: '', min: 15 }]
  }
  sh.busy = false; C.render()
}

/* ---------- Projects page ---------- */
function tProjects() {
  if (!blob()) return '<div class="in"><section class="card g" style="padding:22px"><p class="sub">Loading</p></section></div>'
  const spaces = ws() === 'all' ? ['personal', 'work'] : [ws()], T = tasksAll()
  let n = 1
  const card = (p) => {
    const own = T.filter((t) => t.projectId === p.id), wait = own.filter((t) => t.list === 'backlog' && !t.done).sort((a, b) => (a.addedAt || 0) - (b.addedAt || 0)), m = S().pl_pm === p.id
    return `<article class="card g pjc" style="--i:${n++};--pc:${hueOf(p)}" data-k="pj${p.id}"><div class="pjh"><i class="pjf"></i><div class="t"><b>${esc(p.name)}</b><small>#${esc(tagOf(p))}</small></div><button class="ibs press" data-act="pl_pm" data-v="${p.id}" aria-label="Options for ${esc(p.name)}" aria-expanded="${m}">${C.I('dots', 18)}</button></div>
    <div class="pjs"><span><b class="num">${wait.length}</b> waiting</span><span><b class="num">${own.filter((t) => !t.done).length}</b> open</span><span><b class="num">${own.length}</b> total</span></div>
    <div class="pjp">${wait.slice(0, 7).map((t) => `<span class="qpt"><u>${esc(t.title)}</u>${monthTag(t)}</span>`).join('') || '<span class="sub">Nothing waiting</span>'}</div>
    ${m ? `<div class="pjm"><div class="pjcols" role="group" aria-label="Colour for ${esc(p.name)}">${HK.map((h) => `<button class="press" style="--pc:${HUE[h]}" data-act="pl_phue" data-v="${p.id}|${h}" aria-pressed="${hueOf(p) === HUE[h] && (p.hue === h || !p.hue)}" aria-label="${HUEN[h]}" title="${HUEN[h]}"></button>`).join('')}</div><div class="pjma"><button class="pill m press" data-act="pl_pren0" data-v="${p.id}">Rename or retag</button><button class="pill m press del" data-act="pl_pdel0" data-v="${p.id}">Delete</button></div></div>` : ''}
    <button class="pill w press pjo" data-act="pl_popen" data-v="${p.id}">Open in Plan${C.I('arrow', 14)}</button></article>`
  }
  const unsorted = (sp) => { const own = T.filter((t) => t.space === sp && !t.projectId), wait = own.filter((t) => t.list === 'backlog' && !t.done); return `<article class="card g pjc un" style="--i:${n++};--pc:rgba(255,255,255,.45)"><div class="pjh"><i class="pjf"></i><div class="t"><b>Unsorted</b><small>No project</small></div></div><div class="pjs"><span><b class="num">${wait.length}</b> waiting</span><span><b class="num">${own.filter((t) => !t.done).length}</b> open</span><span><b class="num">${own.length}</b> total</span></div><div class="pjp">${wait.slice(0, 7).map((t) => `<span class="qpt"><u>${esc(t.title)}</u>${monthTag(t)}</span>`).join('') || '<span class="sub">Nothing waiting</span>'}</div><button class="pill m press pjo" data-act="pl_popen" data-v="unsorted|${sp}">Open in Plan${C.I('arrow', 14)}</button></article>` }
  return `<div class="in pjw">${spaces.map((sp) => { const ps = projs().filter((p) => p.space === sp); return `<div class="hsec"><div class="hsec-h"><h2>${sp === 'work' ? 'Work' : 'Personal'}</h2><span class="cnt num">${ps.length}</span><span class="r"><button class="pill w press" data-act="pl_pnew0" data-v="${sp}">${C.I('plus', 14)}New project</button></span></div><div class="pjgrid">${ps.map(card).join('')}${unsorted(sp)}</div></div>` }).join('')}</div>`
}

/* ---------- Day page: one day of the record (src/day.tsx), read only ---------- */
function dayK() { const k = S().dayK; return k && /^\d{4}-\d{2}-\d{2}$/.test(k) && k <= today() ? k : addK(today(), -1) }
function tDay() {
  const b = blob(); if (!b) return '<div class="in"><section class="card g" style="padding:22px"><p class="sub">Loading</p></section></div>'
  const day = dayK(), iv = (sp) => inWs(sp || 'personal')
  const fs = (b.focusSessions || []).filter((f) => f && f.day === day && iv(f.space))
  const fromFocus = new Set((b.focusSessions || []).map((f) => f && f.ledgerId).filter(Boolean))
  const fin = (b.ledger || []).filter((e) => e && e.when === day && iv(e.space) && !fromFocus.has(e.id))
  const untimed = (b.tasks || []).filter((t) => t && t.done && t.actualMin === undefined && iv(t.space) && t.doneAt && dkey(new Date(t.doneAt)) === day)
  const slips = b.slips || [], hab = (b.habits || []).filter((h) => h && iv(h.space) && !(h.archivedAt && h.archivedAt.slice(0, 10) < day))
  const kept = hab.filter((h) => (h.kind === 'break' ? h.quitSince && h.quitSince <= day && day <= today() && !slips.some((s) => s.habitId === h.id && s.day === day) : (b.habitLog || []).some((x) => x && x.habitId === h.id && x.day === day)))
  const slipped = hab.filter((h) => slips.some((s) => s && s.habitId === h.id && s.day === day))
  const routs = (b.routineLog || []).filter((r) => r && r.day === day).map((r) => (b.routines || []).find((x) => x.id === r.routineId)).filter((r) => r && iv(r.space))
  const nums = (b.stepLog || []).filter((e) => e && e.day === day)
  const faced = (b.coachSessions || []).filter((c) => c && c.when === day && iv(c.space))
  const any = fin.length + untimed.length + kept.length + slipped.length + routs.length + fs.length + nums.length + faced.length
  const savedMin = fin.reduce((a, e) => a + ((e.estimateMin || 0) - (e.actualMin || 0)), 0)
  const against = savedMin === 0 ? 'level with the estimates' : savedMin > 0 ? `${dur(savedMin)} under the estimates` : `${dur(-savedMin)} over the estimates`
  const row = (t, fig, cls = '') => `<div class="pdr ${cls}"><span class="pdn">${lk(t)}</span>${fig ? `<small class="num">${fig}</small>` : ''}</div>`
  const card = (h, fig, body, i) => `<section class="card g pdc" style="--i:${i}"><div class="pdh"><p class="pdl">${h}</p>${fig ? `<span class="pdk num">${fig}</span>` : ''}</div>${body}</section>`
  let i = 1
  const cards = [
    fin.length + untimed.length ? card('Finished', `${fin.length + untimed.length} finished${fin.length ? ', ' + against : ''}`, fin.map((e) => row(e.title, `${dur(e.actualMin)} of ${dur(e.estimateMin)}`)).join('') + untimed.map((t) => row(t.title, 'no time logged')).join(''), i++) : '',
    kept.length + slipped.length ? card('Habits', `${kept.length} kept`, kept.map((h) => row(h.name, h.archivedAt ? 'retired' : '')).join('') + slipped.map((h) => row(h.name, 'slipped', 'slip')).join(''), i++) : '',
    routs.length ? card('Routines', `${routs.length} finished`, routs.map((r) => row(r.title, r.archivedAt ? 'retired' : '')).join(''), i++) : '',
    fs.length ? card('Focus', `${dur(fs.reduce((a, f) => a + (f.minutes || 0), 0))} over ${fs.length} ${fs.length === 1 ? 'block' : 'blocks'}`, fs.map((f) => row(f.label || 'Focus block', dur(f.minutes))).join(''), i++) : '',
    nums.length ? card('Numbers', '', nums.map((e) => { const r = (b.routines || []).find((x) => x.id === e.routineId), s = r && (r.steps || []).find((x) => x.id === e.stepId); return row((s && s.title) || (r && r.title) || 'A routine step', String(e.value)) }).join(''), i++) : '',
    faced.length ? card('Faced', '', faced.map((c) => row(c.title, c.didIt ? (c.felt === 'easier' ? 'easier than feared' : c.felt === 'harder' ? 'harder' : 'as feared') : 'still open')).join(''), i++) : '',
  ].filter(Boolean).join('')
  return `<div class="in pday">${any ? `<div class="pdgrid">${cards}</div>` : `<section class="card g" style="--i:1;padding:28px"><p style="margin:0;font-weight:500">Nothing was logged on this day.</p><p class="sub" style="margin:6px 0 0">That is all it means: the record is empty, not the day.</p></section>`}<p class="sample pdfoot">${day === today() ? 'Today is still being written; this page is its record so far.' : 'A day that has passed is a record, so nothing on it can be changed here.'}</p></div>`
}
function daySlot() {
  const day = dayK()
  return `${slot()}<button class="pill m sq press pdnav" data-act="pl_dayp" data-v="${addK(day, -1)}" aria-label="The day before" title="The day before">${C.I('prev', 18)}</button><button class="pill m sq press pdnav" data-act="pl_dayp" data-v="${addK(day, 1)}" aria-label="The day after" title="The day after" ${addK(day, 1) > today() ? 'disabled' : ''}>${C.I('next', 18)}</button><button class="pill w press pdnav" data-act="page" data-v="plan">Back to today</button>`
}

/* ---------- Cmd+K: every task, every workspace; #tag finds a project's tasks ---------- */
function cmdMatches(q) {
  q = q.trim().toLowerCase(); if (!q) return []
  if (q.startsWith('#')) { const ids = new Set(matchProjects(q.slice(1), projs()).map((p) => p.id)); return tasksAll().filter((t) => !t.done && t.projectId && ids.has(t.projectId)).slice(0, 8) }
  return tasksAll().filter((t) => !t.done && t.title.toLowerCase().includes(q)).slice(0, 8)
}
function cmdRes(q) {
  const hi = S().cmdHi || 0, res = cmdMatches(q)
  const where = (t) => { const p = projOf(t); return t.list === 'today' ? dayWord(t.plannedOn || today()) + (p ? ', ' + p.name : '') : p ? p.name : 'To do' }
  const hs = q.trim().startsWith('#') ? hi || 1 : hi
  return (q.trim() && !q.trim().startsWith('#') ? `<button class="press${hs === 0 ? ' k' : ''}" data-act="cmdadd">${C.I('plus', 16)}Add “${esc(q.trim())}”<small>Enter</small></button>` : '') +
    res.map((t, i) => `<button class="press${hs === i + 1 ? ' k' : ''}" data-act="cmdgo" data-v="${t.id}"><i class="tdot" style="--pc:${colOf(t)}"></i><span>${lk(t.title)}</span><small>${esc(where(t))}</small></button>`).join('') +
    (q.trim() && !res.length && q.trim().startsWith('#') ? '<p class="sub" style="padding:8px 14px">No open task is filed under that tag.</p>' : '')
}
function cmdKey(e) {
  const q = S().q || '', n = cmdMatches(q).length + (q.trim() && !q.trim().startsWith('#') ? 1 : 0), base = q.trim().startsWith('#') ? 1 : 0
  if (e.key === 'ArrowDown' || e.key === 'ArrowUp') { e.preventDefault(); const lo = base, hi = base + n - 1; if (n) S().cmdHi = Math.max(lo, Math.min(hi, (S().cmdHi ?? lo) + (e.key === 'ArrowDown' ? 1 : -1))); C.render(); return true }
  if (e.key === 'Enter') { const h = S().cmdHi || base; if (h > 0) { e.preventDefault(); const t = cmdMatches(q)[h - 1]; if (t) jump(t.id); return true } }
  return false
}
function jump(id) {
  const t = taskOf(id); if (!t) return
  const s = S(); s.cmd = false; s.p = 'plan'; s.q = ''; s.cmdHi = 0
  if (!inWs(t.space)) s.pl_ws = 'all'
  if (!inSel(t)) s.pl_proj = []
  if (t.list === 'today' && !t.done) { const i = C.DAYS.findIndex((d) => d.k === (t.plannedOn || today())); if (i >= 6 && i <= 12) s.pday = i; if (s.pl_fold) delete s.pl_fold[t.slot || 'any'] } else if (t.list === 'backlog') s.tq = ''
  s.flash = [id]; C.render()
  let tries = 0
  const find = () => { const el = document.querySelector(`[data-drag="${CSS.escape(id)}"],.pnext[data-drop]`); if (!el && ++tries < 30) return setTimeout(find, 50); const row = document.querySelector(`[data-drag="${CSS.escape(id)}"]`) || el; if (row) row.scrollIntoView({ block: 'center', behavior: 'smooth' }) }
  setTimeout(find, 60); setTimeout(() => { s.flash = null; C.render() }, 2800)
}

/* ---------- ticking ---------- */
async function tick(id) {
  const t = taskOf(id); if (!t) return
  if (t.done) { S().pl_log = null; await op('reopen_task', { id }, 'Reopened'); return }
  const r = await op('complete_task', { id }); if (!r.ok) return
  const left = dayOpen().length
  S().pl_log = { id, k: 0 }; S().pl_open = null
  C.toast(`Done. ${left === 0 ? 'Nothing' : left} left ${planDay() === today() ? 'today' : 'that day'}.`); C.render()
}
async function stepTick(id, k) {
  const t = taskOf(id), s = t && subs(t)[k - 1]; if (!s) return
  if (s.done) { await op('tick_step', { id, step: k, done: false }); return }
  const r = await op('tick_step', { id, step: k, done: true }); if (!r.ok) return
  S().pl_log = { id, k }; C.render()
}
async function logMin(id, k, m) {
  m = Math.round(+m); if (!(m >= 1 && m <= 1440)) { C.toast('Minutes from 1 to 1440'); return }
  const t = taskOf(id); if (!t) return
  S().pl_log = null
  const s = k ? subs(t)[k - 1] : null
  const r = await op('log_task_time', { id, minutes: m, ...(s ? { step: { id: s.id } } : {}) })
  if (r.ok) C.toast(`Logged ${dur(m)}${s ? ' on ' + short(s.title, 24) : ''}`)
}
function focusStart(id, stepTitle) {
  const M = C.MODS.focus
  if (M && typeof M.act === 'function') { M.act('start', id); return }
  C.legacyFocus(id)
}

/* ---------- drag and drop (index.html's pointer drag calls these) ---------- */
let armT = 0, armI = null
function over(el, ev) {
  document.querySelectorAll('.pldrop.on').forEach((x) => { if (!el || !el.contains(x)) x.classList.remove('on') })
  const d = el && el.dataset.drop
  if (d && d.startsWith('day:')) { const i = +d.slice(4); if (i !== S().pday && armI !== i) { clearTimeout(armT); armI = i; el.classList.add('arming'); armT = setTimeout(() => { armI = null; S().pday = i; C.render() }, 700) } }
  else if (armI != null) { clearTimeout(armT); armI = null; document.querySelectorAll('.arming').forEach((x) => x.classList.remove('arming')) }
  if (d === 'gap' || d === 'lt') { const w = lineWhere(el, ev); const m = el.querySelector(':scope > .pldrop'); if (m && w) { m.classList.add('on'); m.style.top = w.y * 100 + '%'; m.dataset.t = toHM(w.start) } }
}
function lineWhere(el, ev) {
  const r = el.getBoundingClientRect(), p = (ev.clientY - r.top) / Math.max(1, r.height), s = +el.dataset.s, e = +el.dataset.e
  if (el.dataset.drop === 'gap') { const id = drag.id, t = id && taskOf(id), d = t && isEst(t) && taskMin(t) > 0 ? taskMin(t) : NO_EST; let st = s + Math.round((p * (e - s)) / 15) * 15; st = Math.max(s, Math.min(st, Math.max(s, e - d))); return { start: st, y: (st - s) / Math.max(1, e - s) } }
  if (el.dataset.drag === drag.id) return null
  return p < 0.5 ? { start: s, y: 0 } : { start: e, y: 1 }
}
const drag = { id: null }
/* quarter.js: the month a task is planned for, and drops on a month */
function monthTag(t) { return globalThis.__mcMonthTag ? globalThis.__mcMonthTag(t) : '' }
function dragStart(id) { drag.id = id }
async function drop(id, el, ev) {
  clearTimeout(armT); armI = null; drag.id = null
  if (el && el.dataset.drop.startsWith('mo:') && globalThis.__mcQuarterDrop) return globalThis.__mcQuarterDrop(id, el.dataset.drop)
  const t = taskOf(id); if (!t || !el) return
  const d = el.dataset.drop, nm = short(t.title)
  if (d === 'todo') { if (t.list !== 'backlog') { const r = await opAt(id, { list: 'backlog' }); if (r.ok && (t.slot || t.at)) await op('clear_task_slot', { id }); if (r.ok) C.toast(`${nm} is back in To do`) } return }
  if (d.startsWith('day:')) { const k = C.DAYS[+d.slice(4)].k; if (!onDay(t, k)) await opAt(id, { date: k }, `${nm} planned for ${dayWord(k)}`); return }
  if (d === 'next') { if (!onDay(t)) await opAt(id, { date: planDay() }); S().pl_next = { [planDay()]: id }; C.toast(`${nm} is next`); C.render(); return }
  if (d === 'gap' || d === 'lt') {
    lineWhere(el, ev)
    drag.id = id; const w = lineWhere(el, ev); drag.id = null; if (!w) return
    if (t.done) return
    const items = lineItems(), it = items.find((x) => x.id === id), len = it ? it.d : isEst(t) && taskMin(t) > 0 ? taskMin(t) : NO_EST
    const writes = placeAt(items, id, w.start, len)
    const r = await op('plan_day', { items: writes.map((x) => ({ id: x.id, date: planDay(), at: x.at })) })
    if (r.ok) C.toast(`${nm} at ${writes[0].at}${writes.length > 1 ? `, ${writes.length - 1} moved later` : ''}`)
    return
  }
  const bucket = BUCKETS.find((x) => x[0] === d); if (!bucket) return
  if (d === 'any') {
    if (!onDay(t)) { const r = await opAt(id, { date: planDay() }); if (!r.ok) return }
    if (t.slot || t.at) await op('clear_task_slot', { id })
    C.toast(`${nm} is Anytime, ${dayWord(planDay())}`)
    return
  }
  if (onDay(t) && t.slot === d) return
  await opAt(id, { date: planDay(), slot: d }, `${nm} moved to ${bucket[1].toLowerCase()}, ${dayWord(planDay())}`)
}

/* ---------- actions ---------- */
async function act(a, v) {
  const s = S()
  const [id, x, y] = String(v ?? '').split('|')
  switch (a) {
    case 'ws': s.pl_ws = v; break
    case 'tx': s.pl_tx = { ...(s.pl_tx || {}), [v]: !(s.pl_tx || {})[v] }; break
    case 'exp': s.pl_exp = { ...(s.pl_exp || {}), [v]: !(s.pl_exp || {})[v] }; break
    case 'addstep': s.pl_exp = { ...(s.pl_exp || {}), [v]: true }; s.pl_open = null; C.render(); setTimeout(() => { const f = document.querySelector(`form[data-form="pl_sadd"][data-v="${CSS.escape(v)}"] input`); if (f) f.focus() }, 40); return
    case 'nmore': s.pl_open = s.pl_open === 'nx' + v ? null : 'nx' + v; s.pl_mv = null; break
    case 'mv': s.pl_mv = s.pl_mv === v ? null : v; break
    case 'next': s.pl_next = { [planDay()]: v }; s.pl_open = null; C.toast('Next up'); break
    case 'fold': s.pl_fold = { ...(s.pl_fold || {}), [v]: !(s.pl_fold || {})[v] }; break
    case 'mode': s.pl_mode = v; break
    case 'menu': s.pl_menu = s.pl_menu === v ? null : v; break
    case 'ptag': s.pl_proj = s.pl_proj && s.pl_proj.length === 1 && s.pl_proj[0] === v ? [] : [v]; break
    case 'projall': s.pl_proj = []; s.pl_menu = null; break
    case 'projpick': { const cur = sel(), multi = !!(window.event && (window.event.shiftKey || window.event.metaKey || window.event.ctrlKey)); s.pl_proj = multi ? (cur.includes(v) ? cur.filter((q) => q !== v) : [...cur, v]) : cur.length === 1 && cur[0] === v ? [] : [v]; if (!multi) s.pl_menu = null; break }
    case 'slot': s.pl_open = null
      if (x === 'any') { const t = taskOf(id); if (t && (t.slot || t.at)) await op('clear_task_slot', { id }, 'Moved to anytime'); return } await opAt(id, { slot: x }, 'Moved to ' + BUCKETS.find((b) => b[0] === x)[1].toLowerCase()); return
    case 'noat': s.pl_open = null; await opAt(v, { at: null }, 'The set time is off'); return
    case 'goal': { const t = taskOf(id); s.pl_open = null; await op('set_task_goal', t && t.goalId === x ? { id } : { id, goal_id: x, amount: amtFrom(t.title) }, t && t.goalId === x ? 'No longer counts toward that goal' : 'Counts toward the goal'); return }
    case 'proj': { s.pl_open = null; const p = projs().find((q) => q.id === x); await opAt(id, { project: p ? tagOf(p) : null }, p ? 'Filed in ' + p.name : 'Out of its project'); return }
    case 'space': s.pl_open = null; await opAt(id, { space: x }, 'Moved to ' + (x === 'work' ? 'Work' : 'Personal')); return
    case 'estnow': s.pl_open = null; C.render(); await estimateNow(v); return
    case 'edit': openEdit(v); break
    case 'ef': { const f = s.pl_sheet && s.pl_sheet.f; if (!f) return; if (id === 'space') { f.space = x; const p = projs().find((q) => q.id === f.project); if (p && p.space !== x) f.project = '' } else if (id === 'project') f.project = x; else if (id === 'goal') f.goal = x
      /* the #tag in the title is the project it had: keep it in step with what he just picked */
      if (id !== 'goal') { const q = projs().find((y) => y.id === f.project), bare = takeTags(f.title).title; f.title = q ? `${bare} #${tagOf(q)}` : bare }
      s.pl_menu = null; break }
    case 'esave': await saveEdit(); return
    case 'edel': if (s.delArm !== 'sh' + v) { s.delArm = 'sh' + v; break } s.delArm = null; s.pl_sheet = null; delTask(v); return
    case 'close': if (window.event && window.event.target && window.event.target.closest && window.event.target.closest('.psheet')) return; s.pl_sheet = null; s.pl_menu = null; break
    case 'close2': s.pl_sheet = null; s.pl_menu = null; break
    case 'bd': s.pl_open = null; s.pl_sheet = { k: 'bd', id: v, mode: 'normal', steps: [], busy: true }; C.render(); bdLoad(); return
    case 'bdmode': { const sh = s.pl_sheet; if (!sh) return; if (v === 'own') { sh.mode = 'own'; sh.busy = false; sh.why = ''; if (!sh.steps.length) sh.steps = [{ title: '', min: 15 }] } else { sh.mode = v; C.render(); bdLoad(); return } break }
    case 'bdadd': { const sh = s.pl_sheet; if (!sh) return; sh.steps.push({ title: '', min: 15 }); C.render(); setTimeout(() => { const l = [...document.querySelectorAll('.pbdr input[data-pf$="title"]')].pop(); if (l) l.focus() }, 30); return }
    case 'bddrop': { const sh = s.pl_sheet; if (!sh) return; sh.steps.splice(+v, 1); break }
    case 'bdok': { const sh = s.pl_sheet; if (!sh) return; const keep = sh.steps.filter((q) => q.title.trim()); if (!keep.length) return; s.pl_sheet = null; C.render(); const r = await op('set_task_steps', { id: sh.id, steps: keep.map((q) => ({ title: q.title.trim(), minutes: Math.max(1, Math.min(600, +q.min || 1)) })) }); if (r.ok) { s.pl_exp = { ...(s.pl_exp || {}), [sh.id]: true }; C.toast(`${keep.length} steps added`); C.render() } return }
    case 'stick': await stepTick(id, +x); return
    case 'sfocus': { const t = taskOf(id), st = t && subs(t)[+x - 1]; if (st) focusStart(id, st.title); return }
    case 'sedit': s.pl_sedit = v ? { id, k: +x } : null; C.render(); setTimeout(() => { const i = document.querySelector('form[data-form="pl_sedit"] input'); if (i) { i.focus(); i.select() } }, 30); return
    case 'sdel': { const t = taskOf(id), st = t && subs(t)[+x - 1]; if (!st) return; const r = await op('delete_step', { id, step_id: st.id }); if (r.ok) C.toast(`Removed ${short(st.title, 30)}`); return }
    case 'logm': await logMin(id, +x, +y); return
    case 'logskip': s.pl_log = null; break
    case 'addat': s.pl_addAt = { sec: id, at: +x }; C.render(); setTimeout(() => { const i = document.getElementById('plAddIn'); if (i) i.focus() }, 30); return
    case 'dayp': s.dayK = v; s.p = 'day'; s.open = null; break
    case 'tagpick': await tagPick(+v); return
    case 'pm': s.pl_pm = s.pl_pm === v ? null : v; break
    case 'phue': await op('set_project_color', { id, color: x }); return
    case 'pnew0': s.pl_sheet = { k: 'pnew', space: v, f: { name: '' } }; C.render(); setTimeout(() => { const i = document.getElementById('ppName'); if (i) i.focus() }, 30); return
    case 'pnew': { const sh = s.pl_sheet, nm = sh.f.name.trim(); if (!nm) { C.toast('Give it a name'); return } s.pl_sheet = null; C.render(); await op('add_project', { name: nm, space: sh.space }, `Project ${nm} created`); return }
    case 'pren0': { const p = projs().find((q) => q.id === v); if (!p) return; s.pl_pm = null; s.pl_sheet = { k: 'pren', id: v, f: { name: p.name, tag: p.tag || '' } }; break }
    case 'pren': { const sh = s.pl_sheet, p = projs().find((q) => q.id === sh.id); if (!p || !sh.f.name.trim()) return; s.pl_sheet = null; C.render(); if (sh.f.name.trim() !== p.name) { const r = await op('rename_project', { project: p.id, new_name: sh.f.name.trim() }); if (!r.ok) return } if (cleanTag(sh.f.tag) !== (p.tag || '')) await op('set_project_tag', { id: p.id, tag: cleanTag(sh.f.tag) }); C.toast('Saved'); return }
    case 'pdel0': { const p = projs().find((q) => q.id === v); if (!p) return; s.pl_pm = null; if (!tasksAll().some((t) => t.projectId === v)) { defer(`Deleted project "${short(p.name, 30)}"`, [], () => op('delete_project', { id: v, mode: 'move' })); s.pl_hideP = v; return } s.pl_sheet = { k: 'pdel', id: v }; break }
    case 'pdel': { const sh = s.pl_sheet, p = projs().find((q) => q.id === sh.id); if (!p) return; s.pl_sheet = null; const ids = v === 'delete' ? tasksAll().filter((t) => t.projectId === p.id).map((t) => t.id) : []; if (sel().includes(p.id)) s.pl_proj = []; defer(v === 'delete' ? `Deleted "${short(p.name, 24)}" and ${ids.length} ${ids.length === 1 ? 'task' : 'tasks'}` : `Deleted project "${short(p.name, 30)}"`, ids, () => op('delete_project', { id: p.id, mode: v })); return }
    case 'popen': { s.p = 'plan'; s.pl_proj = [id]; if (id === 'unsorted' && x) s.pl_ws = x; else { const p = projs().find((q) => q.id === id); if (p && !inWs(p.space)) s.pl_ws = 'all' } break }
    default: return
  }
  C.render()
}
/* the legacy action names index.html still routes here */
async function legacy(a, v) {
  const s = S()
  if (a === 'done') return tick(v)
  if (a === 'del') { if (s.delArm !== v) { s.delArm = v; clearTimeout(legacy.t); legacy.t = setTimeout(() => { s.delArm = null; C.render() }, 3500); C.render() } else { s.delArm = null; delTask(v) } return }
  if (a === 'pull') { const t = taskOf(v); if (t) await opAt(v, { date: planDay() }, `${short(t.title)} planned for ${dayWord(planDay())}`); return }
  if (a === 'unplan') { s.pl_open = null; const t = taskOf(v), r = await opAt(v, { list: 'backlog' }); if (r.ok && t && (t.slot || t.at)) await op('clear_task_slot', { id: v }); if (r.ok) C.toast('Back in To do'); return }
  if (a === 'tom') { s.pl_open = null; await opAt(v, { date: addK(today(), 1) }, 'Moved to tomorrow'); return }
  if (a === 'more') { s.pl_open = s.pl_open === v ? null : v; s.pl_mv = null; s.est = null; C.render(); return }
  if (a === 'focusOn') return focusStart(v)
  if (a === 'replan') { const ids = v; const items = ids.map((id) => ({ id, date: today() })); if (!items.length) return; const r = await op('plan_day', { items }); if (r.ok) C.toast(ids.length === 1 ? 'Planned for today' : `${ids.length} tasks planned for today`); return }
  if (a === 'cmdgo') return jump(v)
  if (a === 'cmdadd') { if (await addTask(s.q, 'cmd')) { s.cmd = false; s.q = ''; C.render() } return }
  if (a === 'sort') { s.sort = v; s.pl_menu = null; C.render() }
}
async function submit(form, f) {
  const v = form.dataset.v || '', [id, k] = v.split('|')
  const inp = (n) => form.querySelector(`[name="${n}"]`)
  if (f === 'pl_log') { const i = form.querySelector('input'); if (i && i.value.trim()) await logMin(id, +k, +i.value); return }
  if (f === 'pl_sadd') { const t = inp('t').value.trim(), m = parseInt(inp('m').value, 10); if (!t) return; inp('t').value = ''; inp('m').value = ''; await op('add_step', { id, step_title: t, ...(m > 0 ? { minutes: Math.min(480, m) } : {}) }); setTimeout(() => { const f2 = document.querySelector(`form[data-form="pl_sadd"][data-v="${CSS.escape(id)}"] input`); if (f2) f2.focus() }, 40); return }
  if (f === 'pl_sedit') {
    const t = taskOf(id), st = t && subs(t)[+k - 1]; if (!st) return
    const nt = inp('t').value.trim() || st.title, nm = parseInt(inp('m').value, 10)
    S().pl_sedit = null; C.render()
    const ch = { ...(nt !== st.title ? { title: nt } : {}), ...(nm > 0 && nm !== st.estimateMin ? { minutes: Math.min(1440, nm) } : {}) }
    if (Object.keys(ch).length) await op('edit_step', { id, step_id: st.id, ...ch })
    return
  }
  if (f === 'pl_addat') { const i = form.querySelector('input'), val = i.value.trim(); S().pl_addAt = null; if (!val) { C.render(); return } await addTask(val, 'at', +v); return }
}
function input(el) {
  const pf = el.dataset.pf, sh = S().pl_sheet; if (!pf || !sh) return false
  if (pf.startsWith('bd|')) { const [, i, f] = pf.split('|'); if (sh.steps[+i]) sh.steps[+i][f] = el.value; const tot = sh.steps.filter((q) => q.title.trim()).reduce((a, q) => a + (+q.min || 0), 0); const b = document.querySelector('.ptotal b'); if (b) b.textContent = dur(tot); const ok = document.querySelector('[data-act="pl_bdok"]'), n = sh.steps.filter((q) => q.title.trim()).length; if (ok) { ok.disabled = !n; ok.textContent = n ? `Add ${n} ${n === 1 ? 'step' : 'steps'} to this task` : 'Write a step first' } return true }
  if (sh.f) { sh.f[pf] = el.value; if (pf === 'title') { tagTrack(el); C.render() } else if (pf === 'name' && sh.k === 'pnew') { const h = document.getElementById('ppHint'); if (h) h.innerHTML = el.value.trim() ? `Tasks file here with <b>#${esc(slug(el.value))}</b>` : 'Its hashtag follows the name.' } }
  return true
}
function esc_() {
  const s = S()
  if (s.pl_menu) { s.pl_menu = null; return true }
  if (s.pl_sedit) { s.pl_sedit = null; return true }
  if (s.pl_sheet) { s.pl_sheet = null; return true }
  if (s.pl_addAt) { s.pl_addAt = null; return true }
  if (s.pl_log) { s.pl_log = null; return true }
  if (s.pl_open) { s.pl_open = null; return true }
  return false
}
/* click outside a listbox closes it */
function outside(e) {
  const s = S(); let ch = false
  if (s.pl_menu && !e.target.closest('#plmenu,[data-act="pl_menu"]')) { s.pl_menu = null; ch = true }
  if (s.pl_pm && !e.target.closest('.pjc')) { s.pl_pm = null; ch = true }
  return ch
}
/* ---------- demo rows (signed out only; invented, generic) ---------- */
function seedDemo(b) {
  if (!Array.isArray(b.tasks)) b.tasks = []
  if (!Array.isArray(b.projects)) b.projects = []
  if (!Array.isArray(b.ledger)) b.ledger = []
  if (b.tasks.some((t) => t.id === 'a1')) return
  const T = today(), dk = (n) => addK(T, n)
  b.projects.push({ id: 'pd-studio', name: 'Studio booking', space: 'personal', tag: 'studio', hue: 'teal', createdAt: dk(-40) }, { id: 'pd-news', name: 'Newsletter', space: 'work', hue: 'sky', createdAt: dk(-30) }, { id: 'pd-home', name: 'Home admin', space: 'personal', hue: 'ochre', createdAt: dk(-60) })
  const proj = { a5: 'pd-studio', a15: 'pd-studio', a22: 'pd-studio', a17: 'pd-news', a21: 'pd-news', a18: 'pd-news', a7: 'pd-home', a12: 'pd-home', a2: 'pd-home' }
  const ages = [1, 2, 0, 3, 12, 4, 6, 2, 9, 5, 35, 8, 3, 41, 14, 20, 7, 7, 25, 2, 6, 18]
  C.T0DEMO.forEach((t, i) => {
    const pl = C.PL0[t.id], row = { id: t.id, title: t.t, done: false, space: t.sp === 'W' ? 'work' : 'personal', estimateMin: t.m, estimated: true, category: 'quick', createdAt: dk(-ages[i % ages.length]), addedAt: Date.now() - (C.T0DEMO.length - i) * 3600e3 }
    if (proj[t.id]) row.projectId = proj[t.id]
    if (pl) { row.list = 'today'; row.plannedOn = C.DAYS[pl[0]].k; row.slot = pl[1] } else row.list = 'backlog'
    if (t.id === 'a14') row.carried = 4
    if (t.id === 'a19') row.carried = 2
    b.tasks.push(row)
  })
  const a5 = b.tasks.find((t) => t.id === 'a5')
  a5.subtasks = [{ id: 'sd-1', title: 'List the slot lengths the studio offers', done: true, estimateMin: 15, actualMin: 10 }, { id: 'sd-2', title: 'Build the calendar view', done: false, estimateMin: 90 }, { id: 'sd-3', title: 'Write the confirmation email', done: false, estimateMin: 30 }, { id: 'sd-4', title: 'Test a booking end to end', done: false, estimateMin: 45 }]
  a5.estimateMin = 180
  b.tasks.push({ id: 'a23', title: 'Read the setup guide https://example.com/guides/booking-setup before the call', done: false, space: 'personal', list: 'today', plannedOn: T, slot: 'afternoon', at: '15:00', estimateMin: 20, estimated: true, category: 'quick', createdAt: dk(-1), addedAt: Date.now() - 1800e3 })
  b.tasks.push({ id: 'a24', title: 'Water the plants', done: true, doneAt: new Date(Date.now() - 3 * 3600e3).toISOString(), actualMin: 10, space: 'personal', list: 'today', plannedOn: T, slot: 'morning', estimateMin: 15, estimated: true, category: 'quick', createdAt: dk(0), addedAt: Date.now() - 7200e3 })
  const L = [['Pay the electricity bill', 15, 20], ['Draft the course outline', 60, 85], ['Reply to the landlord', 10, 10], ['Update the portfolio page', 45, 70], ['Call the bank', 15, 25], ['Book the car service', 10, 15], ['Write the weekly update', 30, 40], ['Sort the receipts', 20, 30], ['Review the contract draft', 40, 55], ['Clean up the downloads folder', 15, 15]]
  L.forEach(([title, e, a], i) => b.ledger.push({ id: 'ld-' + i, title, space: 'personal', estimateMin: e, actualMin: a, when: dk(-1 - (i % 4)) }))
}
function hookSeed() { const c = C.core; if (!c) { setTimeout(hookSeed, 100); return } c.seed(seedDemo); C.render() }

function clean() { const s = S();['pl_open', 'pl_mv', 'pl_log', 'pl_sheet', 'pl_menu', 'pl_sedit', 'pl_addAt', 'pl_tagIn', 'pl_tagX', 'pl_pm', 'flash', 'cmdHi'].forEach((k) => { s[k] = null }); if (!SORTS.some((o) => o[0] === s.sort)) s.sort = 'new' }

export function init(ctx) {
  C = ctx
  Object.assign(C.P, {
    folder: '<path d="M3.5 7.5a2 2 0 0 1 2-2h4l2 2.2h7a2 2 0 0 1 2 2V17a2 2 0 0 1-2 2h-13a2 2 0 0 1-2-2z"/>',
    pen: '<path d="M14.5 5.5l4 4M4 20l1-5L15.5 4.5a1.4 1.4 0 0 1 2 0l2 2a1.4 1.4 0 0 1 0 2L9 19z"/>',
    back: '<path d="M9 7L4 12l5 5M4 12h11a5 5 0 0 1 0 10h-2"/>',
    clockx: '<circle cx="11" cy="12" r="7.5"/><path d="M11 8v4l2.5 2M17.5 3.5l3 3M20.5 3.5l-3 3"/>',
  })
  if (!document.querySelector('link[href^="plan.css"]')) document.head.insertAdjacentHTML('beforeend', `<link rel="stylesheet" href="plan.css?v=${ctx.V}">`)
  clean()
  hookSeed()
  return { tPlan, tProjects, tDay, slot, daySlot, menus, tagPop, sheets, placeMenus, act, legacy, submit, input, esc: esc_, outside, tagKey, tagTrack, tagOpts, over, drop, dragStart, cmdRes, cmdKey, jump, setEst, addTask, taskOf, dayK, longDate, gone, focusStart }
}
