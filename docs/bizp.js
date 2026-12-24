/* Business workspace pages for the glass app: Today, Clients, Meetings, Outreach and the Off-Plate plan,
   plus the prospect card that every Business page (Overview included) opens.
   Rebuilt from V1: src/business.tsx (BusinessPage, ClientsPage, ClientSpace, MeetingsPage, PasteTranscript),
   src/prospects.tsx (BusinessView, table, board, ProspectCard, AddProspect) and src/prospectcalc.ts.

   Data: prospects live in mc_prospects, not in the page's copy of the blob. Signed in they are read with
   data.js loadProspects() and every change is core.op(name, args, { server: true }), then read again.
   Signed out they live in the demo blob (core.seed) and core.op runs on that copy.
   Transcripts are notes titled "Transcript: <client>, <day>"; the plan is the Off-Plate project's tasks.
   No client name lives in this file: the demo businesses are invented. */
import { core } from './core.js?v=242254x'

let X = null
const SB = 'https://fhfempisopwsdkmvywbt.supabase.co'
const esc = (s) => X.esc(String(s == null ? '' : s))
const DAY = 864e5
const noon = (d) => Date.parse(d + 'T12:00:00')
const keyOf = (t) => { const d = new Date(t); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}` }
const addDays = (d, n) => keyOf(noon(d) + n * DAY)
const fmtDay = (d) => { const t = noon(d); return Number.isNaN(t) ? String(d) : new Date(t).toLocaleDateString('en-GB', { day: 'numeric', month: 'short' }) }
const hhmm = (m) => (m == null ? 'All day' : `${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`)
const today = () => core.today()
const plural = (n, one, many) => `${n} ${n === 1 ? one : many}`

/* ================= prospectcalc.ts ================= */
const SHEET = ['Prospect', 'Audit to create', 'Audited', 'Build', 'Ready to contact', 'Contacted', '1st reminder sent', '2nd reminder sent (personal)', 'Sequence finished, watching', 'Letter reminder sent', 'Call / visit', 'Responded waiting', 'Meeting planned', 'Offer preparation', 'On hold', 'Acquired', 'Lost', 'Rejected', 'Dropped']
const TALKING = 'Responded waiting', MEETING = 'Meeting planned', OFFER = 'Offer preparation', ON_HOLD = 'On hold', WON = 'Acquired', LOST = 'Lost', REJECTED = 'Rejected', DROPPED = 'Dropped'
const NOT_OPEN = [TALKING, MEETING, OFFER, ON_HOLD, WON, LOST, REJECTED, DROPPED]
const BOARD_ALWAYS = [TALKING, WON, LOST]
const LEGACY = { reach: 'Ready to contact', contacted: 'Contacted', talking: TALKING, won: WON, lost: LOST, 'Audit to review': 'Audited', 'Build: ideas to review': 'Build', 'Build: building': 'Build', 'Email to prepare': 'Ready to contact', 'In conversation': TALKING }
const normStage = (s) => (typeof s === 'string' && s.trim() ? LEGACY[s.trim()] || s.trim() : 'Prospect')
const stageRank = (s) => { const i = SHEET.indexOf(s); return i >= 0 ? i : SHEET.indexOf(TALKING) - 0.5 }
const isDead = (s) => s === LOST || s === REJECTED || s.startsWith(DROPPED) // 'Dropped: AI slop site' too
const isOpen = (p) => !NOT_OPEN.includes(p.stage) && !isDead(p.stage)
const inSequence = (p) => isOpen(p) && stageRank(p.stage) >= stageRank('Ready to contact')
const SOURCES = [['found', 'Found them'], ['inbound', 'They reached out'], ['friend', 'Friend'], ['referral', 'Friend of a friend'], ['met', 'Met in person']]
const STEPS = [['work', 'Work email'], ['reminder', 'Reminder'], ['personal', 'Personal email'], ['call', 'Call'], ['visit', 'Visit']]
const label = (list, id) => (list.find((x) => x[0] === id) || [id, id])[1]
const cleanDomain = (s) => String(s || '').trim().toLowerCase().replace(/^[a-z]+:\/\//, '').replace(/^www\./, '').replace(/[/?#].*$/, '')
function nextStep(p) {
  if (!inSequence(p)) return null
  const done = new Set(p.touches.map((t) => t.step))
  for (const s of ['work', 'reminder', 'personal']) if (!done.has(s)) return s
  return done.has('call') || done.has('visit') ? null : 'callOrVisit'
}
function age(p, t) {
  const last = p.touches.map((x) => x.day).sort().slice(-1)[0]
  return { days: Math.max(0, Math.round((noon(t) - noon(last || keyOf(p.createdAt || Date.now()))) / DAY)), since: last ? 'touch' : 'added' }
}
const BASE = { inbound: 60, friend: 50, referral: 40, met: 35, found: 15 }
function replyOdds(p) {
  if (!inSequence(p)) return null
  const decider = p.people.some((x) => x.decides && (x.email || x.phone))
  return Math.max(5, Math.min(100, (BASE[p.source] ?? 15) + (decider ? 10 : 0) - 10 * p.touches.length))
}
const isReady = (p, t) => { if (!isOpen(p) || !p.touches.length) return false; const n = nextStep(p); return n !== null && n !== 'work' && age(p, t).days >= 2 }
function phase(s) {
  if (isDead(s)) return 'lost'
  if (s === WON) return 'won'
  if (s === ON_HOLD) return 'hold'
  if (s === TALKING || s === MEETING || s === OFFER) return 'talking'
  if (stageRank(s) >= stageRank('Contacted')) return 'contacted'
  if (stageRank(s) >= stageRank('Ready to contact')) return 'reach'
  return s.startsWith('Build') ? 'build' : stageRank(s) < stageRank('Audited') || s === 'Proposed' || s === 'Approved' ? 'raw' : 'research'
}
const allStages = (list) => [...new Set([...SHEET, ...list.map((p) => p.stage)])].sort((a, b) => stageRank(a) - stageRank(b))
const boardStages = (list) => [...new Set([...list.map((p) => p.stage), ...BOARD_ALWAYS])].sort((a, b) => stageRank(a) - stageRank(b))
const AVOID_DAYS = 7
function nextLabel(p) {
  if (p.replied && isOpen(p)) return 'They replied'
  const n = nextStep(p)
  if (n === 'callOrVisit') return 'Call or visit'
  if (n) return label(STEPS, n)
  if (!inSequence(p) && isOpen(p)) return ''
  return p.stage === TALKING || p.stage === MEETING ? ((p.next || (p.sheet && p.sheet.nextOn)) && whoseTurn(p) === 'me' ? 'Your move' : 'Their move') : isOpen(p) ? 'Sequence done' : p.stage
}
function ageLabel(p, t) {
  if (p.replied && p.replied.day && isOpen(p)) return { t: p.replied.day === t ? 'today' : 'on ' + fmtDay(p.replied.day), stale: false }
  const a = age(p, t), n = a.days === 0 ? 'today' : a.days === 1 ? '1 day' : `${a.days} days`
  const last = [...p.touches].sort((x, y) => x.day.localeCompare(y.day)).slice(-1)[0]
  const s = a.since === 'added' ? (a.days === 0 ? 'added today' : `added ${n} ago`) : (a.days === 0 ? `${label(STEPS, last.step).toLowerCase()} today` : `${n} since ${label(STEPS, last.step).toLowerCase()}`)
  return { t: s, stale: isOpen(p) && a.days >= AVOID_DAYS }
}

/* ================= business.tsx ================= */
const COLS = [['outreach', 'Outreach'], ['contacted', 'Contacted'], ['conversation', 'In conversation'], ['active', 'Active'], ['done', 'Done']]
function colOf(p) {
  if (isDead(p.stage)) return null
  if (p.stage === WON) return p.closed ? 'done' : 'active'
  if (p.stage === TALKING || p.stage === MEETING || p.stage === OFFER || p.stage === ON_HOLD) return 'conversation'
  return stageRank(p.stage) >= stageRank('Contacted') ? 'contacted' : 'outreach'
}
const DROP = { outreach: { stage: 'Ready to contact' }, contacted: { stage: 'Contacted' }, conversation: { stage: TALKING }, active: { stage: WON }, done: { stage: WON, closed: true } }
const isLive = (p) => { const c = colOf(p); return c === 'conversation' || c === 'active' }
const ISO = /^\d{4}-\d{2}-\d{2}/
const sheetDay = (v) => (v && ISO.test(v) ? v.slice(0, 10) : null)
function quietDays(p, now = Date.now()) {
  const s = p.sheet || {}
  const days = [...p.touches.map((t) => t.day), p.replied && p.replied.day, sheetDay(s.lastTouchAt), sheetDay(s.lastReplyAt), sheetDay(s.lastSentAt)]
  const stamps = [(p.next && p.next.at) || 0, ...days.map((d) => (d ? noon(d) || 0 : 0))]
  return Math.max(0, Math.floor((now - Math.max(...stamps, p.createdAt || 0)) / DAY))
}
const laterOn = (p, t = today()) => { const d = sheetDay(p.sheet && p.sheet.followUpOn); return d && d > t ? d : null }
const nextText = (p) => (p.next && p.next.text) || (p.sheet && p.sheet.nextStep) || ''
/* his own choice on the card wins; then a reply newer than the last sync; then what the sync read in Gmail (who wrote last).
   Nothing known = the client's turn, unless their reply is the last thing on the card. It used to say "me" for everybody. */
const whoseTurn = (p) => {
  if (p.next) return p.next.on
  const s = p.sheet || {}, rep = (p.replied && p.replied.day) || '', seen = sheetDay(s.lastTouchAt) || sheetDay(s.lastReplyAt) || ''
  if (s.nextOn && rep <= seen) return s.nextOn === 'them' ? 'client' : 'me'
  if (s.emailsSent && rep <= seen && p.stage !== WON) return 'client' // the sync read the conversation and he owes nothing
  if (rep) return p.touches.some((t) => t.day > rep) ? 'client' : 'me'
  return p.stage === WON || p.stage === OFFER ? 'me' : 'client'
}
/* they wrote last and he has not answered: the only meaning of "to answer" in Business */
const owesReply = (p) => !isDead(p.stage) && p.stage !== WON && whoseTurn(p) === 'me' && !!((p.replied && p.replied.day) || (p.sheet && p.sheet.lastReplyAt)) && !(p.sheet && sheetDay(p.sheet.followUpOn) && !/^Answer /.test(p.sheet.nextStep || ''))
const onMe = (p) => whoseTurn(p) === 'me'
/* one meaning of "waiting on you" for the Today count, the board and the client */
const waitsOnMe = (p) => onMe(p) && !laterOn(p)
const byUrgency = (a, b) => Number(!onMe(a)) - Number(!onMe(b)) || quietDays(b) - quietDays(a) || a.name.localeCompare(b.name)
const isTranscript = (n) => !!n && typeof n.title === 'string' && n.title.startsWith('Transcript:')
const norm = (s) => String(s || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/\b(s\.?r\.?o\.?|a\.?s\.?|spol\.)/g, '').trim()
function clientFor(e, list) {
  const hay = norm([e.title, e.where || '', ...(e.people || [])].join(' '))
  return list.find((p) => [p.name, (p.domain || '').split('.')[0], ...p.people.map((x) => x.name)].map(norm).filter((k) => k.length >= 4).some((k) => hay.includes(k)))
}
const isMeeting = (e) => !e.allDay && (!!e.link || (e.people ? e.people.length : 0) > 1)

/* ================= the store ================= */
const ST = {
  rows: null, mode: '', loading: false, err: '', cal: null, calAt: 0, calBusy: false,
  open: null, client: null, add: null, tr: null, dd: null, ddPos: null, arm: null, lt: null, np: '', more: {}, shown: 150,
  view: lsGet('mc2-biz-layout') === 'board' ? 'board' : 'table', f: { q: '', country: '', stage: '', source: '', sort: 'sheet', ...lsJson('mc2-biz-filters') },
  ptask: '', pdoneAll: false, ddBody: '',
}
function lsGet(k) { try { return localStorage.getItem(k) } catch { return null } }
function lsJson(k) { try { return JSON.parse(localStorage.getItem(k) || '{}') || {} } catch { return {} } }
function lsSet(k, v) { try { localStorage.setItem(k, v) } catch { /* private mode */ } }
const live = () => !!(X && X.REAL && X.REAL.on)
const norm1 = (p) => ({ ...p, stage: normStage(p.stage), touches: Array.isArray(p.touches) ? p.touches : [], people: Array.isArray(p.people) ? p.people : [], source: p.source || 'found' })
let demoCache = null, demoRef = null
function rows() {
  const m = live() ? 'live' : 'demo'
  if (ST.mode !== m) { ST.mode = m; ST.rows = null; ST.err = ''; ST.cal = null; ST.calAt = 0 }
  if (m === 'demo') {
    const list = core.blob().prospects || []
    if (list !== demoRef) { demoRef = list; demoCache = list.filter((p) => p && p.name).map(norm1) }
    return demoCache
  }
  if (!ST.rows && !ST.loading && !ST.err) load()
  return ST.rows
}
async function dataMod() { if (!X.REAL.mod) X.REAL.mod = await import('./data.js?v=242254x'); return X.REAL.mod }
async function load() {
  ST.loading = true
  try {
    const dm = await dataMod()
    if (!ST.rows) await dm.applySheetSnapshot().catch(() => {}) // a sync since the last visit
    const r = await dm.loadProspects()
    if (r.ok) { ST.rows = r.rows.map(norm1); ST.err = ''; ST.at = Date.now() } else ST.err = r.message || 'Could not load the prospects'
  } catch (e) { ST.err = String((e && e.message) || e) }
  ST.loading = false
  X.render()
}
/* the Quarter page counts first contacts from these. at = when they were read, 0 = not yet */
export const prospectStore = { get: () => ({ rows: X ? rows() : null, at: live() ? ST.at || 0 : Date.now() }), reload: () => { if (X && live() && !ST.loading) return load() } }
const byId = (id) => (rows() || []).find((p) => p.id === id)

/** Every change: the connector's own operation. Signed in it runs on the server (prospects are not in the
 *  page's blob), with an optional patch shown at once, then the cards are read again. */
async function op(name, args, patch) {
  if (live()) {
    if (patch && ST.rows) {
      const i = ST.rows.findIndex((p) => p.id === args.id)
      if (i >= 0) { const next = [...ST.rows]; next[i] = norm1({ ...next[i], ...patch(next[i]) }); ST.rows = next; X.render() }
    }
    const r = await core.op(name, args, { server: true })
    await load()
    return r
  }
  const r = await core.op(name, args)
  X.render()
  return r
}
/* the same, for rows that live in his blob (notes, tasks) */
async function bop(name, args) { const r = await core.op(name, args); X.render(); return r }

/* ---- the calendar (read only, through the calendar function) ---- */
function calEnsure() {
  if (ST.calBusy) return
  if (ST.cal && Date.now() - ST.calAt < 600000) return
  ST.calBusy = true
  if (!live()) { ST.cal = { status: 'ok', events: demoEvents() }; ST.calAt = Date.now(); ST.calBusy = false; return }
  ;(async () => {
    try {
      const t = await (await dataMod()).token()
      const res = await fetch(SB + '/functions/v1/calendar?days=31', { headers: t ? { Authorization: 'Bearer ' + t } : {} })
      const j = await res.json().catch(() => null)
      ST.cal = j && Array.isArray(j.events) ? { status: 'ok', events: j.events } : { status: 'off' }
    } catch { ST.cal = { status: 'off' } }
    ST.calAt = Date.now(); ST.calBusy = false; X.render()
  })()
}
function clientMeetings(list) {
  const ev = ST.cal && ST.cal.status === 'ok' ? ST.cal.events : []
  return ev.filter((e) => e && !e.allDay && isMeeting(e)).map((e) => ({ e, p: clientFor(e, list) })).filter((m) => m.p)
}
const notes = () => (core.blob().notes || []).filter((n) => n && n.id)

/* ================= invented demo businesses (signed out) ================= */
const DEMO_NAMES = ['Northgate Bakery', 'Harbour Dental', 'Willow Print Shop', 'Atlas Plumbing', 'Fern & Stone Florist', 'Lumen Opticians', 'Corner Cycles', 'Riverside Physio', 'Oakline Joinery', 'Pixel Pet Care', 'Summit Fitness', 'Saffron Kitchen', 'Bright Tutors', 'Tidewater Cafe', 'Granite Law', 'Juniper Spa', 'Kiln Pottery', 'Marlow Motors', 'Nimbus Cleaning', 'Olive Garden Centre', 'Parcel Post Studio', 'Quill Stationers', 'Rowan Yoga', 'Sable Tailors']
const DEMO_STAGES = ['Acquired', 'Responded waiting', 'Meeting planned', 'On hold', '1st reminder sent', 'Contacted', 'Contacted', '2nd reminder sent (personal)', 'Ready to contact', 'Ready to contact', 'Build', 'Build', 'Audited', 'Audited', 'Audited', 'Prospect', 'Prospect', 'Audit to create', 'Dropped', 'Rejected', 'Contacted', 'Audited', 'Prospect', 'Build']
const DEMO_PEOPLE = ['Sam Carter', 'Jamie Brooks', 'Alex Morgan', 'Taylor Reed', 'Jordan Ellis', 'Casey Quinn', 'Riley Hayes', 'Morgan Price']
const NICHES = ['Bakery', 'Dentist', 'Print shop', 'Plumber', 'Florist', 'Optician', 'Bike shop', 'Physio', 'Joinery', 'Pet care', 'Gym', 'Restaurant', 'Tutoring', 'Cafe', 'Law firm', 'Spa', 'Pottery', 'Car repair', 'Cleaning', 'Garden centre', 'Studio', 'Stationery', 'Yoga', 'Tailor']
function demoRows() {
  const t = keyOf(Date.now()), d = (n) => addDays(t, -n), now = Date.now()
  const SENT = ['Contacted', '1st reminder sent', '2nd reminder sent (personal)', 'Responded waiting', 'Meeting planned', 'On hold', 'Acquired']
  return DEMO_NAMES.map((n, i) => {
    const st = DEMO_STAGES[i], sent = SENT.includes(st), slug = n.toLowerCase().replace(/[^a-z]+/g, '')
    const person = DEMO_PEOPLE[i % DEMO_PEOPLE.length]
    const touches = sent ? [{ id: `touch-demo-${i}a`, day: d(20 - (i % 6)), step: 'work', subject: 'A quick idea for your website' }, { id: `touch-demo-${i}b`, day: d(14 - (i % 5)), step: 'reminder', subject: 'Following up' }] : []
    return {
      id: 'prospect-demo-' + i, name: n, domain: slug + '.example', source: ['found', 'found', 'inbound', 'referral', 'found', 'met'][i % 6], stage: st, createdAt: noon(d(60 - i)), updatedAt: now,
      value: [80, 65, 70, 40, 55, 30, 45, 60, 50, 35, 75, 20][i % 12], why: i % 3 ? 'Busy shop with a slow website' : 'Good reviews, almost no online booking',
      people: [{ id: `pp-demo${i}`, name: person, role: 'Owner', email: `hello@${slug}.example`, ...(i % 2 ? {} : { decides: true }) }],
      touches,
      ...(['Responded waiting', 'Meeting planned', 'Acquired'].includes(st) ? { next: { text: st === 'Responded waiting' ? 'Answer their question about the timeline' : st === 'Meeting planned' ? 'Prepare the walkthrough' : 'Send the first draft', on: st === 'Meeting planned' ? 'client' : 'me', at: now - (i + 1) * 2 * DAY } } : {}),
      ...(i === 5 ? { replied: { day: d(1), subject: 'Re: A quick idea for your website', body: 'Thanks, this looks interesting. Can we talk next week?' } } : {}),
      ...(st === 'Dropped' ? { lostReason: 'Closed for the winter' } : st === 'Rejected' ? { lostReason: 'Happy with their current site' } : {}),
      sheet: {
        row: i + 2, country: i % 5 === 4 ? 'Slovakia' : 'Czechia', niche: NICHES[i], location: ['Brno', 'Olomouc', 'Ostrava', 'Plzen'][i % 4], rating: String((4 + (i % 9) / 10).toFixed(1)), reviews: String(20 + i * 7),
        webProblem: i % 2 ? 'No booking, slow on phones' : 'Old design, no prices', auditMade: ['Prospect', 'Audit to create', 'Rejected'].includes(st) ? '' : d((i * 3) % 30),
        demoBuilt: sent || st === 'Ready to contact' ? d((i * 2) % 22) : '', followUpOn: st === 'On hold' ? addDays(t, 12) : '',
      },
    }
  })
}
function demoEvents() {
  const t = today(), live = demoRows().filter((p) => isLive(p))
  return live.slice(0, 3).flatMap((p, i) => [
    { uid: `demo-ev-${i}`, day: addDays(t, [0, 1, 3][i]), start: [10 * 60, 14 * 60 + 30, 9 * 60][i], end: [11 * 60, 15 * 60 + 30, 10 * 60][i], title: `Call with ${p.name}`, people: ['me@example.com', p.people[0].email], allDay: false },
  ]).concat([{ uid: 'demo-ev-x', day: addDays(t, 2), start: 13 * 60, end: 14 * 60, title: `Walkthrough, ${live[0] ? live[0].name : ''}`, people: ['me@example.com', 'team@example.com'], allDay: false }])
}
core.seed((b) => {
  b.prospects = Array.isArray(b.prospects) ? b.prospects : []
  if (!b.prospects.length) b.prospects.push(...demoRows())
  b.notes = Array.isArray(b.notes) ? b.notes : []
  const t = keyOf(Date.now())
  if (!b.notes.some(isTranscript)) {
    b.notes.push(
      { id: 'note-demo-tr1', space: 'personal', folderId: 'nf-space-personal', title: `Transcript: Harbour Dental, ${fmtDay(addDays(t, -2))}`, body: `Transcript: Harbour Dental, ${fmtDay(addDays(t, -2))}\n\nWe went through the booking flow and the price list.`, color: 'default', when: addDays(t, -2), updatedAt: Date.now() },
      { id: 'note-demo-tr2', space: 'personal', folderId: 'nf-space-personal', title: `Transcript: Northgate Bakery, ${fmtDay(addDays(t, -9))}`, body: `Transcript: Northgate Bakery, ${fmtDay(addDays(t, -9))}\n\nAgreed on the first draft by Friday.`, color: 'default', when: addDays(t, -9), updatedAt: Date.now(), done: Date.now() - 5 * DAY },
    )
  }
  b.projects = Array.isArray(b.projects) ? b.projects : []
  b.tasks = Array.isArray(b.tasks) ? b.tasks : []
  if (!b.projects.some(isOP)) {
    b.projects.push({ id: 'project-demo-offplate', name: 'Off-Plate', space: 'personal', createdAt: new Date().toISOString() })
    const tk = (i, title, extra) => ({ id: 'task-demo-op' + i, title, source: 'mc', estimateMin: [30, 45, 20, 60, 15][i % 5], done: false, space: 'personal', list: 'backlog', category: 'personal', projectId: 'project-demo-offplate', addedAt: Date.now() - i * 1000, ...extra })
    b.tasks.push(tk(1, 'Write the first LinkedIn post'), tk(2, 'Send ten cold emails', { list: 'today', plannedOn: t }), tk(3, 'Update the services page'), tk(4, 'Prepare the workshop outline', { list: 'today', plannedOn: addDays(t, 2) }), tk(5, 'Record the intro video', { done: true, doneAt: new Date().toISOString() }))
  }
})
const isOP = (p) => !!p && String(p.name || '').toLowerCase().replace(/[^a-z]/g, '') === 'offplate'

/* ================= shared pieces ================= */
const SKIP = new Set(['del', 'pick', 'dd', 'noop', 'ltday', 'ltmo'])
function quiet(p) {
  const l = laterOn(p)
  if (l) return `<span class="bzp-q">back on ${fmtDay(l)}</span>`
  const d = quietDays(p)
  if (colOf(p) === 'contacted' && !p.replied && d) return `<span class="bzp-q">no reply for ${d === 1 ? '1 day' : `${d} days`}</span>`
  return `<span class="bzp-q${d >= 7 && isLive(p) ? ' old' : ''}">${d === 0 ? 'active today' : d === 1 ? 'quiet 1 day' : `quiet ${d} days`}</span>`
}
const who = (p) => { const c = whoseTurn(p); return `<span class="bzp-who" role="group" aria-label="Waiting on"><button class="press" data-act="x_bizp_who" data-v="${esc(p.id)}|me" aria-pressed="${c === 'me'}">Me</button><button class="press" data-act="x_bizp_who" data-v="${esc(p.id)}|client" aria-pressed="${c === 'client'}">Client</button></span>` }
const clink = (p) => `<button class="bzp-cl press" data-act="x_bizp_client" data-v="${esc(p.id)}">${esc(p.name)}</button>`
const plink = (p) => `<button class="bzp-cl press" data-act="x_bizp_open" data-v="${esc(p.id)}">${esc(p.name)}</button>`
const sec = (i, title, n, body, extra = '', cls = '') => `<section class="card g bzp-sec${cls}" style="--i:${i}"><div class="bzp-h"><h2>${title}</h2>${n != null ? `<span class="bzp-n num">${n}</span>` : ''}${extra}</div>${body}</section>`
const stats = (list, cls = '') => `<div class="bzp-stats${cls}">${list.map(([v, k, tone], i) => `<div class="g bzp-stat${tone ? ' ' + tone : ''}" style="--i:${i}"><b class="num">${v}</b><span>${v === 1 ? k.replace(/^meetings$/, 'meeting').replace(/^replies$/, 'reply') : k}</span></div>`).join('')}</div>`
const loading = (msg) => `<div class="in bzp"><section class="card g" style="padding:22px;--i:1"><p class="sub">${msg || (ST.err ? 'Could not load the prospects: ' + esc(ST.err) : 'Loading')}</p>${!msg && ST.err ? '<button class="pill m press" style="margin-top:12px" data-act="x_bizp_retry">Try again</button>' : ''}</section></div>`
const chipStage = (s, text = s) => `<span class="bzp-st ph-${phase(s)}"><i></i><span class="tx">${esc(text)}</span></span>`
const icon = (n, s) => X.I(n, s)

/* A custom dropdown: a pill that opens an in-page listbox, placed fixed next to it so no scroll area clips it. */
function dd(key, cur, opts, aria, cls = '') {
  const open = ST.dd === key, lab = (opts.find((o) => o[0] === cur) || opts[0] || ['', ''])[1]
  const pos = open && ST.ddPos ? `style="${ST.ddPos}"` : ''
  if (open) ST.ddBody = `<div class="bzp-lb g" id="bzp-lb-${esc(key)}" role="listbox" aria-label="${esc(aria)}" ${pos}>${opts.map(([v, l]) => `<button type="button" role="option" aria-selected="${v === cur}" data-act="x_bizp_pick" data-v="${esc(key + '|' + v)}">${esc(l)}</button>`).join('')}</div>`
  return `<div class="bzp-dd ${cls}"><button type="button" class="bzp-ddb press" data-act="x_bizp_dd" data-v="${esc(key)}" aria-haspopup="listbox" aria-expanded="${open}" aria-label="${esc(aria)}"><span>${esc(lab)}</span>${icon('down', 14)}</button></div>`
}
/* A small day picker for the touch log (never the browser's own). */
function dayPick(key, cur, max) {
  const open = ST.dd === key, pos = open && ST.ddPos ? `style="${ST.ddPos}"` : ''
  if (open) {
    const mo = ST.ltMo || cur.slice(0, 7), [y, m] = mo.split('-').map(Number), first = new Date(y, m - 1, 1), lead = (first.getDay() + 6) % 7, n = new Date(y, m, 0).getDate()
    const cells = Array.from({ length: lead }, () => '<span></span>').concat(Array.from({ length: n }, (_, i) => { const k = `${mo}-${String(i + 1).padStart(2, '0')}`; return `<button type="button" data-act="x_bizp_ltday" data-v="${k}" aria-pressed="${k === cur}" ${k > max ? 'disabled' : ''}${k === max ? ' class="tdy"' : ''}>${i + 1}</button>` }))
    const nm = keyOf(new Date(y, m, 1)).slice(0, 7), pm = keyOf(new Date(y, m - 2, 1)).slice(0, 7)
    ST.ddBody = `<div class="bzp-lb bzp-cal g" id="bzp-lb-${key}" role="dialog" aria-label="Pick a day" ${pos}><div class="bzp-calh"><button type="button" class="ibs press" data-act="x_bizp_ltmo" data-v="${pm}" aria-label="Previous month">${icon('chevl', 15)}</button><b>${first.toLocaleDateString('en-GB', { month: 'long', year: 'numeric' })}</b><button type="button" class="ibs press" data-act="x_bizp_ltmo" data-v="${nm}" aria-label="Next month" ${nm > max.slice(0, 7) ? 'disabled' : ''}><span class="bzp-flip">${icon('chevl', 15)}</span></button></div><div class="bzp-calg">${['M', 'T', 'W', 'T', 'F', 'S', 'S'].map((w) => `<i>${w}</i>`).join('')}${cells.join('')}</div></div>`
  }
  return `<div class="bzp-dd"><button type="button" class="bzp-ddb press" data-act="x_bizp_dd" data-v="${key}" aria-haspopup="dialog" aria-expanded="${open}" aria-label="Day"><span>${cur === max ? 'Today' : fmtDay(cur)}</span>${icon('cal', 14)}</button></div>`
}
const fld = (f, id, val, ph, aria, extra = '', cls = '') => `<input class="bzp-in${cls ? ' ' + cls : ''}" id="bzf-${esc(f)}-${esc(id)}" data-bzf="${esc(f)}" data-id="${esc(id)}" value="${esc(val)}" placeholder="${esc(ph)}" aria-label="${esc(aria)}" autocomplete="off" spellcheck="false" ${extra}>`
const area = (f, id, val, ph, aria) => `<textarea class="bzp-in bzp-ta" id="bzf-${esc(f)}-${esc(id)}" data-bzf="${esc(f)}" data-id="${esc(id)}" placeholder="${esc(ph)}" aria-label="${esc(aria)}" spellcheck="false">${esc(val)}</textarea>`

/* ================= Today (BusinessPage) ================= */
function pToday() {
  const R = rows(); if (!R) return loading()
  calEnsure()
  const t = today(), liveR = R.filter(isLive), M = clientMeetings(R.filter((p) => colOf(p)))
  const todays = M.filter((m) => m.e.day === t).sort((a, b) => (a.e.start ?? 0) - (b.e.start ?? 0))
  const mine = liveR.filter(waitsOnMe).sort(byUrgency)
  const replies = R.filter((p) => p.replied && colOf(p) && owesReply(p))
  const open = notes().filter((n) => isTranscript(n) && !n.done)
  const q = liveR.filter((p) => !laterOn(p, t) && quietDays(p) >= 7).length
  const calMsg = !ST.cal ? '<li class="bzp-empty">Reading the calendar.</li>' : ST.cal.status !== 'ok' ? '<li class="bzp-empty">The calendar is not loaded on this device.</li>' : ''
  const meet = `<ul class="bzp-list">${calMsg}${todays.map(({ e, p }) => meetRow(e, p)).join('')}${ST.cal && ST.cal.status === 'ok' && !todays.length ? '<li class="bzp-empty">No client meetings today.</li>' : ''}</ul>`
  const wait = `<ul class="bzp-list">${mine.map((p) => `<li class="bzp-row mine"><div class="bzp-main">${clink(p)}<span class="bzp-sub">${esc(nextText(p) || 'No next step yet')}</span></div>${quiet(p)}${who(p)}</li>`).join('') || '<li class="bzp-empty">Nothing to do for a client right now.</li>'}</ul>`
  const rep = `<ul class="bzp-list">${replies.map((p) => `<li class="bzp-row"><div class="bzp-main">${plink(p)}<span class="bzp-sub">${esc(p.replied.subject || 'Reply')}, ${fmtDay(p.replied.day)}</span></div><span class="bzp-acts"><button class="pill m press bzp-sm" data-act="x_bizp_reply" data-v="${esc(p.id)}|accept">Responded waiting</button><button class="pill m press bzp-sm" data-act="x_bizp_reply" data-v="${esc(p.id)}|dismiss">Not a real reply</button></span></li>`).join('') || '<li class="bzp-empty">Every reply is answered.</li>'}</ul>`
  const trs = `<ul class="bzp-list">${open.map((n) => `<li class="bzp-row"><div class="bzp-main"><span class="bzp-nm">${esc(n.title.replace('Transcript: ', ''))}</span></div><button class="pill m press bzp-sm" data-act="x_bizp_recap" data-v="${esc(n.id)}">Mark recap sent</button></li>`).join('') || '<li class="bzp-empty">Every transcript has its recap.</li>'}</ul>`
  return `<div class="in bzp">${stats([[todays.length, 'meetings'], [mine.length, 'your move', mine.length ? 'info' : ''], [replies.length, 'to answer'], [q, q === 1 ? 'client gone quiet' : 'clients gone quiet', q ? 'hot' : '']])}
<div class="bzp-grid bzp-now"><div class="bzp-stack">${sec(4, 'Meetings today', todays.length, meet)}${sec(5, 'Your move', mine.length, wait)}</div>
<div class="bzp-stack">${sec(6, 'They wrote, you answer', replies.length, rep)}${sec(7, 'Transcripts without a recap', open.length, trs)}</div></div>${overlay()}</div>`
}
function meetRow(e, p) {
  const ready = (p.prep || []).includes(e.uid)
  return `<li class="bzp-row${ready ? '' : ' mine'}"><span class="bzp-time num">${hhmm(e.start)}</span><div class="bzp-main">${clink(p)}<span class="bzp-sub">${esc(e.title)}</span></div>${ready ? '<span class="bzp-tag good">Prep ready</span>' : `<button class="pill w press bzp-sm" data-act="x_bizp_prep" data-v="${esc(p.id)}|${esc(e.uid)}">Mark prep ready</button>`}</li>`
}

/* ================= Clients (ClientsPage, Board, ClientSpace) ================= */
const CAP = 12, LIVEC = { active: 1, conversation: 1 }
function pClients() {
  const R = rows(); if (!R) return loading()
  if (ST.client) { const p = R.find((x) => x.id === ST.client); if (p) return clientSpace(p, R); ST.client = null }
  const by = (c) => R.filter((p) => colOf(p) === c).sort(byUrgency)
  const cols = COLS.map(([id, name], i) => {
    const all = by(id), shown = ST.more[id] ? all : all.slice(0, CAP)
    const cards = shown.map((p) => {
      const s = p.sheet || {}, sub = [s.niche, s.location].filter(Boolean).join(', ')
      return `<button class="bzp-card press${waitsOnMe(p) && LIVEC[id] ? ' mine' : ''}" id="bzc-${esc(p.id)}" data-bzdrag="${esc(p.id)}" data-act="x_bizp_client" data-v="${esc(p.id)}"><b>${esc(p.name)}</b>${sub ? `<span class="bzp-sub">${esc(sub)}</span>` : ''}${nextText(p) ? `<span class="bzp-cn">${esc(nextText(p))}</span>` : ''}${id !== 'outreach' ? `<span class="bzp-cf">${LIVEC[id] ? `<span class="bzp-tag ${waitsOnMe(p) ? 'warn' : 'info'}">${waitsOnMe(p) ? 'On you' : onMe(p) ? 'Later' : 'On client'}</span>` : ''}${quiet(p)}</span>` : ''}</button>`
    }).join('')
    return `<section class="card g bzp-col c-${id}" style="--i:${i + 3}" data-bzdrop="${id}" data-k="bzcol-${id}"><div class="bzp-colh"><i></i>${name}<span class="num">${all.length}</span></div><div class="bzp-colb">${cards || '<p class="bzp-empty">Drop a client here.</p>'}${all.length > shown.length ? `<button class="pill m press bzp-more" data-act="x_bizp_more" data-v="${id}">Show ${all.length - shown.length} more</button>` : ''}</div></section>`
  }).join('')
  return `<div class="in bzp fill">${stats([[by('outreach').length, 'in outreach'], [by('contacted').length, 'contacted'], [by('conversation').length, 'in conversation'], [by('active').length, 'active'], [by('done').length, 'done']], ' five')}<div class="bzp-board">${cols}</div>${overlay()}</div>`
}
function clientSpace(p, R) {
  const col = colOf(p), s = p.sheet || {}
  const trs = notes().filter((n) => isTranscript(n) && n.title.includes(p.name))
  const hist = [
    ...p.touches.map((t) => ({ day: t.day, title: t.subject || label(STEPS, t.step), sub: 'Sent', tone: 'info' })),
    ...(p.replied ? [{ day: p.replied.day, title: p.replied.subject || 'Reply', sub: 'They replied', tone: 'good' }] : []),
    ...trs.map((n) => ({ day: n.when || '', title: n.title.replace('Transcript: ', 'Transcript, '), sub: n.done ? 'Recap sent' : 'Recap not sent', tone: n.done ? 'good' : 'alert' })),
  ].sort((a, b) => String(b.day).localeCompare(String(a.day)))
  const facts = [s.niche, s.location, ((p.people.find((x) => x.decides) || p.people[0]) || {}).name].filter(Boolean)
  const L = p.links || {}, ext = icon('bzext', 14)
  const files = [L.drive ? `<a class="pill m press" href="${esc(L.drive)}" target="_blank" rel="noreferrer" data-act="x_bizp_noop">Drive folder ${ext}</a>` : '<span class="bzp-sub">No Drive folder linked yet.</span>',
    L.proposal ? `<a class="pill m press" href="${esc(L.proposal)}" target="_blank" rel="noreferrer" data-act="x_bizp_noop">Proposal ${ext}</a>` : '',
    L.outreach ? `<a class="pill m press" href="${esc(L.outreach)}" target="_blank" rel="noreferrer" data-act="x_bizp_noop">Outreach doc ${ext}</a>` : '',
    p.domain ? `<a class="pill m press" href="https://${esc(p.domain)}" target="_blank" rel="noreferrer" data-act="x_bizp_noop">${esc(p.domain)} ${ext}</a>` : ''].join('')
  return `<div class="in bzp">
<div class="bzp-chead"><button class="pill m press" data-act="x_bizp_back">${icon('chevl', 15)}Clients</button>
<div class="bzp-ct"><h2>${esc(p.name)}</h2>${facts.length ? `<div class="bzp-facts">${facts.map((f) => `<span>${esc(f)}</span>`).join('')}</div>` : ''}</div>
<div class="bzp-stages g" role="group" aria-label="Stage">${COLS.map(([id, n]) => `<button class="press" data-act="x_bizp_col" data-v="${esc(p.id)}|${id}" aria-pressed="${col === id}">${n}</button>`).join('')}</div></div>
<div class="bzp-grid"><div class="bzp-stack">
<section class="card g bzp-sec bzp-next" style="--i:2"><label class="bzp-lbl" for="bzf-next-${esc(p.id)}">Next step</label>${fld('next', p.id, (p.next && p.next.text) || '', (p.sheet && p.sheet.nextStep) || 'What happens next', 'Next step', 'maxlength="200"')}<div class="bzp-nb">${who(p)}${quiet(p)}</div></section>
${sec(3, 'History', null, `<ul class="bzp-tl">${hist.map((h) => `<li><span class="bzp-tld num">${h.day ? fmtDay(h.day) : ''}</span><div><span class="bzp-nm">${esc(h.title)}</span><span class="bzp-tag ${h.tone}">${h.sub}</span></div></li>`).join('') || '<li class="bzp-empty">Nothing yet.</li>'}</ul>`)}</div>
<div class="bzp-stack">${sec(4, 'Files', null, `<div class="bzp-links">${files}</div>`)}
${sec(5, 'Actions', null, `<div class="bzp-links"><button class="pill w press" data-act="x_bizp_paste" data-v="${esc(p.id)}">Paste a transcript</button><button class="pill m press" data-act="x_bizp_inv" data-v="${esc(p.id)}">Invoices</button><button class="pill m press" data-act="x_bizp_open" data-v="${esc(p.id)}">Prospect card</button></div>`)}</div></div>${overlay()}</div>`
}

/* ================= Meetings (MeetingsPage) ================= */
function pMeet() {
  const R = rows(); if (!R) return loading()
  calEnsure()
  const t = today(), days = Array.from({ length: 7 }, (_, i) => addDays(t, i))
  const week = clientMeetings(R.filter((p) => colOf(p))).filter((m) => days.includes(m.e.day))
  const missing = week.filter((m) => !(m.p.prep || []).includes(m.e.uid)).length
  const trs = notes().filter(isTranscript).sort((a, b) => String(b.when || '').localeCompare(String(a.when || ''))).slice(0, 30)
  const lab = (d) => new Date(noon(d)).toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric' })
  const calMsg = !ST.cal ? '<p class="sub bzp-cm">Reading the calendar.</p>' : ST.cal.status !== 'ok' ? '<p class="sub bzp-cm">The calendar is not loaded on this device.</p>' : ''
  const cols = days.map((d) => `<div class="bzp-day${d === t ? ' tdy' : ''}"><div class="bzp-dh">${lab(d)}${d === t ? '<span>today</span>' : ''}</div>${week.filter((m) => m.e.day === d).sort((a, b) => (a.e.start ?? 0) - (b.e.start ?? 0)).map(({ e, p }) => {
    const ready = (p.prep || []).includes(e.uid)
    return `<div class="bzp-mtg"><button class="bzp-mb press" data-act="x_bizp_client" data-v="${esc(p.id)}"><b class="num">${hhmm(e.start)}</b><span class="bzp-nm">${esc(p.name)}</span><span class="bzp-sub">${esc(e.title)}</span></button>${ready ? '<span class="bzp-tag good">Prep ready</span>' : `<button class="pill m press bzp-sm" data-act="x_bizp_prep" data-v="${esc(p.id)}|${esc(e.uid)}">Mark prep ready</button>`}${isLive(p) ? who(p) : ''}</div>`
  }).join('')}</div>`).join('')
  const list = `<ul class="bzp-list">${trs.map((n) => `<li class="bzp-row"><div class="bzp-main"><span class="bzp-nm">${esc(n.title.replace('Transcript: ', ''))}</span></div><span class="bzp-tag ${n.done ? 'good' : 'warn'}">${n.done ? 'Recap sent' : 'Recap not sent'}</span>${n.done ? '' : `<button class="pill m press bzp-sm" data-act="x_bizp_recap" data-v="${esc(n.id)}">Mark recap sent</button>`}</li>`).join('') || '<li class="bzp-empty">No transcripts yet.</li>'}</ul>`
  return `<div class="in bzp">${stats([[week.length, 'next 7 days'], [missing, 'prep missing', missing ? 'hot' : ''], [trs.filter((n) => !n.done).length, 'recap not sent']])}
<section class="card g bzp-weekc" style="--i:4">${calMsg}<div class="bzp-week">${cols}</div></section>
${sec(5, 'Transcripts', trs.length, list, `<button class="pill m press bzp-sm bzp-hr" data-act="x_bizp_paste" data-v="">${icon('plus', 14)}Paste a transcript</button>`)}${overlay()}</div>`
}

/* ================= Outreach (prospects.tsx BusinessView) ================= */
const SORTS = [['sheet', 'Sheet order'], ['today', 'Who to write today'], ['age', 'Waiting longest'], ['value', 'Value'], ['odds', 'Reply odds'], ['name', 'Name']]
const NOT_IN_SHEET = '-'
const fold = (t) => String(t || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase()
const countryOf = (p) => (p.sheet && p.sheet.country) || NOT_IN_SHEET
function todayRank(p, t) {
  if (isOpen(p) && p.replied) return 0
  if (isOpen(p) && isReady(p, t)) return 1
  if (isOpen(p) && inSequence(p)) return 2
  if (isOpen(p)) return 3
  return 4 + ['talking', 'won', 'lost'].indexOf(phase(p.stage).replace('hold', 'talking'))
}
function sorter(s, t) {
  if (s === 'value') return (a, b) => (b.value ?? -1) - (a.value ?? -1)
  if (s === 'odds') return (a, b) => (replyOdds(b) ?? -1) - (replyOdds(a) ?? -1)
  if (s === 'name') return (a, b) => a.name.localeCompare(b.name)
  if (s === 'today') return (a, b) => todayRank(a, t) - todayRank(b, t) || age(b, t).days - age(a, t).days
  if (s === 'sheet') return (a, b) => ((a.sheet && a.sheet.row) ?? Infinity) - ((b.sheet && b.sheet.row) ?? Infinity) || a.name.localeCompare(b.name)
  return (a, b) => age(b, t).days - age(a, t).days
}
function matches(p, f, skip) {
  if (skip !== 'stage' && f.stage && p.stage !== f.stage) return false
  if (skip !== 'source' && f.source && p.source !== f.source) return false
  if (skip !== 'country' && f.country && countryOf(p) !== f.country) return false
  if (!f.q.trim()) return true
  const s = p.sheet || {}
  const hay = fold([p.name, p.domain, s.niche, s.location, s.notes, p.notes, ...p.people.map((x) => x.name)].filter(Boolean).join(' '))
  return fold(f.q.trim()).split(/\s+/).every((w) => hay.includes(w))
}
const meter = (n, kind, none) => (n == null ? `<span class="bzp-mt none">${esc(none)}</span>` : `<span class="bzp-mt ${kind}"><b class="num">${n}</b><i><s style="--s:${Math.max(0.02, n / 100)}"></s></i></span>`)
const SHCOLS = [['Niche', 'niche'], ['Location', 'location'], ['Google rating', 'rating', 'n'], ['Google reviews', 'reviews', 'n'], ['Domain'], ['Website problem', 'webProblem', 'w'], ['Social / ads problem', 'socialProblem', 'w'], ['Date', 'date'], ['Notes', 'notes', 'w'], ['Finance', 'finance', 'w'], ['Finance priority', 'financePriority'], ['Next step'], ['Value'], ['Reply']]
function cell(c, p, t) {
  if (c[0] === 'Domain') return p.domain ? `<a href="https://${esc(p.domain)}" target="_blank" rel="noreferrer" data-act="x_bizp_noop">${esc(p.domain)}</a>` : ''
  if (c[0] === 'Next step') { const a = ageLabel(p, t), n = nextLabel(p); return `${n ? `<span>${esc(n)} </span>` : ''}<span class="bzp-age${a.stale ? ' stale' : ''}">${a.t}</span>` }
  if (c[0] === 'Value') return meter(p.value, 'val', '-')
  if (c[0] === 'Reply') return meter(replyOdds(p), 'odds', p.stage === TALKING || p.stage === MEETING ? 'replied' : '-')
  return esc((p.sheet && p.sheet[c[1]]) ?? '')
}
function pOut() {
  const R = rows(); if (!R) return loading()
  const t = today(), f = ST.f
  if (f.stage && !allStages(R).includes(f.stage)) f.stage = ''
  if (!SORTS.some((s) => s[0] === f.sort)) f.sort = 'sheet'
  const shown = R.filter((p) => matches(p, f)).sort(sorter(f.sort, t))
  const count = (skip, ex) => R.filter((p) => matches(p, f, skip) && ex(p)).length
  const countries = [...new Set(R.map(countryOf))].sort((a, b) => (a === NOT_IN_SHEET ? 1 : b === NOT_IN_SHEET ? -1 : a.localeCompare(b)))
  const showCountry = !f.country && countries.length > 1
  const on = [f.q, f.country, f.stage, f.source].filter(Boolean).length
  const bar = `<div class="bzp-fbar" style="--i:2"><label class="bzp-search">${icon('search', 16)}<input id="bzp-q" data-bzd="f.q" value="${esc(f.q)}" placeholder="Search prospects" aria-label="Search prospects" autocomplete="off" spellcheck="false"></label>
${countries.length > 1 ? dd('f-country', f.country, [['', `All countries (${count('country', () => true)})`], ...countries.map((c) => [c, `${c === NOT_IN_SHEET ? 'Not in the Sheet' : c} (${count('country', (p) => countryOf(p) === c)})`])], 'Country') : ''}
${dd('f-stage', f.stage, [['', `All statuses (${count('stage', () => true)})`], ...allStages(R).map((s) => [s, `${s} (${count('stage', (p) => p.stage === s)})`])], 'Status')}
${dd('f-source', f.source, [['', `All sources (${count('source', () => true)})`], ...SOURCES.map(([id, l]) => [id, `${l} (${count('source', (p) => p.source === id)})`])], 'Source')}
${dd('f-sort', f.sort, SORTS.map(([v, l]) => [v, 'Sort: ' + l]), 'Sort')}
${on ? '<button class="pill m press bzp-sm" data-act="x_bizp_clearf">Clear filters</button>' : ''}<span class="bzp-cnt">${shown.length === R.length ? plural(R.length, 'business', 'businesses') : `${shown.length} of ${R.length}`}</span></div>`
  let body
  if (!R.length) body = `<section class="card g bzp-emptyc" style="--i:3"><p>Every business you reach out to goes here: who they are, who decides, and every email you sent.</p><button class="pill w press" data-act="x_bizp_add">Add the first prospect</button></section>`
  else if (!shown.length) body = `<section class="card g bzp-emptyc" style="--i:3"><p>Nothing matches these filters.</p><button class="pill m press" data-act="x_bizp_clearf">Clear filters</button></section>`
  else if (ST.view === 'table') {
    const vis = shown.slice(0, ST.shown)
    body = `<section class="card g bzp-tcard" style="--i:3"><div class="bzp-tw" id="bzp-tw"><table class="bzp-t"><thead><tr><th class="c-num">#</th><th class="c-biz">Business</th><th class="c-st">Status</th>${showCountry ? '<th>Country</th>' : ''}${SHCOLS.map((c) => `<th class="${c[2] ? 'c-' + c[2] : ''}">${c[0]}</th>`).join('')}</tr></thead><tbody>${vis.map((p, i) => `<tr data-act="x_bizp_open" data-v="${esc(p.id)}" class="ph-${phase(p.stage)}" data-k="bzr-${esc(p.id)}"><td class="c-num num">${i + 1}</td><th class="c-biz" scope="row">${esc(p.name)}</th><td class="c-st">${chipStage(p.stage, isDead(p.stage) && p.lostReason ? `${p.stage}: ${p.lostReason}` : p.stage)}</td>${showCountry ? `<td>${esc((p.sheet && p.sheet.country) || 'Not in the Sheet')}</td>` : ''}${SHCOLS.map((c) => `<td class="${c[2] ? 'c-' + c[2] : ''}" ${c[1] && p.sheet && p.sheet[c[1]] ? `title="${esc(p.sheet[c[1]])}"` : ''}>${cell(c, p, t)}</td>`).join('')}</tr>`).join('')}</tbody></table>${shown.length > vis.length ? `<div class="bzp-tmore"><button class="pill m press" data-act="x_bizp_showmore">Show ${Math.min(150, shown.length - vis.length)} more of ${shown.length - vis.length}</button></div>` : ''}</div></section>`
  } else {
    const stages = f.stage ? [f.stage] : boardStages(shown)
    body = `<div class="bzp-lanes" style="--i:3">${stages.map((s) => {
      const rr = shown.filter((p) => p.stage === s)
      return `<section class="card g bzp-lane ph-${phase(s)}" data-bzdrop="${esc(s)}" data-bzkind="stage" data-k="bzl-${esc(s)}"><div class="bzp-colh"><i></i>${esc(s)}<span class="num">${rr.length}</span></div><div class="bzp-colb">${rr.map((p) => {
        const a = ageLabel(p, t), o = replyOdds(p)
        return `<button class="bzp-card press" id="bzo-${esc(p.id)}" data-bzdrag="${esc(p.id)}" data-act="x_bizp_open" data-v="${esc(p.id)}"><b>${esc(p.name)}</b>${isDead(p.stage) ? `<span class="bzp-lost">${esc(p.lostReason || 'No reason written')}</span>` : `<span class="bzp-age${a.stale ? ' stale' : ''}">${esc([nextLabel(p), a.t].filter(Boolean).join(', '))}</span>`}<span class="bzp-pm num"><span>Value ${p.value ?? '-'}</span>${o != null ? `<span>Reply ${o}</span>` : ''}</span></button>`
      }).join('') || '<p class="bzp-empty">Drop here.</p>'}</div></section>`
    }).join('')}</div>`
  }
  return `<div class="in bzp fill bzp-out">${bar}${body}${overlay()}</div>`
}

