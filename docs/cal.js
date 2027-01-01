/* CALENDAR: the glass Day / Week / Month views, now with his external calendar feed
   (V1: src/calendar.ts readCalendar, src/calendarpage.tsx, src/meetingprompt.tsx, src/meetingnote.ts).

   The feed is read exactly like V1: the `calendar` Supabase function with his session, a month ahead
   (days=31), kept on the device under V1's own cache key so the page draws at once and the network
   only updates it. Signed out or with no feed, it says so plainly rather than drawing a free week.

   Nothing here edits the calendar: a moved block is a row of its own (calMoves), shared with the phone app. The one thing it adds is "Write it up": a meeting note named for
   him (title and date, the people, a blank bullet), tied to the meeting by a hidden uid marker, made
   with the connector's add_note. Plan tasks and reminders stay on the grid as before. */
import { core } from './core.js?v=011912x'

const FN_URL = 'https://fhfempisopwsdkmvywbt.supabase.co/functions/v1/calendar?days=31'
/* The publishable key, public by design (same value as data.js). The function only answers his session. */
const ANON = 'sb_publishable_MDxQPm0SzLHFTnDqg-eyyQ_0yposnES'
const CACHE_KEY = 'mc-calendar-read-v1'
const STALE_MS = 120000, POLL_MS = 600000, CACHE_MAX_MS = 36 * 3600000, GRACE_MIN = 60
const NOTE_SPACE = 'work' // it is his work calendar; the Notes page shows one list, but a task made from the note takes this tag
let PH = 56
const CH0 = 6, CH1 = 24
const EVC = '#a9c8f2' // calendar entries: the palette's blue, beside white (personal) and orange (work) tasks

