/* Business mode for V2. Overview first: the Off-Plate pipeline, rebuilt from V1's overview.tsx (the battery).
   Every number is worked out at runtime from the prospect cards (mc_prospects), read through the shared store in bizp.js.
   A row opens the prospect card (bizp.js), where everything about the business can be changed.
   No client name lives in this file. */
let X = null
const B = { rows: null, loading: false, err: '', pick: null, list: null }
const esc = (s) => X.esc(String(s == null ? '' : s))
const DAY = 864e5
const noon = (d) => Date.parse(d + 'T12:00:00')
const keyOf = (t) => { const d = new Date(t); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}` }
const addDays = (d, n) => keyOf(noon(d) + n * DAY)
const fmtDay = (d) => { const t = noon(d); return Number.isNaN(t) ? d : new Date(t).toLocaleDateString('en-GB', { day: 'numeric', month: 'short' }) }

/* ---------- the statuses (V1 prospectcalc.ts) ---------- */
const SHEET = ['Prospect', 'Audit to create', 'Audited', 'Build', 'Ready to contact', 'Contacted', '1st reminder sent', '2nd reminder sent (personal)', 'Sequence finished, watching', 'Letter reminder sent', 'Call / visit', 'Responded waiting', 'Meeting planned', 'Offer preparation', 'On hold', 'Acquired', 'Lost', 'Rejected', 'Dropped']
const TALKING = 'Responded waiting', MEETING = 'Meeting planned', OFFER = 'Offer preparation', WATCHING = 'Sequence finished, watching', ON_HOLD = 'On hold', WON = 'Acquired', LOST = 'Lost', REJECTED = 'Rejected', DROPPED = 'Dropped'
const NOT_OPEN = [TALKING, MEETING, OFFER, ON_HOLD, WON, LOST, REJECTED, DROPPED]
const LEGACY = { reach: 'Ready to contact', contacted: 'Contacted', talking: TALKING, won: WON, lost: LOST, 'Audit to review': 'Audited', 'Build: ideas to review': 'Build', 'Build: building': 'Build', 'Email to prepare': 'Ready to contact', 'In conversation': TALKING }
const normStage = (s) => (typeof s === 'string' && s.trim() ? LEGACY[s.trim()] || s.trim() : 'Prospect')
const stageRank = (s) => { const i = SHEET.indexOf(s); return i >= 0 ? i : SHEET.indexOf(TALKING) - 0.5 }
const PRE = new Set(['Proposed', 'Approved', 'Prospect', 'Audit to create'])
const rank = (s) => (PRE.has(s) ? -1 : stageRank(s))
const isDead = (s) => s === LOST || s === REJECTED || s.startsWith(DROPPED) // 'Dropped: AI slop site' too
const isOpen = (p) => !NOT_OPEN.includes(p.stage) && !isDead(p.stage)
const inSequence = (p) => isOpen(p) && stageRank(p.stage) >= stageRank('Ready to contact')
const GAP_DAYS = 2
const ISO = /^\d{4}-\d{2}-\d{2}/
const sheetDay = (v) => (v && ISO.test(v) ? v.slice(0, 10) : null)
const laterOn = (p, today) => { const d = sheetDay(p.sheet && p.sheet.followUpOn); return d && d > today ? d : null }
const nextText = (p) => (p.next && p.next.text) || (p.sheet && p.sheet.nextStep) || ''
const nextStep = (p) => { if (!inSequence(p)) return null; const done = new Set(p.touches.map((t) => t.step)); for (const s of ['work', 'reminder', 'personal']) if (!done.has(s)) return s; return done.has('call') || done.has('visit') ? null : 'callOrVisit' }
const ageDays = (p, today) => { const last = p.touches.map((t) => t.day).sort().slice(-1)[0]; return Math.max(0, Math.round((noon(today) - noon(last || keyOf(p.createdAt))) / DAY)) }
const isReady = (p, today) => { if (!isOpen(p) || !p.touches.length) return false; const n = nextStep(p); return n !== null && n !== 'work' && ageDays(p, today) >= GAP_DAYS }

const BUCKETS = [['won', 'Won'], ['talking', 'Talking'], ['later', 'On hold'], ['chasing', 'Reminders running'], ['ready', 'Ready to email'], ['build', 'Demo to build'], ['quiet', 'No answer'], ['prospect', 'To audit'], ['out', 'Dropped']]
/* the battery holds only the businesses being worked on, so it stays slim however long the list of names gets */
const ASIDE = ['quiet', 'prospect', 'out']
const BNAME = Object.fromEntries(BUCKETS)
const hit = (v, fallback) => (v ? sheetDay(v) || '' : fallback ? '' : null)

function facts(p) {
  const s = p.sheet || {}, st = p.stage, r = rank(st), dead = isDead(st) || s.dropped === 'yes'
  const firstWork = p.touches.filter((t) => t.step === 'work').map((t) => t.day).sort()[0]
  const auditSent = s.auditSent || firstWork
  const won = hit(s.won, st === WON)
  let bucket
  if (won !== null && !dead) bucket = 'won'
  else if (dead) bucket = 'out'
  else if (st === ON_HOLD) bucket = 'later'
  else if (st === TALKING || st === MEETING || st === OFFER) bucket = 'talking'
  else if (st === WATCHING) bucket = 'quiet'
  else if (r >= rank('Contacted')) bucket = 'chasing'
  else if (st === 'Ready to contact') bucket = 'ready'
  else if (st === 'Build' || st === 'Audited') bucket = 'build' // a finished audit is ready for its demo, whatever its score
  else bucket = 'prospect'
  const lost = st === LOST, past = (to) => !dead && r >= rank(to)
  const touchRem = p.touches.filter((t) => t.step === 'reminder' || t.step === 'personal')
  const stageRem = st === '1st reminder sent' ? 1 : st === '2nd reminder sent (personal)' || st === WATCHING ? 2 : st === 'Letter reminder sent' ? 3 : 0
  const sheetRem = Number.parseInt(s.remindersSent || '', 10)
  const reminders = Math.max(Number.isFinite(sheetRem) ? sheetRem : 0, touchRem.length, stageRem)
  const remindDays = touchRem.map((t) => t.day)
  const lastSent = sheetDay(s.lastSentAt)
  if (lastSent && reminders > 0 && lastSent !== sheetDay(auditSent) && !remindDays.includes(lastSent)) remindDays.push(lastSent)
  const emails = Number.parseInt(s.emailsSent || '', 10)
  return {
    p, bucket, won, reminders, remindDays, dropped: dead,
    audited: hit(s.auditMade, past('Audited') || st === DROPPED || lost),
    demo: hit(s.demoBuilt, past('Ready to contact') || lost),
    sent: hit(auditSent, past('Contacted') || lost),
    reached: (Number.isFinite(emails) && emails > 0) || p.touches.length ? (sheetDay(auditSent) || p.touches.map((t) => t.day).sort()[0] || '') : hit(auditSent, past('Contacted') || lost),
    replied: hit(s.lastReplyAt || (p.replied && p.replied.day), past(TALKING) || lost),
  }
}

/* ---------- data: the shared Business store in bizp.js (mc_prospects signed in, the demo copy signed out) ---------- */
const store = () => globalThis.__mcBizp || null
function ensure() {
  const st = store()
  B.rows = st ? st.rows() : null
  B.err = st && !B.rows ? '' : B.err
}

/* ---------- the page ---------- */
function model() {
  const today = keyOf(Date.now()), weekFrom = addDays(today, -6)
  const all = B.rows.map(facts)
  const order = BUCKETS.map((b) => b[0])
  const cells = all.filter((f) => !ASIDE.includes(f.bucket)).sort((a, b) => order.indexOf(a.bucket) - order.indexOf(b.bucket) || a.p.name.localeCompare(b.p.name))
  const inBucket = (id) => all.filter((f) => f.bucket === id)
  const inWeek = (d) => !!d && d >= weekFrom && d <= today
  const latest = (ds) => ds.filter(Boolean).sort().slice(-1)[0] || null
  const meter = (l, key, tone) => { const got = all.filter((f) => f[key] !== null); return { l, tone, rows: got.map((f) => ({ p: f.p, day: f[key] || null })), last: latest(got.map((f) => f[key])) } }
  const remindRows = all.filter((f) => f.reminders > 0), remindTotal = remindRows.reduce((n, f) => n + f.reminders, 0), sentCount = all.filter((f) => f.sent !== null).length
  const dropped = all.filter((f) => f.dropped)
  const meters = [
    { l: 'Businesses found', tone: 'found', rows: all.map((f) => ({ p: f.p })), last: null },
    meter('Businesses audited', 'audited', 'a2'), meter('Demos built', 'demo', 'a2'), meter('Audits sent, reached out', 'sent', 'a1'),
    { l: 'Reminders sent', tone: 'rem', v: remindTotal, scale: Math.max(remindTotal, sentCount * 2, 1), rows: remindRows.map((f) => ({ p: f.p, note: f.reminders === 1 ? '1 reminder' : f.reminders + ' reminders', day: latest(f.remindDays) })), last: latest(remindRows.flatMap((f) => f.remindDays)) },
    meter('Businesses that replied', 'replied', 'rep'), meter('Won', 'won', 'won'), 'gap',
    { l: 'Dropped', tone: 'out', rows: dropped.map((f) => ({ p: f.p, note: f.p.lostReason || f.p.stage })), last: null },
  ]
  const wk = (l, key) => ({ l, rows: all.filter((f) => inWeek(f[key])).map((f) => ({ p: f.p, day: f[key] })) })
  const week = [wk('Audits made', 'audited'), wk('Demos built', 'demo'), wk('Audits sent', 'sent'), { l: 'Reminders sent', rows: all.flatMap((f) => f.remindDays.filter(inWeek).map((d) => ({ p: f.p, day: d, note: 'Reminder' }))) }, wk('Replies', 'replied'), wk('Won', 'won')]
  /* the two big numbers: the same rows as the lines further down, so they can never disagree */
  const audited = meters.find((x) => x.l === 'Businesses audited').rows.length, demosWeek = week.find((x) => x.l === 'Demos built').rows.length
  const open = all.filter((f) => !laterOn(f.p, today) && f.bucket !== 'out')
  const sinceSent = (f) => { const d = sheetDay(f.p.sheet && f.p.sheet.lastSentAt) || latest(f.p.touches.map((t) => t.day)); return d ? Math.round((noon(today) - noon(d)) / DAY) : -1 }
  const nx = (re, f) => re.test((f.p.sheet && f.p.sheet.nextStep) || '')
  const next = [
    { l: 'They wrote, you answer', rows: open.filter((f) => store() && store().owesReply(f.p)).map((f) => ({ p: f.p, day: f.replied, note: nextText(f.p) || undefined })) },
    { l: 'Follow-ups due', rows: open.filter((f) => { const d = sheetDay(f.p.sheet && f.p.sheet.followUpOn); return !!d && d <= today }).map((f) => ({ p: f.p, day: sheetDay(f.p.sheet.followUpOn), note: nextText(f.p) || undefined })) },
    { l: 'Contact later', rows: all.filter((f) => f.bucket !== 'out' && (f.p.stage === ON_HOLD || !!laterOn(f.p, today))).sort((a, b) => (sheetDay(a.p.sheet && a.p.sheet.followUpOn) || '9999').localeCompare(sheetDay(b.p.sheet && b.p.sheet.followUpOn) || '9999') || a.p.name.localeCompare(b.p.name)).map((f) => ({ p: f.p, day: sheetDay(f.p.sheet && f.p.sheet.followUpOn), note: nextText(f.p) || undefined })) },
    { l: 'Reminders due', rows: open.filter((f) => f.bucket === 'chasing' && !f.p.replied && (f.p.sheet && f.p.sheet.nextStep ? nx(/due/i, f) : isReady(f.p, today) || (inSequence(f.p) && f.p.stage !== WATCHING && f.reminders < 2 && sinceSent(f) >= GAP_DAYS && !!(f.p.sheet && f.p.sheet.lastSentAt)))).map((f) => ({ p: f.p, day: sheetDay(f.p.sheet && f.p.sheet.lastSentAt) || latest(f.p.touches.map((t) => t.day)) })) },
    { l: 'Last reminder due', rows: open.filter((f) => nx(/^Email 4 due/, f)).map((f) => ({ p: f.p, day: sheetDay(f.p.sheet.lastSentAt), note: 'Personal email, nobody replied' })) },
    { l: 'Last reminder coming', rows: open.filter((f) => nx(/^Email 4 on /, f)).map((f) => ({ p: f.p, day: f.p.sheet.nextStep.slice(-10), note: 'Personal email, nobody replied' })) },
    { l: 'Reminders coming', rows: open.filter((f) => nx(/^Email [23] on /, f)).map((f) => ({ p: f.p, day: f.p.sheet.nextStep.slice(-10), note: f.p.sheet.nextStep.slice(0, 7) })) },
    { l: 'Email 1 to send', rows: inBucket('ready').filter((f) => !laterOn(f.p, today)).map((f) => ({ p: f.p, day: f.demo })) },
    { l: 'Demos to build', rows: inBucket('build').map((f) => ({ p: f.p, day: f.audited })) },
    { l: 'Audits to make', rows: all.filter((f) => f.p.stage === 'Audit to create').map((f) => ({ p: f.p })) },
  ].filter((w) => w.rows.length)
  const auditDays = all.map((f) => f.audited).filter(Boolean).sort(), touchDays = all.flatMap((f) => f.p.touches.map((t) => t.day)).sort()
  return { today, weekFrom, all, cells, inBucket, meters, week, next, audited, demosWeek, start: auditDays[0] || touchDays[0] || null }
}
const days = (rows) => [...new Set(rows.map((r) => r.day).filter(Boolean))].sort().map(fmtDay).join(', ')
function listRow(r, today) {
  const later = laterOn(r.p, today)
  return `<li><button class="bz-row press" data-act="x_bizp_open" data-v="${esc(r.p.id)}"><span class="bz-n"><b>${esc(r.p.name)}</b><small>${esc(r.note || r.p.stage)}</small></span>${r.day ? `<span class="bz-d">${fmtDay(r.day)}</span>` : later ? `<span class="bz-d">back ${fmtDay(later)}</span>` : ''}</button></li>`
}

export function tBiz() {
  ensure()
  if (!B.rows) return store() ? store().loading() : `<div class="in bz"><section class="card g" style="padding:22px;--i:1"><p class="sub">Loading</p></section></div>`
  const m = model(), N = Math.max(1, m.all.length), pick = B.pick
  const cells = m.cells.map((f, i) => `<button class="bz-c is-${f.bucket}${pick === f.bucket ? ' hl' : ''}" data-act="biz_pick" data-v="${f.bucket}" title="${esc(f.p.name + ': ' + f.p.stage)}" aria-label="${esc(f.p.name + ', ' + BNAME[f.bucket])}" tabindex="-1" style="--k:${Math.min(i, 120)}"></button>`).join('')
  const lg = ([id, n]) => `<button class="bz-lg press" data-act="biz_pick" data-v="${id}" aria-pressed="${pick === id}"><em>${m.inBucket(id).length}</em><span><i class="is-${id}"></i>${n}</span></button>`
  const legend = BUCKETS.filter((b) => !ASIDE.includes(b[0])).map(lg).join(''), aside = BUCKETS.filter((b) => ASIDE.includes(b[0])).map(lg).join('')
  const picked = pick ? `<ul class="bz-rows">${m.inBucket(pick).sort((a, b) => a.p.name.localeCompare(b.p.name)).map((f) => listRow({ p: f.p, note: nextText(f.p) || f.p.stage }, m.today)).join('') || '<li class="bz-empty">None right now.</li>'}</ul>` : ''
  const meters = m.meters.map((x, i) => {
    if (x === 'gap') return '<div class="bz-gap"></div>'
    const v = x.v != null ? x.v : x.rows.length, sc = x.scale || N
    return `<button class="bz-m press" data-act="biz_list" data-v="m${i}"><span class="bz-ml">${x.l}</span><span class="bz-tr"><i class="is-${x.tone}" style="--s:${Math.min(1, v / sc)}"></i></span><b class="num">${v}</b><small>${x.last ? 'last ' + fmtDay(x.last) : ''}</small></button>`
  }).join('')
  const wk = m.week.map((w, i) => `<button class="bz-k press" data-act="biz_list" data-v="w${i}" ${w.rows.length ? '' : 'disabled'}><span>${w.l}${w.rows.length ? `<small>${days(w.rows)}</small>` : ''}</span><b class="num">${w.rows.length}</b></button>`).join('')
  const nxt = m.next.map((w, i) => `<button class="bz-k press" data-act="biz_list" data-v="n${i}"><span>${w.l}${w.rows.some((r) => r.day) ? `<small>${days(w.rows.slice(0, 4))}</small>` : ''}</span><b class="num">${w.rows.length}</b></button>`).join('') || '<p class="sub">Nothing is waiting on you.</p>'
  const sheet = B.list ? `<div class="bz-scrim" data-act="biz_close" data-v="scrim"><div class="bz-sheet g" data-act="biz_noop" role="dialog" aria-modal="true" aria-label="${esc(B.list.title)}"><div class="bz-sh"><h3>${esc(B.list.title)} <span class="num">${B.list.count || B.list.rows.length}</span></h3><button class="ib press" data-act="biz_close" data-v="x" aria-label="Close">${X.I('x', 17)}</button></div><ul class="bz-rows">${[...B.list.rows].sort((a, b) => (b.day || '').localeCompare(a.day || '') || a.p.name.localeCompare(b.p.name)).map((r) => listRow(r, m.today)).join('') || '<li class="bz-empty">None yet.</li>'}</ul></div></div>` : ''
  return `<div class="in bz">