/* ================= the prospect card (ProspectCard) ================= */
const PHASES = [['reach', 'Prep'], ['contacted', 'Outreach'], ['talking', 'Replied'], ['won', 'Acquired']]
const FACTS = [['country', 'Country'], ['niche', 'Niche'], ['location', 'Location'], ['rating', 'Google rating'], ['reviews', 'Google reviews'], ['date', 'Date'], ['webProblem', 'Website problem'], ['socialProblem', 'Social / ads problem'], ['notes', 'Notes'], ['finance', 'Finance'], ['financePriority', 'Finance priority']]
const LINKS = [['drive', 'Drive folder'], ['outreach', 'Outreach doc'], ['proposal', 'Proposal']]
function freshLt(p) {
  const n = nextStep(p)
  return { pid: p.id, step: n === 'callOrVisit' || !n ? 'call' : n, day: today(), to: ((p.people.find((x) => x.decides) || p.people[0]) || {}).id || '', subject: '', body: '' }
}
function card(p) {
  const t = today(), o = replyOdds(p), ph = phase(p.stage)
  const decider = p.people.some((x) => x.decides && (x.email || x.phone)), unans = isOpen(p) ? p.touches.length : 0
  if (!ST.lt || ST.lt.pid !== p.id) ST.lt = freshLt(p)
  const lt = ST.lt, email = ['work', 'reminder', 'personal'].includes(lt.step)
  const at = PHASES.findIndex((x) => x[0] === ({ raw: 'reach', research: 'reach', build: 'reach', hold: 'talking' }[ph] || ph))
  const s = p.sheet || {}, facts = FACTS.filter(([k]) => s[k] !== undefined && s[k] !== '')
  const touches = [...p.touches].sort((a, b) => a.day.localeCompare(b.day))
  const L = p.links || {}, id = p.id
  return `<div class="bzp-scrim" data-act="x_bizp_close" data-v="scrim"><aside class="bzp-sheet g ph-${ph}" data-act="x_bizp_noop" role="dialog" aria-modal="true" aria-label="${esc(p.name)}" data-k="bzsheet-${esc(id)}"><div class="bzp-shs">
<div class="bzp-top"><div class="bzp-names">${fld('name', id, p.name, 'Business name', 'Business name', '', 'big')}${fld('domain', id, p.domain || '', 'domain.cz', 'Domain', '', 'dom')}</div><button class="ib press" data-act="x_bizp_close" data-v="x" aria-label="Close">${icon('x', 17)}</button></div>
${ph !== 'lost' ? `<div class="bzp-step" aria-label="Status: ${esc(p.stage)}">${PHASES.map(([k, l], i) => `<span class="${i <= at ? 'on' : ''}"><i></i>${l}</span>`).join('')}</div>` : ''}
<div class="bzp-scores"><div><span class="bzp-lbl">Value</span>${fld('value', id, p.value != null ? String(p.value) : '', '-', 'Value, 0 to 100', 'inputmode="numeric"', 'num bzp-big')}${p.value != null ? `<span class="bzp-mt val"><i><s style="--s:${Math.max(0.02, p.value / 100)}"></s></i></span>` : ''}</div>
<div><span class="bzp-lbl">Reply odds</span><b class="bzp-big num">${o ?? (p.stage === TALKING || p.stage === MEETING ? 'replied' : '-')}</b>${o != null ? `<small>${label(SOURCES, p.source)}${decider ? ', decider +10' : ''}${unans ? `, ${unans} unanswered -${unans * 10}` : ''}</small>` : ''}</div></div>
<div class="bzp-r2"><div class="bzp-f"><span class="bzp-lbl">Status</span>${dd('c-stage', p.stage, allStages([p]).map((x) => [x, x]), 'Status', 'wide')}</div><div class="bzp-f"><span class="bzp-lbl">Source</span>${dd('c-source', p.source, SOURCES, 'Source', 'wide')}</div></div>
${isDead(p.stage) ? `<div class="bzp-f"><span class="bzp-lbl">Why it was lost</span>${fld('lost', id, p.lostReason || '', 'No budget until spring', 'Why it was lost')}</div>` : ''}
${p.replied && isOpen(p) ? `<div class="bzp-reply" role="status"><b>They replied, ${fmtDay(p.replied.day)}</b>${p.replied.subject ? `<span class="bzp-sub">${esc(p.replied.subject)}</span>` : ''}${p.replied.body ? `<details><summary>Show the reply</summary><p>${esc(p.replied.body)}</p></details>` : ''}<div class="bzp-ra"><button class="pill w press" data-act="x_bizp_reply" data-v="${esc(id)}|accept">Move to Responded waiting</button><button class="pill m press" data-act="x_bizp_reply" data-v="${esc(id)}|dismiss">Not a real reply</button></div></div>` : ''}
${facts.length ? `<div class="bzp-cs"><h3>From the Sheet</h3><dl class="bzp-dl">${facts.map(([k, l]) => `<div><dt>${l}</dt><dd>${esc(s[k])}</dd></div>`).join('')}</dl></div>` : ''}
<div class="bzp-links3">${LINKS.map(([k, l]) => `<div class="bzp-f"><span class="bzp-lbl">${L[k] ? `<a href="${esc(L[k])}" target="_blank" rel="noreferrer" data-act="x_bizp_noop">${l} ${icon('bzext', 12)}</a>` : l}</span>${fld('link-' + k, id, L[k] || '', 'Paste link', l)}</div>`).join('')}</div>
<div class="bzp-f"><span class="bzp-lbl">Why them</span>${fld('why', id, p.why || '', 'What caught your eye', 'Why them')}</div>
<div class="bzp-cs"><h3>People</h3>${p.people.map((x) => `<div class="bzp-person" data-k="bzpp-${esc(x.id)}"><div class="bzp-r2">${fld('pname', id + '~' + x.id, x.name || '', 'Name', 'Name')}${fld('prole', id + '~' + x.id, x.role || '', 'Owner, manager', 'Role')}${fld('pemail', id + '~' + x.id, x.email || '', 'Email', 'Email', 'type="email"')}${fld('pphone', id + '~' + x.id, x.phone || '', 'Phone', 'Phone', 'type="tel"')}</div><div class="bzp-pf"><button class="bzp-chk press" data-act="x_bizp_decides" data-v="${esc(id + '~' + x.id)}" aria-pressed="${!!x.decides}"><span class="bzp-bx">${x.decides ? icon('bzok', 12) : ''}</span>Decides</button><button class="bzp-link press" data-act="x_bizp_rmperson" data-v="${esc(id + '~' + x.id)}">Remove</button></div></div>`).join('')}
<form class="bzp-addp" data-form="x_bizp_addperson"><input class="bzp-in" id="bzp-np" data-bzd="np" value="${esc(ST.np)}" placeholder="Add a person, their name" aria-label="Add a person" autocomplete="off"><button class="pill m press" ${ST.np.trim() ? '' : 'disabled'}>Add person</button></form></div>
<div class="bzp-cs"><h3>Touches</h3>${touches.length ? `<ul class="bzp-touches">${touches.map((x) => { const to = (p.people.find((y) => y.id === x.to) || {}).name; return `<li><div class="bzp-th"><b>${label(STEPS, x.step)}</b><span class="num">${fmtDay(x.day)}${to ? `, to ${esc(to)}` : ''}</span><button class="ibs press" data-act="x_bizp_rmtouch" data-v="${esc(id + '~' + x.id)}" aria-label="Remove ${label(STEPS, x.step)}">${icon('x', 13)}</button></div>${x.subject ? `<span class="bzp-sub">${esc(x.subject)}</span>` : ''}${x.body ? `<details><summary>Show what you sent</summary><p>${esc(x.body)}</p></details>` : ''}</li>` }).join('')}</ul>` : ''}
<form class="bzp-log" data-form="x_bizp_log" aria-label="Log a touch"><div class="bzp-r2">${dd('lt-step', lt.step, STEPS, 'Step', 'wide')}${dayPick('lt-day', lt.day, t)}</div>
${p.people.length ? dd('lt-to', lt.to, [['', 'To no one in particular'], ...p.people.map((x) => [x.id, x.name || 'Unnamed'])], 'To', 'wide') : ''}
${email ? `<input class="bzp-in" id="bzp-lts" data-bzd="lt.subject" value="${esc(lt.subject)}" placeholder="Subject" aria-label="Subject" autocomplete="off">` : ''}
<textarea class="bzp-in bzp-ta" id="bzp-ltb" data-bzd="lt.body" placeholder="${email ? 'Paste what you sent' : 'How it went'}" aria-label="${email ? 'What you sent' : 'How it went'}">${esc(lt.body)}</textarea>
<button class="pill w press bzp-logb">Log ${label(STEPS, lt.step).toLowerCase()}</button></form></div>
<div class="bzp-f"><span class="bzp-lbl">Notes</span>${area('notes', id, p.notes || '', '', 'Notes')}</div>
<button class="pill m press bzp-del${ST.arm === 'del' ? ' arm' : ''}" data-act="x_bizp_del" data-v="${esc(id)}">${ST.arm === 'del' ? 'Press again to remove' : 'Remove prospect'}</button>
</div></aside></div>`
}