const pad = (n) => String(n).padStart(2, '0')
const dkey = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`
const parseK = (k) => { const [y, m, d] = k.split('-').map(Number); return new Date(y, m - 1, d, 12) }
const addD = (d, n) => { const x = new Date(d); x.setDate(x.getDate() + n); return x }
const mondayOf = (d) => addD(d, -((d.getDay() + 6) % 7))
const HM = (min) => { const m = ((min % 1440) + 1440) % 1440; return `${pad(Math.floor(m / 60))}:${pad(m % 60)}` }
const nowMin = () => { const d = new Date(); return d.getHours() * 60 + d.getMinutes() }
const hmin = (m) => `${Math.floor(m / 60)}h ${pad(m % 60)}m`
const shortDate = (day) => { const [y, m, d] = day.split('-').map(Number); return new Date(y, m - 1, d).toLocaleDateString('cs-CZ', { day: 'numeric', month: 'numeric' }) }
const meetingMark = (uid) => `<!-- meeting:${uid} -->`
const meetingUidOf = (body) => { const m = String(body || '').match(/<!--\s*meeting:(.+?)\s*-->/); return m ? m[1].trim() : null }
function meetingNote(e) {
  const lines = [`${e.title}, ${shortDate(e.day)}`, '']
  if (e.people && e.people.length) lines.push(e.people.map((p) => `**${p}**`).join(', '))
  let host = ''
  if (e.link) { try { host = new URL(e.link).hostname.replace(/^www\./, '') } catch { host = e.link } }
  if (e.link) lines.push(`[${host}](${e.link})`)
  else if (e.where) lines.push(e.where)
  if ((e.people && e.people.length) || e.link || e.where) lines.push('')
  lines.push('- ', '', meetingMark(e.uid))
  return lines.join('\n')
}
/** V1 meetingToWriteUp: the meeting running now, or the very next timed one, however far off. */
function meetingToWriteUp(events, now) {
  const day = dkey(now), mins = now.getHours() * 60 + now.getMinutes()
  const timed = events.filter((e) => !e.allDay && e.start !== null && !e.skip)
  const running = timed.find((e) => e.day === day && e.start <= mins && mins < (e.end ?? e.start + 60))
  if (running) return { event: running, state: 'now' }
  const up = timed.filter((e) => e.day > day || (e.day === day && e.start > mins))
    .sort((a, b) => (a.day === b.day ? a.start - b.start : a.day < b.day ? -1 : 1))
  return up[0] ? { event: up[0], state: 'next' } : null
}

export function init(ctx) {
  const { esc, I } = ctx
  Object.assign(ctx.P, {
    ext: '<path d="M14 5h5v5M19 5l-8 8M17 14v4a1 1 0 0 1-1 1H6a1 1 0 0 1-1-1V8a1 1 0 0 1 1-1h4"/>',
    refresh: '<path d="M20 11a8 8 0 0 0-14.6-4.5M4 13a8 8 0 0 0 14.6 4.5M4 4v4h4M20 20v-4h-4"/>',
    cpeople: '<circle cx="9" cy="9" r="3.5"/><path d="M3 20a6 6 0 0 1 12 0M16 5a3.5 3.5 0 0 1 0 7M18 14a6 6 0 0 1 3 6"/>',
    pin: '<path d="M12 21s-6.5-5.6-6.5-11A6.5 6.5 0 0 1 18.5 10c0 5.4-6.5 11-6.5 11z"/><circle cx="12" cy="10" r="2.3"/>',
  })
  document.head.insertAdjacentHTML('beforeend', '<link rel="stylesheet" href="cal.css?v=011912x">')
  const S = () => ctx.S
  const REAL = ctx.REAL

  /* ---------- the feed ---------- */
  /* status: idle | loading | ok | signed-out | not-set-up | error ; events kept on 'ok' (problem set when a later read failed) */
  let CAL = { status: 'idle', events: [], readAt: 0, problem: '' }
  let reading = false, inFlight = null, timer = 0, lastOn = null
  const made = new Set() // uids written up in this session, before the note is back from the server
  let open = null // event key of the detail sheet
  let busy = null // uid being written up

  function loadCache() {
    try {
      const c = JSON.parse(localStorage.getItem(CACHE_KEY) || 'null')
      if (!c || !Array.isArray(c.events) || typeof c.readAt !== 'number' || Date.now() - c.readAt > CACHE_MAX_MS) return null
      return c
    } catch { return null }
  }
  const saveCache = (events, readAt) => { try { localStorage.setItem(CACHE_KEY, JSON.stringify({ events, readAt })) } catch { /* full */ } }
  const dropCache = () => { try { localStorage.removeItem(CACHE_KEY) } catch { /* blocked */ } }

  async function readCalendar() {
    const mod = REAL.mod || await import('./data.js?v=011912x')
    const tok = await mod.token()
    if (!tok) return { status: 'signed-out' }
    let r
    try { r = await fetch(FN_URL, { headers: { Authorization: `Bearer ${tok}`, apikey: ANON } }) } catch { return { status: 'error', message: 'Calendar could not be reached.' } }
    const text = await r.text().catch(() => '')
    if (r.status === 401) return { status: 'signed-out' }
    if (!r.ok) {
      if (text.includes('No calendar configured')) return { status: 'not-set-up' }
      return { status: 'error', message: text.slice(0, 160) || `The calendar answered ${r.status}.` }
    }
    let body = null
    try { body = JSON.parse(text) } catch { body = null }
    if (!body || !Array.isArray(body.events)) return { status: 'not-set-up' }
    return { status: 'ok', events: body.events.filter((e) => e && typeof e.day === 'string' && typeof e.title === 'string'), readAt: Date.now() }
  }

  function refresh(force = false) {
    if (inFlight) return inFlight
    if (!REAL.on) return Promise.resolve()
    if (!force && CAL.status === 'ok' && Date.now() - CAL.readAt < STALE_MS) return Promise.resolve()
    reading = true
    if (CAL.status !== 'ok') CAL = { ...CAL, status: 'loading' }
    ctx.render()
    inFlight = readCalendar().then((next) => {
      if (next.status === 'ok') { saveCache(next.events, next.readAt); CAL = { status: 'ok', events: next.events, readAt: next.readAt, problem: '' } }
      else if (next.status === 'signed-out' || next.status === 'not-set-up') { dropCache(); CAL = { status: next.status, events: [], readAt: 0, problem: '' } }
      else if (CAL.status === 'ok' || CAL.events.length) CAL = { ...CAL, status: 'ok', problem: next.message || 'Calendar could not be read.' }
      else CAL = { status: 'error', events: [], readAt: 0, problem: next.message || 'Calendar could not be read.' }
    }).catch(() => {
      if (CAL.events.length) CAL = { ...CAL, status: 'ok', problem: 'Calendar could not be read.' }
      else CAL = { status: 'error', events: [], readAt: 0, problem: 'Calendar could not be read.' }
    }).finally(() => { inFlight = null; reading = false; ctx.render() })
    return inFlight
  }

  /* Start, stop and wake the reads as he signs in and out. Called from every render that needs the feed. */
  function ensure() {
    if (REAL.on !== lastOn) {
      lastOn = REAL.on
      clearInterval(timer)
      if (REAL.on) {
        const c = loadCache()
        CAL = c ? { status: 'ok', events: c.events, readAt: c.readAt, problem: '' } : { status: 'loading', events: [], readAt: 0, problem: '' }
        timer = setInterval(() => refresh(true), POLL_MS)
        queueMicrotask(() => refresh())
      } else CAL = { status: 'idle', events: [], readAt: 0, problem: '' }
    }
  }
  const onWake = () => { if (document.visibilityState === 'visible' && REAL.on) refresh() }
  document.addEventListener('visibilitychange', onWake)
  window.addEventListener('focus', onWake)

  /* Sample events for signed-out mode: generic names, placed around now. */
  function demoEvents() {
    const t = new Date(), k = (n) => dkey(addD(t, n)), nm = nowMin(), q = Math.max(6 * 60, Math.floor((nm - 20) / 15) * 15)
    return [
      { uid: 'demo-1', day: k(0), start: 9 * 60 + 30, end: 9 * 60 + 45, title: 'Team standup', allDay: false, people: ['Alex Kim', 'Sam Lee', 'Jordan Park'], link: 'https://meet.example.com/standup' },
      { uid: 'demo-2', day: k(0), start: Math.min(q, 22 * 60), end: Math.min(q, 22 * 60) + 60, title: 'Design review', allDay: false, people: ['Riley Chen', 'Alex Kim', 'Casey Moore', 'Sam Lee', 'Taylor Brooks', 'Morgan Diaz'], where: 'Room 2' },
      { uid: 'demo-3', day: k(0), start: 15 * 60, end: 17 * 60, title: 'Focus time', allDay: false, people: [] },
      { uid: 'demo-4', day: k(1), start: 10 * 60, end: 11 * 60, title: 'Client call, brief at https://docs.example.com/brief', allDay: false, people: ['Jordan Park', 'Avery Stone'], link: 'https://meet.example.com/client' },
      { uid: 'demo-5', day: k(2), start: null, end: null, title: 'Quarter planning week', allDay: true, people: [] },
      { uid: 'demo-6', day: k(3), start: 13 * 60, end: 13 * 60 + 30, title: 'One to one', allDay: false, people: ['Casey Moore', 'Sam Lee'] },
      { uid: 'demo-7', day: k(-1), start: 11 * 60, end: 12 * 60, title: 'Weekly status', allDay: false, people: ['Alex Kim', 'Riley Chen'] },
    ]
  }
  /* What he changed about a block, here or on the phone (blob.calMoves, ops-calmoves.ts). The calendar's own time stays
     in s0/was, so a change always finds its entry again. Second halves and pushed blocks exist only as such a row. */
  function laid(list) {
    const all = (core.blob && core.blob() && core.blob().calMoves) || []
    if (!all.length) return list
    const by = new Map(all.filter((m) => m && !m.part).map((m) => [`${m.day}|${m.uid}|${m.start}`, m])), days = new Set(list.map((e) => e.day))
    const L = list.map((e) => {
      const m = e.allDay || e.start == null ? null : by.get(`${e.day}|${e.uid}|${e.start}`)
      if (!m || m.back) return e
      const own = { ...e, key: evKey(e), s0: e.start, was: { start: e.start, end: e.end } }
      return m.skip ? { ...own, skip: true } : { ...own, start: m.to, end: m.to + m.min }
    })
    for (const m of all) if (m && m.part && !m.back && !m.skip && days.has(m.day)) L.push({ uid: m.uid, day: m.day, start: m.to, end: m.to + m.min, title: m.title, allDay: false, people: [], part: m.part, s0: m.start, key: m.id })
    return L
  }
  const events = () => laid(REAL.on ? (CAL.status === 'ok' ? CAL.events : []) : demoEvents())

  /* Which meetings already have a note: read off the notes themselves, so it cannot drift. */
  function written() {
    const s = new Set(made)
    for (const n of core.blob().notes || []) { const u = n && meetingUidOf(n.body); if (u) s.add(u) }
    return s
  }
  const noteFor = (uid) => (core.blob().notes || []).find((n) => n && meetingUidOf(n.body) === uid)

  function openNote(id) {
    const s = S()
    if (REAL.on) { s.pane = 'notes'; s.nopen = id; s.x_nts_pn = id; ctx.render(); return }
    const n = (core.blob().notes || []).find((x) => x.id === id)
    ctx.toast(n ? `Saved note "${n.title}"` : 'Saved')
  }

  async function writeUp(e) {
    const have = noteFor(e.uid)
    if (have) { openNote(have.id); return }
    if (busy) return
    busy = e.uid; ctx.render()
    const body = meetingNote(e), fold = (x) => String(x || '').normalize('NFKD').replace(/[\u0300-\u036f]/g, '').toLowerCase().trim()
    await core.load()
    const title = core.M ? core.M.noteTitle(body) : body.split('\n')[0]
    const twin = (core.blob().notes || []).some((n) => fold(n.title) === fold(title))
    const r = await core.op('add_note', { body, space: NOTE_SPACE, ...(twin ? { even_if_exists: true } : {}) })
    busy = null
    if (r && r.ok) { made.add(e.uid); const n = noteFor(e.uid); if (n) openNote(n.id); else ctx.render() }
    else ctx.render()
  }

  /* ---------- tasks and reminders on the grid (as the built-in calendar draws them) ---------- */
  const SEC = [['morning', 480], ['noon', 720], ['afternoon', 840], ['evening', 1080]]
  const WCOL = (c) => (c === 'W' ? 'var(--acc)' : c === 'B' ? '#6ee7c8' : 'rgba(255,255,255,.9)')
  const taskMin = (t) => (t.subtasks && t.subtasks.length ? t.subtasks.reduce((a, x) => a + (x.estimateMin || 0), 0) : (t.estimateMin || 30))
  /* The Plan's task list. index.html keeps it in a closure (T0), so it is rebuilt here from the same
     sources: his task rows signed in, the Plan's sample list signed out, plus anything added on Plan. */
  const DEMO_T = [['a1', 'Write down the three things that matter today', 'P', 15], ['a2', 'Call the dentist', 'P', 10], ['a3', 'Tell Alex the garden fence is fixed', 'W', 15], ['a4', 'Read chapter two before the evening class', 'W', 30], ['a5', 'Build the shelves for the workshop', 'P', 240], ['a6', 'Reply to Sam about the banner', 'P', 15], ['a7', 'Pick up the parcel from the print shop', 'P', 10], ['a8', 'Write the monthly update', 'W', 45], ['a9', 'Pick up a birthday gift', 'P', 60], ['a10', 'Check the numbers in the budget sheet', 'W', 30], ['a11', 'Test the new coffee machine', 'P', 30], ['a12', 'Pay the electricity bill', 'P', 20], ['a13', 'Ask the printer about paper sizes', 'W', 30], ['a14', 'Plan the spring trip to the lake', 'P', 90], ['a15', 'Pick paint colours for the workshop', 'P', 60], ['a16', 'Learn the first song on the guitar', 'P', 120], ['a17', 'Draft the first garden newsletter', 'W', 60], ['a18', 'Sort the photos from the summer', 'W', 60], ['a19', 'Ask the library about the reading group', 'P', 30], ['a20', 'Set up the new office printer', 'W', 15], ['a21', 'Collect addresses for the newsletter', 'W', 35], ['a22', 'Clear out the workshop', 'P', 120]].map(([id, t, sp, m]) => ({ id, t, sp, m }))
  function allT() {
    if (typeof ctx.allT === 'function') return ctx.allT()
    const s = S(), gone = s.gone || {}
    const base = REAL.on ? (core.blob().tasks || []).filter((t) => t && t.id && t.title).map((t) => ({ id: t.id, t: t.title, sp: t.space === 'work' ? 'W' : 'P', m: taskMin(t) })) : DEMO_T
    return base.concat(s.added || []).filter((t) => !gone[t.id])
  }
  /* Reminders from the data core (his row, or the demo copy), open and done. */
  const reminders = () => (core.blob().reminders || []).filter((r) => r && r.id && r.title && r.remindAt)

  function dayItems(k, evs, taskList) {
    const s = S(), ev = [], ad = [], i = ctx.DAYS.findIndex((x) => x.k === k), tk = dkey(new Date()), nm = nowMin()
    if (i >= 0) {
      let cur = 0
      const list = taskList.filter((t) => s.pl && s.pl[t.id] && s.pl[t.id].d === i)
      /* a task with a set time stands at that time; the others flow through their part of the day around it */
      const atOf = new Map((core.blob().tasks || []).filter((t) => t && t.at && /^\d\d?:\d\d$/.test(t.at)).map((t) => [t.id, +t.at.split(':')[0] * 60 + +t.at.split(':')[1]]))
      const fixed = list.filter((t) => atOf.has(t.id)).map((t) => { const a = atOf.get(t.id); ev.push({ id: t.id, t: t.t, s: a, m: t.m, c: WCOL(t.sp), on: !!(s.done && s.done[t.id]), kind: 'task' }); return [a, a + Math.max(t.m, 26)] }).sort((x, y) => x[0] - y[0])
      const free = (from, m) => { for (const [a, z] of fixed) if (from < z && from + m > a) from = z; return from }
      SEC.forEach(([id, a]) => { cur = Math.max(cur, a); list.filter((t) => s.pl[t.id].sec === id && !atOf.has(t.id)).forEach((t) => { cur = free(cur, Math.max(t.m, 26)); ev.push({ id: t.id, t: t.t, s: cur, m: t.m, c: WCOL(t.sp), on: !!(s.done && s.done[t.id]), kind: 'task' }); cur += Math.max(t.m, 26) }) })
      list.filter((t) => s.pl[t.id].sec === 'any' && !atOf.has(t.id)).forEach((t) => ad.push({ id: t.id, t: t.t, s: 0, m: 0, c: WCOL(t.sp), on: !!(s.done && s.done[t.id]), kind: 'task' }))
    }
    for (const r of reminders()) {
      if (r.remindAt.slice(0, 10) !== k) continue
      const tm = r.remindAt.slice(11, 16)
      if (tm && tm !== '00:00') ev.push({ id: r.id, t: r.title, s: +tm.slice(0, 2) * 60 + +tm.slice(3, 5), m: 30, c: 'rgba(255,255,255,.6)', on: !!r.doneAt, kind: 'rem' })
      else ad.push({ id: r.id, t: r.title, s: 0, m: 0, c: 'rgba(255,255,255,.6)', on: !!r.doneAt, kind: 'rem' })
    }
    for (const e of evs) {
      if (e.day !== k) continue
      const key = evKey(e)
      if (e.allDay || e.start === null) { ad.push({ id: key, t: e.title, s: 0, m: 0, c: EVC, on: false, kind: 'cal', e }); continue }
      const end = e.end ?? e.start + 60
      const past = e.skip || k < tk || (k === tk && end <= nm)
      ev.push({ id: key, t: e.title, s: e.start, m: Math.max(15, end - e.start), c: EVC, on: past, kind: 'cal', e, now: !e.skip && k === tk && e.start <= nm && nm < end })
    }
    const ov = []
    for (let j = ev.length - 1; j >= 0; j--) { const e = ev[j]; if (e.s >= 1440) { ev.splice(j, 1); ov.push(e) } else if (e.s + e.m > 1440) e.m = 1440 - e.s }
    if (ov.length) ad.push({ id: 'ov' + k, t: ov.length + (ov.length > 1 ? ' more tasks' : ' more task'), s: 0, m: ov.reduce((a, e) => a + e.m, 0), c: 'rgba(255,255,255,.9)', on: false, kind: 'task', over: 1 })
    ev.sort((a, b) => a.s - b.s)
    let grp = [], end = 0
    const close = () => { const n = Math.max(1, ...grp.map((e) => e.lane + 1)); grp.forEach((e) => { e.n = n }); grp = [] }
    for (const e of ev) {
      if (grp.length && e.s >= end) close()
      if (!grp.length) end = 0
      const used = grp.filter((x) => x.s + Math.max(x.m, 26) > e.s).map((x) => x.lane)
      let l = 0; while (used.includes(l)) l++
      e.lane = l; grp.push(e); end = Math.max(end, e.s + Math.max(e.m, 26))
    }
    close()
    return { ev, ad }
  }
  const evKey = (e) => e.key || `${e.uid}|${e.day}|${e.start ?? 'a'}`
  let EVMAP = new Map()

  /* ---------- small renderers ---------- */
  const URL_RE = /https?:\/\/[^\s<>"')\]]+/g
  function linkify(text) {
    let out = '', last = 0, m
    URL_RE.lastIndex = 0
    while ((m = URL_RE.exec(text))) {
      out += esc(text.slice(last, m.index))
      const raw = m[0].replace(/[.,;:]+$/, '')
      let label = raw
      try { label = new URL(raw).hostname.replace(/^www\./, '') } catch { /* keep */ }
      out += `<a class="clink" href="${esc(raw)}" title="${esc(raw)}" target="_blank" rel="noreferrer">${esc(label)}${I('ext', 12)}</a>`
      last = m.index + raw.length
    }
    return out + esc(text.slice(last))
  }
  const plainTitle = (t) => t.replace(URL_RE, (u) => { try { return new URL(u).hostname.replace(/^www\./, '') } catch { return u } })
  function badge(e) {
    if (e.allDay || e.start === null) return ''
    if (e.skip) return '<span class="cbadge">Skipped</span>'
    const tk = dkey(new Date()), nm = nowMin(), end = e.end ?? e.start + 60
    if (e.day !== tk) return ''
    if (e.start <= nm && nm < end) return '<span class="cbadge live">Now</span>'
    if (end <= nm && nm < end + GRACE_MIN) return '<span class="cbadge">Just ended</span>'
    return ''
  }
  const when = (e) => (e.allDay || e.start === null ? 'All day' : `${HM(e.start)}${e.end != null ? ` to ${HM(e.end)}` : ''}`)
  function dayWord(day) {
    const today = dkey(new Date())
    if (day === today) return 'Today'
    if (day === dkey(addD(new Date(), 1))) return 'Tomorrow'
    if (day === dkey(addD(new Date(), -1))) return 'Yesterday'
    return parseK(day).toLocaleDateString('en-GB', { weekday: 'long', day: 'numeric', month: 'long' })
  }
  function doButtons(e, w, big) {
    const has = w.has(e.uid)
    const join = e.link ? `<a class="pill m press cjoin" href="${esc(e.link)}" target="_blank" rel="noreferrer">${I('ext', 14)}Join</a>` : ''
    const wr = has
      ? (big ? `<button class="pill m press" data-act="x_cal_write" data-v="${esc(evKey(e))}">Open the note</button><span class="cdone">Written up</span>` : '<span class="cdone">Written up</span>')
      : `<button class="pill ${big ? 'w' : 'm'} press" data-act="x_cal_write" data-v="${esc(evKey(e))}" ${busy === e.uid ? 'disabled' : ''}>${busy === e.uid ? 'Writing' : 'Write it up'}</button>`
    return join + wr
  }
  const peopleLine = (p, max = 4) => (p && p.length ? esc(p.slice(0, max).join(', ')) + (p.length > max ? ` +${p.length - max}` : '') : '')

  function agendaRow(e, w) {
    return `<div class="crow${badge(e).includes("live") ? " live" : ""}" data-k="ca-${esc(evKey(e))}">
      <span class="cwhen num">${when(e)}</span>
      <button class="cwhat press" data-act="x_cal_ev" data-v="${esc(evKey(e))}"><b>${esc(plainTitle(e.title))}</b>${e.people && e.people.length ? `<small>${peopleLine(e.people)}</small>` : e.where ? `<small>${esc(e.where)}</small>` : ''}</button>
      <span class="cdo">${badge(e)}${doButtons(e, w, false)}</span></div>`
  }

  /* The meeting prompt (V1 meetingprompt.tsx): now or next, Write it up or Open the note.
     The cross hides it for that one meeting, on this device; the next meeting shows again. */
  const HIDE_KEY = 'mc:meethide'
  const hidden = () => { try { return JSON.parse(localStorage.getItem(HIDE_KEY)) || [] } catch { return [] } }
  function meetBar() {
    ensure()
    if (!core.blob) return ''
    const evs = events()
    const f = evs.length ? meetingToWriteUp(evs, new Date()) : null
    if (!f || hidden().includes(evKey(f.event))) return ''
    const e = f.event, today = dkey(new Date())
    const said = f.state === 'now' ? `${esc(plainTitle(e.title))} until ${HM(e.end ?? e.start)}`
      : e.day === today ? `${esc(plainTitle(e.title))} at ${HM(e.start)}` : `${esc(plainTitle(e.title))}, ${shortDate(e.day)} at ${HM(e.start)}`
    const has = !!noteFor(e.uid)
    return `<div class="cmeet" data-k="cmeet"><span class="cbadge${f.state === "now" ? " live" : ""}">${f.state === 'now' ? 'Now' : 'Next'}</span><button class="cmw press" data-act="x_cal_ev" data-v="${esc(evKey(e))}">${said}</button>${e.link ? `<a class="pill m press" href="${esc(e.link)}" target="_blank" rel="noreferrer">${I('ext', 14)}Join</a>` : ''}<button class="pill w press" data-act="x_cal_write" data-v="${esc(evKey(e))}" ${busy === e.uid ? 'disabled' : ''}>${has ? 'Open the note' : busy === e.uid ? 'Writing' : 'Write it up'}</button><button class="ibs press" data-act="x_cal_hide" data-v="${esc(evKey(e))}" aria-label="Close" title="Close for this meeting">${I('x', 17)}</button></div>`
  }

  function statusLine() {
    if (!REAL.on) return '<span class="cstat">Sample events. Sign in to read your calendar.</span>'
    if (CAL.status === 'loading' || CAL.status === 'idle') return '<span class="cstat">Reading the calendar</span>'
    if (CAL.status === 'signed-out') return '<span class="cstat">Sign in again to read the calendar.</span>'
    if (CAL.status === 'not-set-up') return '<span class="cstat">No calendar feed connected yet.</span>'
    if (CAL.status === 'error') return `<span class="cstat bad">Calendar could not be read. ${esc(CAL.problem)}</span>`
    if (CAL.problem) return `<span class="cstat bad">Last refresh did not land. ${esc(CAL.problem)}</span>`
    return ''
  }

  /* Move, resize or skip a block for its day. Only here and on the phone: the calendar entry itself is never touched. */
  function moveRow(e) {
    if (e.allDay || e.start == null || e.day < dkey(new Date())) return ''
    const end = e.end ?? e.start + 60, b = (v, l, off) => `<button class="pill m press" data-act="x_cal_mv" data-v="${v}"${off || moving ? ' disabled' : ''}>${l}</button>`
    const was = e.skip ? `Skipped. In your calendar ${when(e.was)}.` : e.was ? `Moved. In your calendar ${when(e.was)}.` : e.part ? 'Only here and on your phone, not in your calendar.' : ''
    const back = e.was || e.part ? b('back', e.part ? 'Remove' : 'Put it back') : ''
    return `<div class="cmv">${was ? `<p>${was}</p>` : ''}${e.skip ? `<div>${back}</div>` : `<div>${b('-30,0', '30 min earlier', e.start < 30)}${b('30,0', '30 min later', end + 30 > 1440)}${b('0,-15', 'Shorter', end - e.start <= 15)}${b('0,15', 'Longer', end + 15 > 1440)}${e.part ? '' : b('skip', 'Skip')}${back}</div>`}</div>`
  }
  let moving = false
  async function move(e, v) {
    if (moving) return
    moving = true; ctx.render()
    const end = e.end ?? e.start + 60, [dt, dl] = v.split(',').map(Number)
    const args = { day: e.day, uid: e.uid, start: HM(e.s0 ?? e.start), title: e.title, ...(e.part ? { part: e.part } : {}), ...(v === 'back' ? { back: true } : v === 'skip' ? { skip: true } : { to: HM(e.start + dt), minutes: Math.max(15, end - e.start + dl) }) }
    try { await core.op('move_calendar_block', args) } finally { moving = false }
    if (v === 'back' && e.part) open = null
    ctx.render()
  }

  function sheet() {
    const e = open && EVMAP.get(open)
    if (!e) return ''
    const w = written()
    return `<div class="csh-bg" data-csh="1"><div class="csh g" role="dialog" aria-label="${esc(plainTitle(e.title))}">
      <div class="pd"><div class="t"><h2>${linkify(e.title)}</h2><small>${dayWord(e.day)}, ${when(e)}</small></div>${badge(e)}<button class="ib press" data-act="x_cal_close" aria-label="Close">${I('x', 17)}</button></div>
      ${e.where ? `<p class="cline">${I('pin', 16)}<span>${linkify(e.where)}</span></p>` : ''}
      ${e.people && e.people.length ? `<div class="cline top">${I('cpeople', 16)}<div class="cpeople">${e.people.map((p, i) => `<span${i === 0 ? ' title="Organiser"' : ''}>${esc(p)}</span>`).join('')}</div></div>` : ''}
      ${moveRow(e)}
      <div class="cacts">${doButtons(e, w, true)}</div>
    </div></div>`
  }

  /* ---------- the page ---------- */
  function tPage() {
    ensure()
    const s = S(), v = s.cv || 'week', a = s.cd ? parseK(s.cd) : ctx.DAYS[ctx.TODAY].date, tk = dkey(new Date())
    const fmt = (d, o) => d.toLocaleDateString('en-GB', o)
    let days, title
    if (v === 'month') { const f = new Date(a.getFullYear(), a.getMonth(), 1, 12), st = mondayOf(f), n = Math.ceil(((f.getDay() + 6) % 7 + new Date(a.getFullYear(), a.getMonth() + 1, 0).getDate()) / 7) * 7; days = Array.from({ length: n }, (_, i) => addD(st, i)); title = fmt(f, { month: 'long', year: 'numeric' }) }
    else if (v === 'day') { days = [a]; title = fmt(a, { weekday: 'long', day: 'numeric', month: 'long' }) }
    else { const st = mondayOf(a); days = Array.from({ length: 7 }, (_, i) => addD(st, i)); const e = days[6]; title = st.getMonth() === e.getMonth() ? `${st.getDate()} to ${fmt(e, { day: 'numeric', month: 'long' })}` : `${fmt(st, { day: 'numeric', month: 'short' })} to ${fmt(e, { day: 'numeric', month: 'short' })}` }
    const evs = events(), tl = allT()
    EVMAP = new Map(evs.map((e) => [evKey(e), e]))
    const data = days.map((d) => ({ d, k: dkey(d), ...dayItems(dkey(d), evs, tl) }))
    const inR = data.filter((x) => v !== 'month' || x.d.getMonth() === a.getMonth())
    const nEv = inR.reduce((q, x) => q + x.ev.concat(x.ad).filter((e) => e.kind === 'cal').length, 0)
    const n = inR.reduce((q, x) => q + x.ev.concat(x.ad).filter((e) => e.kind !== 'cal').length, 0)
    const tot = inR.reduce((q, x) => q + x.ev.filter((e) => e.kind === 'task').reduce((z, e) => z + e.m, 0), 0)
    const sum = [nEv ? `${nEv} ${nEv === 1 ? 'event' : 'events'}` : '', n ? `${n} planned${tot ? ', ' + hmin(tot) : ''}` : ''].filter(Boolean).join(', ') || 'Nothing planned'
    const bar = `<div class="ctb"><button class="pill m sq press" data-act="cnav" data-v="-1" aria-label="Previous">${I('prev', 18)}</button><button class="pill m press" data-act="cnav" data-v="0">Today</button><button class="pill m sq press" data-act="cnav" data-v="1" aria-label="Next">${I('next', 18)}</button><h2>${title}</h2>
      <div class="r"><span class="sub">${sum}</span>${REAL.on ? `<button class="pill m sq press${reading ? ' spin' : ''}" data-act="x_cal_refresh" aria-label="${reading ? 'Reading' : 'Refresh the calendar'}" title="${reading ? 'Reading' : 'Refresh'}" ${reading ? 'disabled' : ''}>${I('refresh', 17)}</button>` : ''}<div class="seg g" data-seg>${[['day', 'Day'], ['week', 'Week'], ['month', 'Month']].map(([k, l]) => `<button data-act="cview" data-v="${k}" aria-pressed="${v === k}">${l}</button>`).join('')}<i class="lens g"></i></div></div></div>`
    const st = statusLine(), mb = meetBar()
    const strip = mb || st ? `<div class="cstrip">${mb}${st}</div>` : ''
    if (v === 'month') {
      const cell = (x) => {
        const all = x.ad.concat(x.ev), out = x.d.getMonth() !== a.getMonth(), shown = all.slice(0, 3)
        return `<button class="mc press${out ? ' out' : ''}${x.k === tk ? ' td' : ''}" data-act="cday" data-v="${x.k}" aria-label="${fmt(x.d, { weekday: 'long', day: 'numeric', month: 'long' })}"><b class="num">${x.d.getDate()}</b>${shown.map((e) => `<span class="mch${e.on ? ' on' : ''}${e.kind === 'cal' ? ' cal' : ''}" style="--c:${e.c}"><i></i><span>${e.kind === 'cal' && e.e.start != null ? `<em>${HM(e.e.start)}</em> ` : ''}${esc(e.kind === 'cal' ? plainTitle(e.t) : e.t)}</span></span>`).join('')}${all.length > 3 ? `<span class="more">${all.length - 3} more</span>` : ''}</button>`
      }
      return `<div class="in"><section class="card g cal xcal" style="--i:1">${bar}${strip}<div class="mg" style="grid-template-rows:auto repeat(${data.length / 7},minmax(calc(92px*var(--u)),1fr))">${['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'].map((w) => `<div class="wd">${w}</div>`).join('')}${data.map(cell).join('')}</div></section>${sheet()}</div>`
    }
    const N = days.length, cols = `grid-template-columns:56px repeat(${N},minmax(0,1fr))`, anyAd = data.some((x) => x.ad.length)
    const evAttr = (e) => (e.kind === 'cal' ? `role="button" tabindex="0" data-act="x_cal_ev" data-v="${esc(e.id)}"` : e.kind === 'rem' ? `role="button" tabindex="0" data-act="x_rem_go" data-v="${esc(e.id)}"` : '')
    const evHtml = (e) => {
      const top = (Math.max(e.s, CH0 * 60) - CH0 * 60) / 60 * PH, h = Math.max(24, e.m / 60 * PH - 3)
      return `<div class="ev s cev${e.on ? ' on' : ''}${e.kind === 'rem' ? ' rem' : ''}${e.kind === 'cal' ? ' xev' : ''}${e.now ? ' isnow' : ''}${e.kind === 'cal' && e.e.skip ? ' skp' : ''}${e.n > 1 ? ' nar' : ''}" data-k="${esc(e.id)}" ${evAttr(e)} style="top:${top}px;height:${h}px;--ln:${Math.max(1, Math.floor((h - 8) / 14))};left:calc(${e.lane / e.n * 100}% + 3px);width:calc(${100 / e.n}% - 6px);--c:${e.c}" title="${esc(e.kind === 'cal' ? plainTitle(e.t) : e.t)}, ${HM(e.s)}"><b>${esc(e.kind === 'cal' ? plainTitle(e.t) : e.t)}</b>${h >= 36 ? `<span>${HM(e.s)}${e.kind === 'rem' ? '' : ' to ' + HM(e.s + e.m)}${e.kind === 'cal' && e.e.people && e.e.people.length > 1 ? `, ${e.e.people.length} people` : ''}</span>` : ''}</div>`
    }
    const head = `<div class="cg head" style="${cols}"><div></div>${data.map((x) => `<button class="cdh${x.k === tk ? ' td' : ''}" data-act="cday" data-v="${x.k}">${fmt(x.d, { weekday: 'short' })}<b class="num">${x.d.getDate()}</b></button>`).join('')}</div>`
    const adr = anyAd ? `<div class="cad" style="${cols}"><div>All day</div>${data.map((x) => `<div>${x.ad.map((e) => `<div class="ev s cev${e.kind === 'rem' ? ' rem' : ''}${e.kind === 'cal' ? ' xev' : ''}${e.on ? ' on' : ''}" ${evAttr(e)} style="--c:${e.c}" title="${e.over ? 'Does not fit in the day, ' : ''}${esc(e.t)}"><b>${esc(e.kind === 'cal' ? plainTitle(e.t) : e.t)}</b>${e.over ? `<span>${ctx.dur(e.m)}, no room today</span>` : ''}</div>`).join('')}</div>`).join('')}</div>` : ''
    PH = 56 * (window.__u || 1)
    const nm = nowMin(), now = nm >= CH0 * 60 && nm < CH1 * 60 ? (nm - CH0 * 60) / 60 * PH : null
    const body = `<div class="sc" id="calSc"><div class="cg" style="${cols}"><div class="hrs">${Array.from({ length: CH1 - CH0 }, (_, i) => `<div class="hr"><span>${HM((CH0 + i) * 60)}</span></div>`).join('')}</div>${data.map((x) => `<div class="col${x.k === tk ? ' td' : ''}" style="height:${(CH1 - CH0) * PH}px">${x.ev.map(evHtml).join('')}${x.k === tk && now != null ? `<i class="nowl" style="top:${now}px"></i>` : ''}</div>`).join('')}</div></div>`
    if (v === 'day') {
      const k = data[0].k, w = written()
      const list = evs.filter((e) => e.day === k).sort((x, y) => (x.start ?? -1) - (y.start ?? -1))
      const ag = `<aside class="cag"><div class="cagh"><h3>${dayWord(k)}</h3><span class="cnt num">${list.length}</span></div><div class="cagl">${list.length ? list.map((e) => agendaRow(e, w)).join('') : `<p class="sub">${REAL.on && CAL.status !== 'ok' ? 'No calendar events to show.' : 'Nothing in the calendar this day.'}</p>`}</div></aside>`
      return `<div class="in"><section class="card g cal xcal cdv" style="--i:1">${bar}${strip}<div class="cday2"><div class="cgrid">${head}${adr}${body}</div>${ag}</div></section>${sheet()}</div>`
    }
    return `<div class="in"><section class="card g cal xcal" style="--i:1">${bar}${strip}${head}${adr}${body}</section>${sheet()}</div>`
  }

  function slot() { return `<button class="g calbtn press" data-act="page" data-v="plan" aria-label="Plan">${I('plan', 19)}<span>Plan</span></button>` }

  async function act(a, v) {
    if (a === 'ev') { open = v; ctx.render(); return }
    if (a === 'close') { open = null; ctx.render(); return }
    if (a === 'hide') { try { localStorage.setItem(HIDE_KEY, JSON.stringify([...hidden(), v].slice(-30))) } catch { /* blocked */ } ctx.render(); return }
    if (a === 'refresh') { refresh(true); return }
    if (a === 'mv') { const e = events().find((x) => evKey(x) === open); if (e) await move(e, v); return }
    if (a === 'write') {
      let e = EVMAP.get(v)
      if (!e) { const evs = events(); e = evs.find((x) => evKey(x) === v) }
      if (!e) return
      open = null
      await writeUp(e)
    }
  }
  document.addEventListener('pointerdown', (e) => { if (open && e.target.classList && e.target.classList.contains('csh-bg')) { open = null; ctx.render() } })
  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && open) { e.stopPropagation(); e.preventDefault(); open = null; ctx.render(); return }
    if ((e.key === 'Enter' || e.key === ' ') && e.target && e.target.matches && e.target.matches('.xev[data-act],.cev.rem[data-act]')) { e.preventDefault(); e.target.click() }
  }, true)

  return {
    pages: { calendar: { title: 'Calendar', render: tPage, slot } },
    /* For Plan: the meeting prompt row (now or next meeting, Write it up / Open the note). Empty string when there is none. */
    meetBar,
    act,
  }
}