<section class="card g bz-batt" style="--i:1"><div class="bz-bh"><h2>Pipeline</h2><div class="bz-read"><span><b class="num">${m.audited}</b>${m.audited === 1 ? 'business' : 'businesses'} audited</span><span><b class="num">${m.demosWeek}</b>${m.demosWeek === 1 ? 'demo' : 'demos'} built in the last 7 days</span>${m.inBucket('won').length ? `<span class="won"><b class="num">${m.inBucket('won').length}</b>won</span>` : ''}</div></div>
<div class="bz-bt"><div class="bz-cells${pick ? ' focus' : ''}" style="--rows:${Math.min(5, Math.max(3, Math.ceil(m.cells.length / 40)))};--rowsn:${Math.min(8, Math.max(4, Math.ceil(m.cells.length / 18)))}">${cells || '<span class="sub">No businesses yet. They arrive with the next sync.</span>'}</div><i class="bz-cap"></i></div>
<div class="bz-legend" role="group" aria-label="Where they stand">${legend}<span class="bz-aside" role="group" aria-label="Not in the battery">${aside}</span></div>${picked}</section>
<div class="bz-grid"><section class="card g bz-since" style="--i:2"><div class="bz-sh2"><h2>Since start</h2>${m.start ? `<span class="bz-chip">${new Date(noon(m.start)).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' })}</span>` : ''}</div><div class="bz-meters">${meters}</div></section>
<div class="bz-side"><section class="card g" style="--i:3"><div class="bz-sh2"><h2>This week</h2><span class="bz-chip">${fmtDay(m.weekFrom)} to ${fmtDay(m.today)}</span></div><div class="bz-ks">${wk}</div></section>
<section class="card g" style="--i:4"><div class="bz-sh2"><h2>Next steps</h2></div><div class="bz-ks">${nxt}</div></section></div></div>${sheet}${store() ? store().overlay() : ''}</div>`
}
export function slot() { return '' }
export function act(a, v, ev) {
  if (a === 'noop') return
  if (a === 'pick') { B.pick = B.pick === v ? null : v; X.render(); return }
  if (a === 'close') { B.list = null; X.render(); return }
  if (a === 'list') { const m = model(), src = v[0] === 'm' ? m.meters : v[0] === 'w' ? m.week : m.next, x = src[+v.slice(1)]; if (x && x !== 'gap') { B.list = { title: x.l, rows: x.rows, count: x.v != null && x.v !== x.rows.length ? `${x.v} to ${x.rows.length} ${x.rows.length === 1 ? 'business' : 'businesses'}` : '' }; X.render() } }
}
export function initBiz(ctx) {
  X = ctx
  addEventListener('keydown', (e) => { if (e.key === 'Escape' && B.list) { B.list = null; X.render() } })
  return { tBiz, slot, act, reset: () => { B.rows = null; B.err = '' } }
}