/* ---- Add a prospect, and Paste a transcript ---- */
function addModal() {
  const a = ST.add
  return `<div class="bzp-scrim mid" data-act="x_bizp_close" data-v="add"><form class="bzp-modal g" data-act="x_bizp_noop" data-form="x_bizp_addp" role="dialog" aria-modal="true" aria-label="Add a prospect"><h2>Add a prospect</h2>
<label class="bzp-f"><span class="bzp-lbl">Business</span><input class="bzp-in" id="bzp-an" data-bzd="add.name" value="${esc(a.name)}" placeholder="Business name" autocomplete="off"></label>
<label class="bzp-f"><span class="bzp-lbl">Domain</span><input class="bzp-in" id="bzp-ad" data-bzd="add.domain" value="${esc(a.domain)}" placeholder="domain.cz" autocomplete="off"></label>
<div class="bzp-r2"><div class="bzp-f"><span class="bzp-lbl">Source</span>${dd('add-source', a.source, SOURCES, 'Source', 'wide')}</div><label class="bzp-f"><span class="bzp-lbl">Contact</span><input class="bzp-in" id="bzp-ac" data-bzd="add.contact" value="${esc(a.contact)}" placeholder="Their name" autocomplete="off"></label></div>
<div class="bzp-ma"><button type="button" class="pill m press" data-act="x_bizp_close" data-v="add">Cancel</button><button class="pill w press" ${a.name.trim() && !a.busy ? '' : 'disabled'}>${a.busy ? 'Adding' : 'Add'}</button></div></form></div>`
}
function trModal() {
  const R = rows() || [], tr = ST.tr
  const choices = R.filter((p) => { const c = colOf(p); return c && c !== 'outreach' }).sort((a, b) => a.name.localeCompare(b.name))
  const ok = choices.some((c) => c.id === tr.pick) && tr.text.trim() && !tr.busy
  return `<div class="bzp-scrim mid" data-act="x_bizp_close" data-v="tr"><div class="bzp-modal wide g" data-act="x_bizp_noop" role="dialog" aria-modal="true" aria-label="Paste a transcript"><h2>Paste a transcript</h2>
<div class="bzp-pick" role="group" aria-label="Which client">${choices.map((c) => `<button class="press" data-act="x_bizp_trpick" data-v="${esc(c.id)}" aria-pressed="${tr.pick === c.id}">${esc(c.name)}</button>`).join('') || '<span class="sub">No client is past the first email yet.</span>'}</div>
<textarea class="bzp-in bzp-ta tall" id="bzp-trt" data-bzd="tr.text" maxlength="120000" placeholder="Paste the transcript from the meeting" aria-label="Transcript">${esc(tr.text)}</textarea>
<div class="bzp-ma"><button class="pill m press" data-act="x_bizp_close" data-v="tr">Cancel</button><button class="pill w press" data-act="x_bizp_trsave" ${ok ? '' : 'disabled'}>${tr.busy ? 'Saving' : 'Save transcript'}</button></div></div></div>`
}
function overlay() {
  let h = ''
  const p = ST.open && byId(ST.open)
  if (ST.open && !p && rows()) ST.open = null
  if (p) h += card(p)
  if (ST.add) h += addModal()
  if (ST.tr) h += trModal()
  if (ST.dd && ST.ddBody) h += ST.ddBody
  ST.ddBody = ''
  return h
}

/* ================= Business Plan: the Off-Plate project's tasks ================= */
function pPlan() {
  const b = core.blob(), t = today()
  const projs = (b.projects || []).filter(isOP), ids = new Set(projs.map((p) => p.id)), proj = projs[0]
  if (!proj) return `<div class="in bzp"><section class="card g bzp-sec" style="--i:1"><div class="bzp-h"><h2>Off-Plate</h2></div><p class="sub">There is no project called Off-Plate yet. Its tasks show here once it exists.</p><div class="bzp-links"><button class="pill w press" data-act="x_bizp_mkproj">Make the Off-Plate project</button></div></section></div>`
  const tasks = (b.tasks || []).filter((x) => x && ids.has(x.projectId) && !x.deleted)
  const isTd = (x) => x.list === 'today' && (x.plannedOn || t) === t
  const tdy = tasks.filter((x) => !x.done && isTd(x))
  const later = tasks.filter((x) => !x.done && x.list === 'today' && (x.plannedOn || t) > t).sort((a, c) => String(a.plannedOn).localeCompare(String(c.plannedOn)))
  const todo = tasks.filter((x) => !x.done && !isTd(x) && !(x.list === 'today' && (x.plannedOn || t) > t)).sort((a, c) => (c.addedAt || 0) - (a.addedAt || 0))
  const done = tasks.filter((x) => x.done).sort((a, c) => String(c.doneAt || '').localeCompare(String(a.doneAt || '')))
  const doneShown = ST.pdoneAll ? done : done.slice(0, 5)
  const dur = (m) => (m ? X.dur(m) : '')
  const row = (x, kind) => {
    const meta = kind === 'later' ? `On ${fmtDay(x.plannedOn)}` : kind === 'todo' && x.list === 'today' && x.plannedOn && x.plannedOn < t ? `From ${fmtDay(x.plannedOn)}` : kind === 'done' && x.doneAt ? `Done ${fmtDay(String(x.doneAt).slice(0, 10))}` : ''
    const btn = kind === 'done' ? '' : kind === 'today' ? `<button class="pill m press bzp-sm" data-act="x_bizp_tback" data-v="${esc(x.id)}">Back to list</button>` : `<button class="pill m press bzp-sm" data-act="x_bizp_ttoday" data-v="${esc(x.id)}">Today</button>`
    return `<div class="bzp-task${x.done ? ' on' : ''}" data-k="bzt-${esc(x.id)}"><button class="bzp-tck press" data-act="x_bizp_tdone" data-v="${esc(x.id)}" aria-label="${x.done ? 'Mark not done' : 'Mark done'}" aria-pressed="${!!x.done}">${X.CK}</button><span class="t"><span class="tl">${esc(x.title)}</span>${meta ? `<span class="m">${meta}</span>` : ''}</span>${x.estimateMin ? `<span class="chip num">${dur(x.estimateMin)}</span>` : ''}${btn}</div>`
  }
  const group = (l, list, kind, extra = '') => `<div class="plbl bzp-pl">${l}<span class="num">${list.length}</span>${extra}</div>${list.map((x) => row(x, kind)).join('') || `<p class="bzp-empty">${kind === 'today' ? 'Nothing planned for today. Press Today on a task below.' : 'Nothing here.'}</p>`}`
  const form = `<form class="pin bzp-padd" data-form="x_bizp_addtask"><input id="bzp-pt" data-bzd="ptask" value="${esc(ST.ptask)}" placeholder="Add a task to ${esc(proj.name)}" aria-label="New task" autocomplete="off"><button class="go press" aria-label="Add" ${ST.ptask.trim() ? '' : 'disabled'}>${icon('plus', 16)}</button></form>`
  return `<div class="in bzp fill pl">${stats([[tdy.length, 'for today', tdy.length ? 'info' : ''], [todo.length, 'to do'], [later.length, 'planned later'], [done.length, 'done']])}
<div class="bzp-grid bzp-pgrid"><section class="card g bzp-sec bzp-plan" style="--i:4"><div class="bzp-h"><h2>${esc(proj.name)}</h2><span class="bzp-n num">${tdy.length + todo.length + later.length}</span></div>${form}
<div class="bzp-pscroll">${group('Today', tdy, 'today')}${group('To do', todo, 'todo')}</div></section>
<div class="bzp-stack">${sec(5, 'Planned later', later.length, `<div class="bzp-pscroll">${later.map((x) => row(x, 'later')).join('') || '<p class="bzp-empty">Nothing planned ahead.</p>'}</div>`)}
${sec(6, 'Done', done.length, `<div class="bzp-pscroll">${doneShown.map((x) => row(x, 'done')).join('') || '<p class="bzp-empty">Nothing done yet.</p>'}</div>${done.length > 5 ? `<button class="pill m press bzp-sm" data-act="x_bizp_pdone">${ST.pdoneAll ? 'Show fewer' : `Show all ${done.length}`}</button>` : ''}`)}</div></div></div>`
}

/* ================= actions ================= */
function placeDd(key) {
  const b = document.querySelector(`[data-act="x_bizp_dd"][data-v="${CSS.escape(key)}"]`)
  if (!b) { ST.ddPos = null; return }
  const r = b.getBoundingClientRect(), h = key === 'lt-day' ? 300 : 330, w = Math.max(r.width, key === 'lt-day' ? 270 : 200)
  const left = Math.min(r.left, innerWidth - w - 12)
  ST.ddPos = r.bottom + h + 12 > innerHeight && r.top > h ? `left:${left}px;bottom:${innerHeight - r.top + 6}px;min-width:${w}px` : `left:${left}px;top:${r.bottom + 6}px;min-width:${w}px;max-height:${Math.max(160, innerHeight - r.bottom - 18)}px`
}
let dragEnd = 0
async function commitField(f, rid, v) {
  const val = v.trim()
  if (f === 'next') {
    const p = byId(rid); if (!p || val === ((p.next && p.next.text) || '')) return
    return op('edit_prospect', { id: rid, next_step: val }, (q) => ({ next: { text: val, on: (q.next && q.next.on) || 'me', at: Date.now() } }))
  }
  if (['pname', 'prole', 'pemail', 'pphone'].includes(f)) {
    const [pid, xid] = rid.split('~'), p = byId(pid), x = p && p.people.find((y) => y.id === xid); if (!x) return
    const k = f.slice(1), cur = (x[k] || '')
    if (val === cur) return
    if (k === 'name' && !val) { X.toast('A contact needs a name'); X.render(); return }
    const contact = /^pp-/.test(xid) ? xid : x.name
    return op('edit_prospect_contact', { id: pid, contact, ...(k === 'name' ? { new_name: val } : { [k]: val || null }) }, (q) => ({ people: q.people.map((y) => (y.id === xid ? { ...y, [k]: val || undefined } : y)) }))
  }
  const p = byId(rid); if (!p) return
  if (f === 'name') { if (!val || val === p.name) { if (!val) X.render(); return } return op('edit_prospect', { id: rid, new_name: val }, () => ({ name: val })) }
  if (f === 'domain') {
    const d = cleanDomain(val); if (d === (p.domain || '')) return
    if (val && !d) { X.toast('That is not a usable domain'); return }
    return op('edit_prospect', { id: rid, domain: d || null }, () => ({ domain: d || undefined }))
  }
  if (f === 'value') {
    const n = Math.round(Number(val)), nv = val === '' || !Number.isFinite(n) ? null : Math.max(0, Math.min(100, n))
    if (nv === (p.value ?? null)) { X.render(); return }
    return op('edit_prospect', { id: rid, value: nv }, () => ({ value: nv ?? undefined }))
  }
  const simple = { why: ['why', 'why'], lost: ['lost_reason', 'lostReason'], notes: ['notes', 'notes'] }[f]
  if (simple) { if (val === (p[simple[1]] || '')) return; return op('edit_prospect', { id: rid, [simple[0]]: val || null }, () => ({ [simple[1]]: val || undefined })) }
  if (f.startsWith('link-')) {
    const k = f.slice(5), nv = /^https?:\/\//.test(val) ? val : ''
    if (val && !nv) { X.toast('Paste a full link, starting with https://'); return }
    if (nv === ((p.links || {})[k] || '')) return
    return op('edit_prospect', { id: rid, links: { [k]: nv || null } }, (q) => ({ links: { ...(q.links || {}), [k]: nv || undefined } }))
  }
}
function setDraft(path, v) {
  if (path === 'np') ST.np = v
  else if (path === 'ptask') ST.ptask = v
  else if (path === 'f.q') { ST.f.q = v; ST.shown = 150; saveF() }
  else { const [a, k] = path.split('.'); if (ST[a]) ST[a][k] = v }
}
const saveF = () => lsSet('mc2-biz-filters', JSON.stringify(ST.f))

function act(a, v) {
  if (!SKIP.has(a) && ST.arm) ST.arm = null
  if (a !== 'dd' && a !== 'pick' && a !== 'ltday' && a !== 'ltmo' && ST.dd) { ST.dd = null }
  if (a === 'noop') return
  if (a === 'retry') { ST.err = ''; ST.rows = null; X.render(); return }
  if (a === 'open') { if (Date.now() - dragEnd < 200) return; if (ST.open !== v) { ST.lt = null; ST.np = '' } ST.open = v; ST.arm = null; X.render(); return }
  if (a === 'close') {
    if (v === 'add') ST.add = null
    else if (v === 'tr') ST.tr = null
    else { const ae = document.activeElement; if (ae && ae.closest && ae.closest('.bzp-sheet')) ae.blur(); ST.open = null; ST.lt = null }
    X.render(); return
  }
  if (a === 'inv') { const p = byId(v); if (!p) return; const s = X.S; s.iv_tab = 'invoices'; s.iv_view = { kind: 'list' }; s.iv_f = 'all'; s.iv_q = p.name; X.go('binvoices'); return }
  if (a === 'client') { if (Date.now() - dragEnd < 200) return; ST.client = v; if (X.S.p !== 'bcli') X.go('bcli'); else X.render(); return }
  if (a === 'back') { ST.client = null; X.render(); return }
  if (a === 'more') { ST.more[v] = 1; X.render(); return }
  if (a === 'showmore') { ST.shown += 150; X.render(); return }
  if (a === 'view') { ST.view = v; lsSet('mc2-biz-layout', v); X.render(); return }
  if (a === 'clearf') { ST.f = { q: '', country: '', stage: '', source: '', sort: ST.f.sort }; saveF(); const q = document.getElementById('bzp-q'); if (q) q.value = ''; X.render(); return }
  if (a === 'dd') { if (ST.dd === v) ST.dd = null; else { ST.dd = v; if (v === 'lt-day') ST.ltMo = null; placeDd(v) } X.render(); return }
  if (a === 'ltmo') { ST.ltMo = v; X.render(); return }
  if (a === 'ltday') { if (ST.lt) ST.lt.day = v; ST.dd = null; X.render(); return }
  if (a === 'pick') {
    const i = v.indexOf('|'), key = v.slice(0, i), val = v.slice(i + 1)
    ST.dd = null
    if (key.startsWith('f-')) { ST.f[key.slice(2)] = val; ST.shown = 150; saveF(); X.render(); return }
    if (key === 'lt-step') { ST.lt.step = val; X.render(); return }
    if (key === 'lt-to') { ST.lt.to = val; X.render(); return }
    if (key === 'add-source') { ST.add.source = val; X.render(); return }
    const p = ST.open && byId(ST.open)
    if (p && key === 'c-stage' && val !== p.stage) { op('edit_prospect', { id: p.id, stage: val }, () => ({ stage: val })); return }
    if (p && key === 'c-source' && val !== p.source) { op('edit_prospect', { id: p.id, source: val }, () => ({ source: val })); return }
    X.render(); return
  }
  if (a === 'who') { const [id, on] = v.split('|'), p = byId(id); if (!p || whoseTurn(p) === on && p.next) return; op('edit_prospect', { id, waiting_on: on }, (q) => ({ next: { text: (q.next && q.next.text) || '', on, at: Date.now() } })); return }
  if (a === 'reply') { const [id, w] = v.split('|'); op('resolve_prospect_reply', { id, action: w }, (q) => ({ replied: undefined, stage: w === 'accept' ? TALKING : q.stage })); return }
  if (a === 'prep') { const i = v.indexOf('|'), id = v.slice(0, i), uid = v.slice(i + 1); op('mark_meeting_prep_ready', { id, event_uid: uid }, (q) => ({ prep: [...(q.prep || []), uid] })); return }
  if (a === 'col') { const [id, c] = v.split('|'); moveCol(id, c); return }
  if (a === 'recap') { bop('set_note_done', { id: v, done: true }); return }
  if (a === 'paste') { ST.tr = { pick: v || '', text: '', busy: false }; X.render(); setTimeout(() => document.getElementById('bzp-trt')?.focus(), 30); return }
  if (a === 'trpick') { ST.tr.pick = v; X.render(); return }
  if (a === 'trsave') { saveTranscript(); return }
  if (a === 'add') { ST.add = { name: '', domain: '', source: 'found', contact: '', busy: false }; X.render(); setTimeout(() => document.getElementById('bzp-an')?.focus(), 30); return }
  if (a === 'decides') { const [pid, xid] = v.split('~'), p = byId(pid), x = p && p.people.find((y) => y.id === xid); if (!x) return; const nv = !x.decides; op('edit_prospect_contact', { id: pid, contact: /^pp-/.test(xid) ? xid : x.name, decides: nv }, (q) => ({ people: q.people.map((y) => (y.id === xid ? { ...y, decides: nv || undefined } : y)) })); return }
  if (a === 'rmperson') { const [pid, xid] = v.split('~'), p = byId(pid), x = p && p.people.find((y) => y.id === xid); if (!x) return; op('remove_prospect_contact', { id: pid, contact: /^pp-/.test(xid) ? xid : x.name }, (q) => ({ people: q.people.filter((y) => y.id !== xid) })); return }
  if (a === 'rmtouch') { const [pid, tid] = v.split('~'); op('remove_touch', { id: pid, touch_id: tid }, (q) => ({ touches: q.touches.filter((t) => t.id !== tid) })); return }
  if (a === 'del') {
    if (ST.arm !== 'del') { ST.arm = 'del'; X.render(); return }
    ST.arm = null; const id = v; ST.open = null
    if (live() && ST.rows) ST.rows = ST.rows.filter((p) => p.id !== id)
    X.render(); op('delete_prospect', { id }).then((r) => { if (r && r.ok) X.toast('Prospect removed') }); return
  }
  if (a === 'tdone') { const x = (core.blob().tasks || []).find((y) => y.id === v); if (x) bop(x.done ? 'reopen_task' : 'complete_task', { id: v }); return }
  if (a === 'ttoday') { bop('update_task', { id: v, list: 'today', date: today() }); return }
  if (a === 'tback') { bop('update_task', { id: v, list: 'backlog' }); return }
  if (a === 'pdone') { ST.pdoneAll = !ST.pdoneAll; X.render(); return }
  if (a === 'mkproj') { bop('add_project', { name: 'Off-Plate', space: 'personal' }); return }
  X.render()
}
function moveCol(id, c) {
  const p = byId(id); if (!p || !DROP[c] || colOf(p) === c) return
  const d = DROP[c], args = { id, stage: d.stage }
  if (d.closed) args.closed = true; else if (p.closed) args.closed = false
  op('edit_prospect', args, () => ({ stage: d.stage, closed: d.closed ? Date.now() : undefined }))
}
function moveStage(id, s) {
  const p = byId(id); if (!p || p.stage === s) return
  op('edit_prospect', { id, stage: s }, () => ({ stage: s }))
  if (isDead(s)) { ST.open = id; ST.lt = null; X.render() }
}
async function saveTranscript() {
  const tr = ST.tr; if (!tr || tr.busy) return
  const p = byId(tr.pick); if (!p || !tr.text.trim()) return
  tr.busy = true; X.render()
  const day = new Date().toLocaleDateString('en-GB', { day: 'numeric', month: 'short' })
  const r = await bop('add_note', { body: `Transcript: ${p.name}, ${day}\n\n${tr.text.trim()}`, space: 'personal' })
  if (r && r.ok) { ST.tr = null; X.toast('Transcript saved') } else if (ST.tr) ST.tr.busy = false
  X.render()
}
async function submit(form) {
  const f = form.dataset.form
  if (f === 'x_bizp_addp') {
    const a = ST.add; if (!a || a.busy || !a.name.trim()) return
    const args = { name: a.name.trim(), source: a.source }
    const d = cleanDomain(a.domain); if (d) args.domain = d
    if (a.contact.trim()) args.contact = a.contact.trim()
    a.busy = true; X.render()
    const r = await op('add_prospect', args)
    if (r && r.ok) {
      ST.add = null
      const hit = (rows() || []).filter((p) => p.name.toLowerCase() === args.name.toLowerCase()).sort((x, y) => (y.createdAt || 0) - (x.createdAt || 0))[0]
      if (hit) { ST.open = hit.id; ST.lt = null }
    } else if (ST.add) ST.add.busy = false
    X.render(); return
  }
  if (f === 'x_bizp_addperson') {
    const p = ST.open && byId(ST.open), n = ST.np.trim(); if (!p || !n) return
    ST.np = ''; const i = document.getElementById('bzp-np'); if (i) i.value = ''
    op('edit_prospect', { id: p.id, contact: n }); return
  }
  if (f === 'x_bizp_log') {
    const p = ST.open && byId(ST.open), lt = ST.lt; if (!p || !lt) return
    const email = ['work', 'reminder', 'personal'].includes(lt.step), to = p.people.find((x) => x.id === lt.to)
    const args = { id: p.id, step: lt.step, date: lt.day }
    if (to) args.to = to.id
    if ((p.touches || []).some((t) => t.step === lt.step && t.day === lt.day)) args.allow_duplicate = true // he pressed Log again on purpose: two calls in a day are two calls
    if (email && lt.subject.trim()) args.subject = lt.subject.trim()
    if (lt.body.trim()) args.body = lt.body.trim()
    if (email && !lt.subject.trim() && !lt.body.trim()) { X.toast('Write the subject or paste what you sent first'); document.getElementById('bzp-lts')?.focus(); return }
    if (ST.logging) return
    ST.logging = true
    let r; try { r = await op('log_touch', args) } finally { ST.logging = false }
    if (r && r.ok) { ;['bzp-lts', 'bzp-ltb'].forEach((k) => { const e = document.getElementById(k); if (e) e.value = '' }); const q = byId(p.id); if (q) ST.lt = freshLt(q); X.render() }
    return
  }
  if (f === 'x_bizp_addtask') {
    const b = core.blob(), proj = (b.projects || []).find(isOP), title = ST.ptask.trim(); if (!proj || !title) return
    ST.ptask = ''; const i = document.getElementById('bzp-pt'); if (i) i.value = ''
    const r = await bop('add_task', { title, project: proj.name, space: proj.space === 'work' ? 'work' : 'personal' })
    if (r && !r.ok) { ST.ptask = title; X.render() }
  }
}

/* ---- pointer drag between columns (board and lanes) ---- */
function startDrag(e, el) {
  const sx = e.clientX, sy = e.clientY, r = el.getBoundingClientRect(); let ghost = null, hot = null
  const scroller = el.closest('.bzp-lanes,.bzp-board')
  const move = (ev) => {
    if (!ghost) {
      if (Math.hypot(ev.clientX - sx, ev.clientY - sy) < 6) return
      ghost = el.cloneNode(true); ghost.removeAttribute('id'); ghost.removeAttribute('data-bzdrag'); ghost.removeAttribute('data-act'); ghost.classList.add('bzp-ghost')
      Object.assign(ghost.style, { width: r.width + 'px', height: r.height + 'px' }); document.body.appendChild(ghost)
      el.classList.add('bzp-dragging'); document.documentElement.classList.add('nosel')
    }
    ghost.style.transform = `translate(${ev.clientX - (sx - r.left)}px,${ev.clientY - (sy - r.top)}px) rotate(1.5deg)`
    const tg = document.elementFromPoint(ev.clientX, ev.clientY)
    const d = tg && tg.closest && tg.closest('[data-bzdrop]')
    if (d !== hot) { hot && hot.classList.remove('hot'); d && d.classList.add('hot'); hot = d }
    if (scroller) { const sr = scroller.getBoundingClientRect(); if (ev.clientX > sr.right - 60) scroller.scrollLeft += 14; else if (ev.clientX < sr.left + 60) scroller.scrollLeft -= 14 }
  }
  const up = () => {
    removeEventListener('pointermove', move); removeEventListener('pointerup', up); removeEventListener('pointercancel', up)
    if (!ghost) return
    dragEnd = Date.now(); ghost.remove(); el.classList.remove('bzp-dragging'); document.documentElement.classList.remove('nosel'); hot && hot.classList.remove('hot')
    if (!hot) return
    const id = el.dataset.bzdrag, to = hot.dataset.bzdrop
    if (hot.dataset.bzkind === 'stage') moveStage(id, to); else moveCol(id, to)
  }
  addEventListener('pointermove', move); addEventListener('pointerup', up); addEventListener('pointercancel', up)
}

/* ================= wiring ================= */
const slotPaste = () => `<button class="g calbtn press" data-act="x_bizp_paste" data-v="" aria-label="Paste a transcript">${icon('notes', 19)}<span>Paste a transcript</span></button>`
export function init(ctx) {
  { let at = 0
    addEventListener('mc-sync', (e) => { const k = e.detail; if (!live() || !ST.rows || ST.loading || ctx.S.ws !== 'biz' || (k === 'tick' && Date.now() - at < 60000)) return; at = Date.now(); load() }) }
  X = ctx
  Object.assign(X.P, {
    bzext: '<path d="M14 4h6v6"/><path d="M20 4l-9 9"/><path d="M18 14v5a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1V7a1 1 0 0 1 1-1h5"/>',
    bzok: '<path d="M5 12.5l4.2 4.2L19 7"/>',
    bztable: '<rect x="3.5" y="4.5" width="17" height="15" rx="2.5"/><path d="M3.5 9.5h17M3.5 14.5h17M9.5 9.5v10"/>',
    bzboard: '<rect x="3.5" y="4.5" width="5" height="15" rx="1.5"/><rect x="9.5" y="4.5" width="5" height="10" rx="1.5"/><rect x="15.5" y="4.5" width="5" height="12.5" rx="1.5"/>',
  })
  document.head.insertAdjacentHTML('beforeend', '<link rel="stylesheet" href="bizp.css?v=242254x">')
  document.addEventListener('focusout', (e) => { const t = e.target; if (t && t.dataset && t.dataset.bzf) commitField(t.dataset.bzf, t.dataset.id, t.value) })
  document.addEventListener('input', (e) => { const t = e.target; if (t && t.dataset && t.dataset.bzd) { setDraft(t.dataset.bzd, t.value); X.render() } })
  document.addEventListener('keydown', (e) => {
    const t = e.target
    if (e.key === 'Enter' && t && t.dataset && t.dataset.bzf && t.tagName === 'INPUT') { e.preventDefault(); t.blur(); return }
    if (e.key !== 'Escape') return
    if (t && t.id === 'bzp-q' && ST.f.q) { ST.f.q = ''; t.value = ''; saveF(); X.render(); e.stopPropagation(); return }
    if (ST.dd) { ST.dd = null; X.render(); e.stopPropagation(); return }
    if (ST.arm) { ST.arm = null; X.render(); e.stopPropagation(); return }
    if (ST.tr) { ST.tr = null; X.render(); e.stopPropagation(); return }
    if (ST.add) { ST.add = null; X.render(); e.stopPropagation(); return }
    if (ST.open) { act('close', 'x'); e.stopPropagation() }
  }, true)
  document.addEventListener('submit', (e) => { const f = e.target; if (f && f.dataset && /^x_bizp_/.test(f.dataset.form || '')) { e.preventDefault(); submit(f) } })
  document.addEventListener('click', (e) => { if (ST.dd && !(e.target.closest && e.target.closest('.bzp-dd,.bzp-lb'))) { ST.dd = null; X.render() } })
  let scrQ = 0
  document.addEventListener('scroll', (e) => {
    if (!ST.dd || scrQ || (e.target.closest && e.target.closest('.bzp-lb'))) return
    scrQ = requestAnimationFrame(() => {
      scrQ = 0; if (!ST.dd) return
      const b = document.querySelector(`[data-act="x_bizp_dd"][data-v="${CSS.escape(ST.dd)}"]`), r = b && b.getBoundingClientRect()
      if (!r || r.bottom < 0 || r.top > innerHeight) ST.dd = null; else placeDd(ST.dd)
      X.render()
    })
  }, true)
  document.addEventListener('pointerdown', (e) => {
    if (e.button !== 0 || !e.target.closest) return
    const el = e.target.closest('[data-bzdrag]')
    if (el && !e.target.closest('input,textarea,a')) startDrag(e, el)
  })
  globalThis.__mcBizp = { owesReply, rows, overlay, loading, open: (id) => act("open", id), live, _st: ST }
  return {
    pages: {
      btoday: { title: 'Today', render: pToday, slot: slotPaste, side: { ws: 'biz', label: 'Today', icon: 'today', at: 1.1 } },
      bcli: { title: 'Clients', render: pClients, slot: () => '', side: { ws: 'biz', label: 'Clients', icon: 'people', at: 2 } },
      bmeet: { title: 'Meetings', render: pMeet, slot: slotPaste, side: { ws: 'biz', label: 'Meetings', icon: 'cal', at: 3 } },
      bout: {
        title: 'Outreach', render: pOut, side: { ws: 'biz', label: 'Outreach', icon: 'send', at: 4 },
        slot: () => `<div class="seg g hseg" data-seg role="tablist" aria-label="Layout">${[['table', 'Table', 'bztable'], ['board', 'Board', 'bzboard']].map(([k, l, ic]) => `<button class="press" role="tab" data-act="x_bizp_view" data-v="${k}" aria-pressed="${ST.view === k}" aria-label="${l}" title="${l}">${icon(ic, 19)}<span>${l}</span></button>`).join('')}<i class="lens g"></i></div><button class="pill w press" style="height:calc(50px*var(--u));padding:0 calc(20px*var(--u))" data-act="x_bizp_add">${icon('plus', 16)}Add prospect</button>`,
      },
      bplan: { title: 'Business Plan', render: pPlan, slot: () => '', side: { ws: 'biz', label: 'Business Plan', icon: 'plan', at: 5 } },
    },
    act,
  }
}
