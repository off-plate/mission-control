/* Quarter: the page between Plan and Projects. Month columns; in each month the goals (big, broad) and the tasks are two
   separate lists that never feed each other. Nothing new is stored for them: a month goal is a Habits & Goals record
   (timeframe monthly, periodKey 2027-01), a task in a month is the same task with horizon monthly (commit_task).
   A goal with a number is counted from a habit (goal.habitId), from outreach or Hevy floors (goal.feed), or by hand.
   Money is the second view, behind the switch: the Money page's own rows, one cycle (14th to 13th) per month.

   m is a month counted from January of the year on screen: 12 is January of the next one. */
import { core } from './core.js?v=231952x'
import { moneyStore } from './money.js?v=231952x'
import { unpaidInvoices } from './inv.js?v=231952x'
import { prospectStore } from './bizp.js?v=231952x'
import { floorStore } from './body.js?v=231952x'
import * as MC from './money-calc.js'
let C = null, YEAR = 2000
const A = (a) => `x_quarter_${a}`
const esc = (s) => C.esc(String(s == null ? '' : s))
const I = (n, s) => C.I(n, s)
const MON = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December']
const mod = (n, k) => ((n % k) + k) % k
const mn = (m) => MON[mod(m, 12)], sh = (m) => mn(m).slice(0, 3)
/* a month outside the year on screen says its year */
const mny = (m) => mn(m) + (m < 0 || m > 11 ? ` ${YEAR + Math.floor(m / 12)}` : '')
const VIEWS = { q1: [0, 3], q2: [3, 3], q3: [6, 3], q4: [9, 3], h1: [0, 6], h2: [6, 6], y: [0, 12] }
const VN = { q1: 'Q1', q2: 'Q2', q3: 'Q3', q4: 'Q4', h1: 'H1', h2: 'H2', y: '' }
const key = (m) => `${YEAR + Math.floor(m / 12)}-${String(mod(m, 12) + 1).padStart(2, '0')}`
const idx = (k) => (+k.slice(0, 4) - YEAR) * 12 + +k.slice(5, 7) - 1
const nowM = () => idx(core.today())
const fold = (s) => String(s || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase()
const cut = (s, n = 34) => (s.length > n ? s.slice(0, n).trimEnd() + '…' : s)

/* ---------- state ---------- */
const KEY = 'mc-quarter'
/* opens on this quarter, or on the next one in its last two weeks: that is when the next one gets planned */
function opening() {
  const t = core.today(), y = +t.slice(0, 4), q = Math.floor((+t.slice(5, 7) - 1) / 3), end = new Date(Date.UTC(y, q * 3 + 3, 0)).toISOString().slice(0, 10)
  const n = y * 4 + q + (days(t, end) < 14 ? 1 : 0)
  return { v: `q${(n % 4) + 1}`, y: Math.floor(n / 4) }
}
let Q = { money: false, tray: null, moved: {} }
let ren = null, pickM = null, add = null, open = null, tq = '', txt = '', amt = '', src = null, srcO = null, amtG = null, amtV = ''
const keep = () => { try { localStorage.setItem(KEY, JSON.stringify(Q)) } catch {} }
const draw = () => { keep(); C.render() }

/* ---------- reading ---------- */
const B = () => core.blob() || {}
const arr = (k) => (Array.isArray(B()[k]) ? B()[k] : [])
const task = (id) => arr('tasks').find((t) => t.id === id)
const goal = (id) => arr('goals').find((g) => g.id === id)
const proj = (t) => arr('projects').find((p) => p.id === t.projectId)
const goalsOf = (tf, k) => arr('goals').filter((g) => g.timeframe === tf && g.periodKey === k)
const goalsIn = (m) => goalsOf('monthly', key(m))
const sorted = (l) => [...l.filter((t) => !t.done), ...l.filter((t) => t.done)]
const tasksIn = (m) => sorted(arr('tasks').filter((t) => t.horizon === 'monthly' && t.horizonKey === key(m)))
/* a week that is over no longer holds a task back */
const waiting = () => { const wk = core.M.ops_goals.isoWeekKeyOf(core.today()); return arr('tasks').filter((t) => !t.done && t.list === 'backlog' && t.horizon !== 'monthly' && !(t.horizon === 'weekly' && String(t.horizonKey) >= wk)) }
const monthOf = (t) => (t.horizon === 'monthly' && t.horizonKey ? idx(t.horizonKey) : null)
const gMonth = (g) => (g.timeframe === 'monthly' ? idx(g.periodKey) : null)
const counts = (g) => g.target > 1
const range = () => { const [a, n] = VIEWS[Q.v]; return Array.from({ length: n }, (_, i) => a + i) }
const dates = (m) => arr('countdowns').filter((c) => String(c.target).startsWith(key(m))).sort((a, b) => a.target.localeCompare(b.target))
const HUES = ['#5ab8ff', '#ff8a9e', '#8fe07a'], hue = (m) => (m == null ? '#fff' : HUES[mod(m, 3)]), tint = (m) => ['10,36,60', '66,22,34', '20,50,24'][mod(m, 3)]
/* a goal fed by a habit is counted, a closed one keeps its last number */
const cur = (g) => Number(core.M.ops_goals.goalNow(core.blob(), g)) || 0
const won = (g) => cur(g) >= g.target
const pct = (g) => Math.min(100, cur(g) / g.target * 100)
const stepped = (g) => core.M.ops_goals.milestoneMeasured(g)
const fedBy = (g) => (g.habitId ? null : g.feed || null)
const byHand = (g) => !g.closed && !g.habitId && !g.feed && !stepped(g)
/* where a month stands against today: past, current or ahead */
const days = (a, b) => Math.round((Date.parse(b + 'T12:00Z') - Date.parse(a + 'T12:00Z')) / 864e5)
const last = (m) => new Date(Date.UTC(YEAR, m + 1, 0)).getUTCDate()
const isPast = (m) => m < nowM()
function when(m) {
  const t = core.today(), a = `${key(m)}-01`, z = `${key(m)}-${last(m)}`
  if (t > z) return ['past', '']
  if (t >= a) { const n = days(t, z); return ['cur', n ? num(n, 'day left', 'days left') : 'last day'] }
  const first = t >= `${key(m - 1)}-01`
  return ['ahead', first ? `starts in ${num(days(t, a), 'day', 'days')}` : '']
}
const nf = (n) => Math.round(Math.abs(n)).toLocaleString('cs-CZ').replace(/\s/g, '\u00a0')
const nd = (n) => (Number.isInteger(n) ? nf(n) : n.toLocaleString('cs-CZ', { maximumFractionDigits: 1 }))
const kc = (n) => `${Math.round(n) < 0 ? '\u2212' : ''}${nf(n)}\u00a0Kč`
const num = (n, one, many) => `${n} ${n === 1 ? one : many}`

/* ---------- typing: #project, a number makes a target ---------- */
function tags(s) {
  let p = null
  const t = s.replace(/#([\p{L}\d_-]*)/gu, (x, w) => { const f = fold(w); if (!f) return ''; p = arr('projects').find((y) => core.M.tagOf(y) === f) || arr('projects').find((y) => core.M.tagOf(y).startsWith(f)) || p; return '' }).replace(/\s{2,}/g, ' ').trim()
  return { t: t.charAt(0).toUpperCase() + t.slice(1), p }
}
function target(s) {
  const m = s.match(/\d[\d\s\u00a0]*(?:[.,]\d+)?(?:\s?k\b)?/i); if (!m || /^20[2-3]\d\s*$/.test(m[0])) return null // a year is not a target
  const n = amount(m[0]); if (n < 2 || n > 1e7) return null
  return { n, unit: (s.slice(m.index + m[0].length).split(/\d/)[0].trim().split(/\s+/).slice(0, 2).join(' ') || 'steps').slice(0, 40) }
}

/* ---------- pieces ---------- */
const link = (label, a, v) => `<button class="pill m press" data-act="${A(a)}" data-v="${v}">${label}${I('arrow', 13)}</button>`
/* where a row can go: the other months on screen, never one that is over, always at least two */
function near(m) {
  const r = range(), n = nowM(), l = (r.length === 3 ? r : [m - 1, m + 1, m + 2]).filter((x) => x >= n && x !== m)
  for (let x = Math.max(m, n - 1) + 1; l.length < 2; x++) if (!l.includes(x)) l.push(x)
  return l
}
const renF = (id, v) => `<form class="qrn" data-qr="${id}"><span class="pin"><input id="qR" maxlength="200" autocomplete="off" value="${esc(v)}" aria-label="Name"></span><button class="pill w press" type="submit">Save</button></form>`
function taskRow(t, m) {
  const arm = open === 'x:' + t.id, o = open === 't:' + t.id || arm, p = proj(t)
  return `<div class="qti" data-k="qt-${t.id}"><div class="tr${t.done ? ' on' : ''}${flash === t.id ? ' flash' : ''}" data-drag="${t.id}" style="--c:transparent"><button class="qck press" data-act="${A('done')}" data-v="${t.id}" aria-label="${t.done ? 'Not done' : 'Done'}: ${esc(t.title)}">${C.CK}</button>${ren === t.id ? renF(t.id, t.title) : `<span class="t"><span class="tl">${esc(t.title)}</span></span>`}<button class="ibs press" data-act="${A('open')}" data-v="t:${t.id}" aria-expanded="${o}" aria-label="Options for ${esc(t.title)}">${I('dots', 17)}</button></div>${o ? `<div class="qmenu"><div class="qmr"><span>Move to</span>${near(m).map((x) => `<button class="pill m press" data-act="${A('move')}" data-v="${t.id}|${x}">${mny(x)}</button>`).join('')}<button class="pill m press" data-act="${A('off')}" data-v="${t.id}">No month</button></div><div class="qmr"><span>Also in</span>${link('To do', 'todo', t.id)}${p ? link(esc(p.name), 'proj', p.id) : ''}</div><div class="qmr"><span>Change</span><button class="pill m press" data-act="${A('ren')}" data-v="${t.id}">Rename</button><button class="pill m press del${arm ? ' arm' : ''}" data-act="${A('tdel')}" data-v="${t.id}">${arm ? 'Press again to delete' : 'Delete task'}</button></div></div>` : ''}</div>`
}
const habits = () => arr('habits').filter((h) => !h.paused && !h.archivedAt)
const SRC = { tick: 'Just tick it', hand: 'By hand', outreach: 'Off-Plate outreach', floors: 'Stairmaster floors in Hevy' }
const srcOf = (g) => g.habitId || g.feed || 'hand'
const srcName = (v) => SRC[v] || `${String((arr('habits').find((h) => h.id === v) || { name: 'A deleted' }).name).split(' / ')[0]} habit`
/* the likely source, from the words of the goal */
function guess(s, n) {
  const t = fold(s), hs = habits(), find = (re) => hs.find((h) => h.kind !== 'break' && re.test(fold(h.name)))
  if (/stair|floors|schod|pater/.test(t)) return 'floors'
  if (/prospect|reach out|outreach|oslov|cold email/.test(t)) return 'outreach'
  if (n > 31) return 'hand' // a habit counts days, a month has no more
  if (/\bgym\b|workout|posilov|cvic|trenink|fitness/.test(t)) { const h = find(/workout|\bgym\b|fitness|posilov/); if (h) return h.id }
  const w = t.split(/[^a-z0-9]+/).filter((x) => x.length > 3 && !/^(before|after|every|times|with|from|this|that|each|month|days|pred|kazdy|krat)$/.test(x)), h = hs.find((x) => fold(x.name).split(/[^a-z0-9]+/).some((y) => y.length > 3 && w.includes(y)))
  return h ? h.id : 'hand'
}
const srcPick = (id, val) => `<button type="button" class="pill m press qsb" data-act="${A('srco')}" data-v="${id}" aria-haspopup="listbox" aria-expanded="${srcO === id}">${esc(srcName(val))}${I('down', 14)}</button>`
const srcList = (id, val) => (srcO === id ? `<div class="qlb" role="listbox" aria-label="Count it from">${[val, ...['hand', ...(id === 'new' ? ['tick'] : []), 'outreach', 'floors', ...habits().map((h) => h.id)].filter((v) => v !== val)].map((v) => `<button type="button" role="option" class="press" data-act="${A('src')}" data-v="${id}|${esc(v)}" aria-selected="${v === val}">${esc(srcName(v))}</button>`).join('')}</div>` : '')
/* the period so far against the goal, by whole days that have passed */
function pace(g) {
  if (won(g) || g.closed || !g.periodKey) return ''
  const r = core.M.ops_goals.goalPeriodRange(g.timeframe, g.periodKey), t = core.today(); if (t < r.from || t > r.to) return ''
  const d = Math.floor(g.target * days(r.from, t) / (days(r.from, r.to) + 1)) - Math.floor(cur(g))
  return `<span class="qpc num${d > 0 ? ' low' : ''}">${d > 0 ? `${nf(d)} behind` : d < 0 ? `${nf(d)} ahead` : 'on pace'}</span>`
}
function goalItem(g, m) {
  const w = won(g), arm = open === 'x:' + g.id, o = open === 'g:' + g.id || arm, n = counts(g), hand = byHand(g), done = !!g.closed, val = srcOf(g), now = m != null && when(m)[0] === 'cur'
  const auto = done ? '' : stepped(g) ? 'Counts its milestones' : val !== 'hand' ? (val === 'floors' && now && floorStore.get(key(m) + '-01').err === 'nokey' ? 'Needs your Hevy key, on the Body page' : `From ${srcName(val)}`) : '', pc = n ? pace(g) : ''
  const move = m == null ? '' : `<div class="qmr"><span>${done ? 'Again in' : 'Move to'}</span>${near(m).map((x) => `<button class="pill m press" data-act="${A('gmove')}" data-v="${g.id}|${x}">${mny(x)}</button>`).join('')}</div>`
  return `<div class="qgl${w ? ' won' : ''}${flash === g.id ? ' flash' : ''}${o ? ' op' : ''}" data-k="qg-${g.id}"${m == null ? '' : ` data-drag="${g.id}"`}><i class="qfl" style="width:${pct(g)}%"></i><div class="qgh">${n || !hand ? '' : `<button class="qck big press${w ? ' on' : ''}" data-act="${A('reach')}" data-v="${g.id}" aria-label="${w ? 'Not reached' : 'Reached'}: ${esc(g.name)}">${C.CK}</button>`}${ren === g.id ? renF(g.id, g.name) : `<b>${esc(g.name)}</b>`}<button class="ibs press" data-act="${A('open')}" data-v="g:${g.id}" aria-expanded="${o}" aria-label="Options for ${esc(g.name)}">${I('dots', 18)}</button></div>
${n ? `<div class="qgp"><span class="cond num">${nd(cur(g))}<small> / ${nd(g.target)}</small></span>${hand ? `<button class="qpm press" data-act="${A('bump')}" data-v="${g.id}|-1" ${cur(g) <= 0 ? 'disabled' : ''} aria-label="One less">${I('minus', 17)}</button><button class="qpm press" data-act="${A('bump')}" data-v="${g.id}|1" ${w ? 'disabled' : ''} aria-label="One more">${I('plus', 17)}</button>` : ''}</div>` : ''}
${amtG === g.id ? `<form class="qrn qga" data-qg="${g.id}"><span class="pin"><input id="qG" inputmode="text" autocomplete="off" value="${esc(amtV)}" placeholder="40, or -5 to take off" aria-label="Amount to add"></span><button class="pill w press" type="submit">Add</button></form>` : pc || auto || (n && hand) ? `<div class="qgf">${pc}${auto ? `<span>${esc(auto)}</span>` : ''}${n && hand ? `<button class="press" data-act="${A('amt')}" data-v="${g.id}">Type an amount</button>` : ''}</div>` : ''}
${o ? `<div class="qmenu">${move}${n && !done && !stepped(g) ? `<div class="qmr"><span>Count from</span>${srcPick(g.id, val)}</div>${srcList(g.id, val)}` : ''}<div class="qmr"><span>Also in</span>${link('Habits & Goals', 'goals', g.id)}</div><div class="qmr"><span>Change</span>${done ? '' : `<button class="pill m press" data-act="${A('ren')}" data-v="${g.id}">Rename</button>`}<button class="pill m press del${arm ? ' arm' : ''}" data-act="${A('gdel')}" data-v="${g.id}">${arm ? 'Press again to delete' : 'Delete goal'}</button></div></div>` : ''}</div>`
}

/* ---------- the quarter line: 1 to 2 to 3, one bead for every goal, the ring at the end is the quarter ---------- */
const part = (a, b) => (b > 0 ? Math.max(0, Math.min(100, a / b * 100)) : 100)
function ring(p, label, done) {
  return `<span class="qrg${done ? ' won' : ''}"><svg viewBox="0 0 48 48" aria-hidden="true"><circle cx="24" cy="24" r="20" pathLength="100"/><circle class="v" cx="24" cy="24" r="20" pathLength="100" stroke-dasharray="${p.toFixed(1)} 100"/></svg><b class="num">${label}</b></span>`
}
function line(ms) {
  const all = ms.flatMap(goalsIn), dn = all.filter(won).length, cv = Q.money ? ms.map(calc) : [], sumI = cv.reduce((a, c) => a + c.inn, 0), sumO = cv.reduce((a, c) => a + c.out, 0)
  const end = Q.money ? '<span class="qcvl">covered</span>' + ring(part(sumI, sumO), Math.floor(part(sumI, sumO)) + '%', sumI >= sumO) : ring(all.length ? dn / all.length * 100 : 0, all.length ? `${dn}/${all.length}` : '0', all.length > 0 && dn === all.length)
  return `<div class="qln2" data-k="qln-${ms[0]}" role="group" aria-label="${Q.money ? 'Covered so far' : `${dn} of ${all.length} goals reached`}">${ms.map((m, i) => {
    const gs = goalsIn(m), full = Q.money ? cv[i].left >= 0 : gs.length > 0 && gs.every(won), w = Q.money && key(m) === MC.activeCycleKey(ledger().d.profile) ? 'cur' : Q.money && when(m)[0] === 'cur' ? '' : when(m)[0]
    return `<div class="qlc ${w}${full ? ' full' : ''}" data-k="qlc-${m}" style="--mc:${hue(m)}"><i class="qtk"><i style="width:${Q.money ? part(cv[i].inn, cv[i].out) : gs.length ? gs.filter(won).length / gs.length * 100 : 0}%"></i></i><span class="qnd num" data-k="qnd-${m}">${full ? CKS : i + 1}</span>${Q.money ? '' : `<span class="qbd">${[...gs].sort((a, b) => won(b) - won(a)).map((g) => `<button class="press${won(g) ? ' on' : ''}" data-k="qbd-${g.id}" data-act="${A('see')}" data-v="${g.id}" title="${esc(g.name)}" aria-label="${esc(g.name)}, ${won(g) ? 'reached' : 'not yet'}"><i style="--p:${pct(g)}%"></i></button>`).join('')}</span>`}</div>`
  }).join('')}<div class="qend"${Q.money ? ' title="Share of costs covered by income"' : ''}>${end}</div></div>`
}
const CKS = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 12.5l4.2 4.2L19 7"/></svg>'

/* ---------- adding ---------- */
function offers() {
  const q = fold(tags(txt).t), l = waiting().filter((x) => !q || fold(x.title).includes(q)).slice(0, q ? 5 : 4)
  return (l.length ? `<span class="qol">From your To do</span>` : '') + l.map((x) => `<button type="button" class="qof press" data-act="${A('pull')}" data-v="${x.id}">${I('plus', 14)}<span>${esc(x.title)}</span></button>`).join('')
}
function goalHint() {
  const { t } = tags(txt), g = target(t)
  if (!g) return `<p class="qhn">${t ? 'Tick it when you get there' : 'Write a number to count it, like 25 gym visits'}</p>`
  const v = src || guess(t, g.n)
  return `<p class="qhn">${v === 'tick' ? 'Tick it when you get there' : `Counts up to <b class="num">${nd(g.n)}</b> ${v === 'hand' ? esc(g.unit) : ''}`}</p><div class="qsr"><span>Count it from</span>${srcPick('new', v)}</div>${srcList('new', v)}`
}
function form(m) {
  const k = add.k, ph = { task: 'New task, or find one', goal: `What should ${mn(m)} bring?`, in: 'What is it from', out: 'What you pay', sal: '' }[k]
  const said = k === 'in' ? (ledger().d.cycleIncome || []).map((x) => String(x.label || '')) : [], inv = k === 'in' ? unpaidInvoices().filter((i) => !said.some((l) => l.includes(i.number))).slice(0, 5) : []
  return `<form class="qad" data-qf="${m}" data-k="qf"><div class="qaf">${k === 'sal' ? '' : `<span class="pin"><input id="qT" autocomplete="off" spellcheck="false" maxlength="120" value="${esc(txt)}" placeholder="${ph}" aria-label="${ph}"></span>`}${k === 'in' || k === 'out' || k === 'sal' ? `<span class="pin qam"><input id="qA" inputmode="decimal" autocomplete="off" value="${esc(amt)}" placeholder="Kč${k === 'sal' ? ' a month' : ''}" aria-label="Amount in Kč"></span>` : ''}<button class="pill w press" type="submit">${k === 'sal' ? 'Save' : 'Add'}</button><button class="ibs press" type="button" data-act="${A('cancel')}" aria-label="Close">${I('x', 16)}</button></div>
<div id="qOf">${k === 'task' ? offers() : k === 'goal' ? goalHint() : k === 'sal' ? `<p class="qhn">Used from ${mn(m)} on, until you change it</p>` : inv.length ? `<span class="qol">Not paid yet</span>` + inv.map((i) => `<button type="button" class="qof press" data-act="${A('inv')}" data-v="${m}|${esc(i.id)}">${I('plus', 14)}<span>${esc(i.client || i.number)}</span><b class="num">${kc(i.total)}</b></button>`).join('') : ''}</div></form>`
}

/* ---------- month columns ---------- */
const formIf = (k, m) => (add && add.m === m && add.k === k ? form(m) : '')
/* the dashed row at the end of a list is where the next one goes */
const addR = (k, m, l, cls = '') => (k !== 'sal' && isPast(m) && !(Q.money && key(m) >= MC.activeCycleKey(ledger().d.profile)) ? '' : formIf(k, m) || `<button class="qar ${cls} press" data-act="${A('add')}" data-v="${k}|${m}|">${I('plus', 16)}${l}</button>`)
const cyc = (m) => { const c = MC.cycleForKey(key(m)), e = new Date(c.end); e.setDate(e.getDate() - 1); const f = (d) => `${d.getDate()} ${MON[d.getMonth()].slice(0, 3)}`; return `${f(c.start)} to ${f(e)}` }
function headOf(m) {
  const w = Q.money ? '' : when(m)[0], t = Q.money ? cyc(m) : when(m)[1], ds = Q.money ? [] : dates(m)
  return `<div class="qmh"><h2>${mn(m)}</h2>${t ? `<span class="qwn num${w === 'cur' ? ' cur' : ''}">${t}</span>` : ''}${ds.map((c) => `<span class="qdt2"><b class="num">${+c.target.slice(8)} ${sh(m)}</b>${esc(c.title)}</span>`).join('')}</div>`
}
/* a finished month keeps its goal; it is carried once a goal of that name runs in the next one */
const carried = (g, to) => goalsIn(to).some((x) => !x.closed && x.space === g.space && fold(x.name) === fold(g.name))
function monthCol(m, i) {
  const gs = goalsIn(m), ts = tasksIn(m), dn = ts.filter((t) => t.done).length, gd = gs.filter(won).length, w = when(m)[0], to = Math.max(m + 1, nowM()), left = gs.filter((g) => !won(g) && !carried(g, to)).length + ts.length - dn
  return `<section class="card g qcol ${w}" data-k="qm-${m}" data-drop="mo:${m}" aria-label="${mn(m)}" style="--i:${i + 1};--mc:${hue(m)};--gc:${tint(m)}">${headOf(m)}
<div class="qgs"><div class="qhd"><h3>Goals</h3>${gs.length ? `<span class="num">${gd} of ${gs.length}</span>` : ''}</div>${gs.map((g) => goalItem(g, m)).join('')}${w === 'past' && !gs.length ? '<p class="qmv">None</p>' : ''}${addR('goal', m, 'Goal', 'gl')}</div>
<div class="qts"><div class="qhd"><h3>Tasks</h3>${ts.length ? `<span class="num">${dn} of ${ts.length}</span>` : ''}</div>${ts.map((t) => taskRow(t, m)).join('')}${w === 'past' && !ts.length ? '<p class="qmv">None</p>' : ''}${addR('task', m, 'Task')}${w === 'past' && left ? `<button class="pill w press qrl" data-act="${A('roll')}" data-v="${m}">Move ${left} unfinished to ${mny(to)}</button>` : ''}${w === 'past' && !left && (Q.moved || {})[key(m)] ? `<p class="qmv">${Q.moved[key(m)]} moved on</p>` : ''}</div></section>`
}
function yearLine() {
  const qs = [0, 1, 2, 3].map((q) => { const ms = [0, 1, 2].map((k) => q * 3 + k), gs = ms.flatMap(goalsIn), cs = Q.money ? ms.map(calc) : [], o = cs.reduce((a, c) => a + c.out, 0), n = cs.reduce((a, c) => a + c.inn, 0); return { gs, d: gs.filter(won).length, o, n, t: core.today() >= `${key(ms[0])}-01` && core.today() <= `${key(ms[2])}-31` } })
  const T = (k) => qs.reduce((a, q) => a + q[k], 0), all = T('d'), tot = qs.reduce((a, q) => a + q.gs.length, 0), cp = T('o') ? part(T('n'), T('o')) : 0
  return `<div class="qln2 yl" role="group" aria-label="${Q.money ? 'Covered so far' : `${all} of ${tot} goals reached`}">${qs.map((q, i) => { const p = Q.money ? (q.o ? part(q.n, q.o) : 0) : q.gs.length ? q.d / q.gs.length * 100 : 0; return `<div class="qlc${q.t ? ' cur' : ''}" style="--mc:#fff"><i class="qtk"><i style="width:${p}%"></i></i><button class="qnd press" data-act="${A('view')}" data-v="q${i + 1}" aria-label="Open Q${i + 1}">Q${i + 1}</button>${Q.money ? '' : `<span class="qbd">${[...q.gs].sort((a, b) => won(b) - won(a)).map((g) => `<i class="${won(g) ? 'on' : ''}" style="--mc:${hue(gMonth(g))}" title="${esc(g.name)}"></i>`).join('')}</span>`}</div>` }).join('')}<div class="qend">${Q.money ? '<span class="qcvl">covered</span>' + ring(cp, Math.floor(cp) + '%', cp >= 100) : ring(tot ? all / tot * 100 : 0, tot ? `${all}/${tot}` : '0', tot > 0 && all === tot)}</div></div>`
}
function yearCol(q, i) {
  return `<section class="card g qy" data-k="qy-${q}" style="--i:${i + 1}"><button class="qyo press" data-act="${A('view')}" data-v="q${q + 1}"><h2>Q${q + 1}</h2>${I('arrow', 18)}</button>${[0, 1, 2].map((k) => {
    const m = q * 3 + k, gs = goalsIn(m), n = tasksIn(m).length, c = Q.money ? calc(m) : null
    const body = Q.money ? `<div class="qcv" role="img" aria-label="${kc(c.inn)} in, ${kc(c.out)} out"><i style="width:${part(c.inn, c.out)}%"></i></div><p class="num">${c.bare ? `<b>${kc(c.out)}</b> goes out` : c.left < 0 ? `<b>${kc(-c.left)}</b> to find` : `<b>${kc(c.left)}</b> left over`}</p>` : `${dates(m).map((d) => `<span class="qdt2"><b class="num">${+d.target.slice(8)} ${sh(m)}</b>${esc(d.title)}</span>`).join('')}${gs.map((g) => `<div class="qyg${won(g) ? ' won' : ''}"><i></i>${esc(g.name)}</div>`).join('')}${addR('goal', m, 'Goal')}`
    return `<div class="qyb" data-drop="mo:${m}" style="--mc:${hue(m)}"><div class="qyh"><h3>${mn(m)}</h3>${!Q.money && n ? `<span class="sub num">${num(n, 'task', 'tasks')}</span>` : ''}</div>${body}</div>`
  }).join('')}</section>`
}

/* ---------- To do panel: put waiting tasks into months ---------- */
function tray() {
  const q = fold(tq), l = waiting().filter((t) => !q || fold(t.title + ' ' + ((proj(t) || {}).name || '')).includes(q)), ms = range()
  const groups = [...arr('projects').map((p) => [p, l.filter((t) => t.projectId === p.id)]), [null, l.filter((t) => !proj(t))]].filter((g) => g[1].length)
  return `<aside class="card g qtr" data-k="qtray" data-drop="mo:x" style="--i:0"><div class="ch"><h2>To do</h2><span class="sub num">${waiting().length} waiting</span><button class="ibs press x" data-act="${A('tray')}" aria-label="Close To do">${I('x', 17)}</button></div>
<label class="pin">${I('search', 16)}<input id="qS" autocomplete="off" spellcheck="false" value="${esc(tq)}" placeholder="Find a task or project" aria-label="Find a task or project"></label>
<div class="qtl">${groups.map(([p, ts]) => `<div class="qtg" data-k="qtg-${p ? p.id : 'none'}"><h3>${esc(p ? p.name : 'No project')}</h3>${ts.map((t) => `<div class="tr" data-drag="${t.id}" style="--c:transparent"><span class="t"><span class="tl">${esc(t.title)}</span></span>${ms.length <= 3 ? `<span class="qmb">${ms.map((m) => `<button class="press" data-act="${A('move')}" data-v="${t.id}|${m}" aria-label="Put in ${mn(m)}: ${esc(t.title)}">${sh(m)}</button>`).join('')}</span>` : `<button class="pill m press qmo" data-act="${A('pickm')}" data-v="${t.id}" aria-expanded="${pickM === t.id}">Month</button>`}${ms.length > 3 && pickM === t.id ? `<span class="qmb all">${ms.map((m) => `<button class="press" data-act="${A('move')}" data-v="${t.id}|${m}" aria-label="${mn(m)}">${sh(m)}</button>`).join('')}</span>` : ''}</div>`).join('')}</div>`).join('') || `<p class="qno">${tq ? 'Nothing matches' : 'Every task has a month'}</p>`}</div></aside>`
}

/* ---------- money, behind the switch: the Money page's rows, one cycle per month ---------- */
let memo = null
const FOOD = /^(groceries|restaurants|eating out|transport|fuel)$/i
const isSal = (e) => !String(e.label || '').trim() || /salary|wage|mzda|v[ýy]plata/i.test(e.label)
/* everything the months are worked out from, once per draw: what he owes now, then month by month */
function ledger() {
  if (memo) return memo
  const s = moneyStore.get(), d = s.d; if (!d) return (memo = { d: null, err: s.err })
  const st = (d.profile && d.profile.settings) || {}, at = MC.activeCycleKey(d.profile), today = core.today(), rows = s.rv && s.rv.rows
  const from = MC.addMonthsToKey(today.slice(0, 7), -3) + '-01', to = today.slice(0, 7) + '-01'
  const food = rows ? Math.round(rows.filter((r) => MC.isReal(r) && r.day >= from && r.day < to && r.amount < 0 && FOOD.test(r.category)).reduce((a, r) => a - r.amount, 0) / 3) : 0
  const debts = d.debts.filter((x) => x.status === 'active').map((x) => ({ x, left: MC.debtView(x, d.transactions).remaining })).filter((x) => x.left > 0)
  return (memo = { d, at, food, wait: !s.statement, noFood: s.noRows, salary: st.salaryFrom || {}, skips: st.skips || {}, carry: st.carryover || {}, dismissed: new Set(Object.values(st.skips || {}).flat()), debts, now: Math.round(debts.reduce((a, x) => a + x.left, 0)), sim: { bal: debts.map((x) => x.left), key: MC.addMonthsToKey(at, -1), by: {} } })
}
const itemsOf = (L, k) => { const c = MC.cycleForKey(k), skip = new Set(L.skips[k] || []); return MC.cycleChecklist(L.d.recurring, L.d.planned, L.d.debts, L.d.transactions, c, 0, L.dismissed).items.filter((i) => !skip.has(i.id) && i.source !== 'unreasonable') }
/* the debt after a month: walked forward from today's balances with each payment and its interest; back from the payments made */
function debtAt(k) {
  const L = ledger(), S = L.sim, off = (q, x) => (L.skips[q] || []).includes('debt:' + x.id)
  if (k < L.at) {
    const end = MC.iso(MC.cycleForKey(k).end), pay = itemsOf(L, k).filter((i) => i.kind === 'debt_payment' && i.paid).reduce((a, i) => a + Number(i.amount), 0)
    const tx = L.d.transactions.filter((t) => t.kind === 'debt_payment'), owed = L.d.debts.reduce((a, x) => {
      const mine = tx.filter((t) => t.debt_id === x.id); if (x.status !== 'active' && !mine.some((t) => t.occurred_on >= end)) return a
      return a + Math.max(0, Number(x.principal_start) - mine.filter((t) => t.occurred_on >= x.start_on && t.occurred_on < end).reduce((n, t) => n + Number(t.amount), 0))
    }, 0)
    return { pay, int: 0, owed: Math.round(owed) }
  }
  while (S.key < k) {
    S.key = MC.addMonthsToKey(S.key, 1)
    const paid = new Set(S.key === L.at ? itemsOf(L, S.key).filter((i) => i.kind === 'debt_payment' && i.paid).map((i) => i.debtId) : [])
    let pay = 0, int = 0
    L.debts.forEach(({ x }, i) => {
      if (S.bal[i] <= 0) return
      if (paid.has(x.id)) { pay += Number(x.monthly_payment); return }
      const up = x.monthly_payment > 0 ? S.bal[i] * (Number(x.interest_rate) || 0) / 1200 : 0, p = off(S.key, x) ? 0 : Math.min(Number(x.monthly_payment) || 0, S.bal[i] + up)
      pay += p; int += up; S.bal[i] = Math.max(0, S.bal[i] + up - p)
    })
    S.by[S.key] = { pay: Math.round(pay), int: Math.round(int), owed: Math.round(S.bal.reduce((a, b) => a + b, 0)) }
  }
  return S.by[k]
}
/* a salary counts from the month it was typed in, so a finished month never changes */
const salaryAt = (k) => { const s = ledger().salary, f = Object.keys(s).filter((x) => x <= k).sort().pop(); return f ? Number(s[f]) || 0 : 0 }
function calc(m) {
  const k = key(m), L = ledger(), all = itemsOf(L, k), sum = (l) => l.reduce((a, x) => a + Number(x.amount), 0)
  const inc = MC.resolveCycleIncome(MC.cycleForKey(k), L.d.cycleIncome).entries.map((e) => ({ id: e.id, t: String(e.label || '').trim() || 'Salary', a: Number(e.expected_income) || 0, sal: isSal(e) }))
  const own = all.filter((i) => i.source === 'adhoc' && (!i.overdue || k === L.at))
  const minus = own.filter((i) => i.kind !== 'income').map((i) => ({ id: i.id, t: i.name, a: Number(i.amount), paid: i.paid }))
  const sal = inc.some((e) => e.sal) ? 0 : salaryAt(k), left0 = Number(L.carry[k]) || 0
  const bills = sum(all.filter((i) => i.source === 'fixed' && i.kind !== 'debt_payment')), debt = debtAt(k).pay
  const inn = sal + left0 + inc.reduce((a, x) => a + x.a, 0), out = bills + debt + L.food + minus.reduce((a, x) => a + x.a, 0)
  return { sal, plus: inc, minus, bills, debt, carry: left0, noSal: !sal && !inc.some((e) => e.sal), bare: !inn, inn, out, left: inn - out }
}
const CAT = { salary: ['#8fe07a', '<rect x="3.5" y="7" width="17" height="12" rx="2.5"/><path d="M9 7V5.5h6V7M3.5 12h17"/>'], plus: ['#8fe07a', '<path d="M12 5v14M5 12h14"/>'], bills: ['#ffc857', '<path d="M6 3.5h12v17l-3-2-3 2-3-2-3 2zM9 8.5h6M9 12.5h6"/>'], debt: ['#ff8a9e', '<path d="M4 7l6 6 3.5-3.5L20 16M20 11v5h-5"/>'], food: ['#5fd6c4', '<path d="M4 5h2.5l2 10h9l2-7.5H7.3"/><circle cx="10" cy="19" r="1.3"/><circle cx="16.5" cy="19" r="1.3"/>'], cost: ['#c4a5ff', '<path d="M5 12h14"/>'] }
const mrow = (c, l, n, x = '', tip = '') => `<div class="qmw"${tip ? ` title="${tip}"` : ''} style="--c:${CAT[c][0]}"><i><svg viewBox="0 0 24 24" aria-hidden="true">${CAT[c][1]}</svg></i><span>${esc(l)}</span><b class="num">${n == null ? '?' : nf(n)}</b>${x}</div>`
/* the ring is everything the month costs; what comes in fills it */
function dial(c) {
  const parts = [c.sal + Math.max(0, c.carry), ...c.plus.map((x) => x.a)].filter((n) => n > 0), whole = Math.max(c.inn, c.out, 1); let at = 0
  const arcs = parts.map((n, i) => { const w = n / whole * 100, gap = parts.length > 1 ? 1 : 0, a = `<circle class="v${i % 2 ? ' alt' : ''}" cx="100" cy="100" r="84" pathLength="100" stroke-dasharray="${Math.max(.1, w - gap).toFixed(2)} 100" stroke-dashoffset="${(-at).toFixed(2)}"/>`; at += w; return a }).join('')
  const ok = c.left >= 0, bare = c.bare
  return `<div class="qdl${ok ? ' won' : ''}" role="img" aria-label="${kc(c.inn)} of ${kc(c.out)} covered"><svg viewBox="0 0 200 200" aria-hidden="true"><circle cx="100" cy="100" r="84"/>${arcs}</svg><div><b class="cond num">${nf(bare ? c.out : c.left)}</b><span>${bare ? 'Kč goes out' : ok ? 'Kč left over' : 'Kč to find'}</span></div></div>`
}
function moneyCol(m, i) {
  const c = calc(m), L = ledger(), rm = (w, x) => `<button class="ibs press" data-act="${A('rm')}" data-v="${w}|${x.id}" aria-label="Remove ${esc(x.t)}">${I('x', 14)}</button>`
  return `<section class="card g qcol mny" data-k="qc-${m}" aria-label="${mn(m)}" style="--i:${i + 1};--mc:${hue(m)};--gc:${tint(m)}">${headOf(m)}
<div class="qdw">${dial(c)}</div>
<div class="qgs"><div class="qhd"><h3>Comes in</h3><span class="num">${kc(c.inn)}</span></div>${formIf('sal', m) || (c.sal ? mrow('salary', 'Salary', c.sal, `<button class="ibs press" data-act="${A('add')}" data-v="sal|${m}" aria-label="Change the salary">${I('dots', 16)}</button>`) : c.noSal ? addR('sal', m, 'Add your salary') : '')}${c.carry ? mrow(c.carry > 0 ? 'plus' : 'cost', 'Carried over', c.carry) : ''}${c.plus.map((x) => mrow(x.sal ? 'salary' : 'plus', x.t, x.a, rm('in', x))).join('')}${addR('in', m, 'Income')}</div>
<div class="qts"><div class="qhd"><h3>Goes out</h3><span class="num">${kc(c.out)}</span></div>${mrow('bills', 'Bills', c.bills)}${L.food || !L.wait ? mrow('food', L.noFood ? 'Food and transport, statement not loaded' : 'Food and transport, average', L.noFood ? null : L.food, '', 'Average of the last three full months') : mrow('food', 'Food and transport, loading', null)}${mrow('debt', 'Debt payments', c.debt)}${c.minus.map((x) => mrow('cost', x.t, x.a, x.paid ? '' : rm('out', x))).join('')}${addR('out', m, 'Cost')}</div></section>`
}
/* the whole period first: what is missing, and what happens to the debt */
/* the headline is everything that comes in minus everything that goes out; a month with no income yet is named beside it */
function sumBar(ms) {
  const at = (m) => debtAt(key(m)).owed, z = at(ms[ms.length - 1]), sg = (n) => (n < 0 ? '\u2212' : '+') + nf(n)
  const by = ms.length > 6 ? [0, 1, 2, 3].map((q) => [`Q${q + 1}`, at(q * 3 + 2) - at(q * 3 - 1), ['#fff', '#d9d4cf', '#b9b3ad', '#99938d'][q]]) : ms.map((m) => [sh(m), at(m) - at(m - 1), hue(m)])
  const int = ms.reduce((n, m) => n + debtAt(key(m)).int, 0), cs = ms.map((m) => [m, calc(m)]), has = cs.filter(([, c]) => !c.bare), none = cs.filter(([, c]) => c.bare), net = cs.reduce((n, [, c]) => n + c.left, 0), name = String(title()).replace(/ \d{4}$/, ''), all = cs.reduce((n, [, c]) => n + c.out, 0)
  const miss = !none.length ? '' : !has.length ? '. Add your salary to see what is left.' : `. No income yet in ${none.length > 3 ? `${none.length} months` : none.map(([m]) => sh(m)).join(', ')}.`
  const left = !has.length ? `<p class="num"><b class="cond">${nf(all)}</b><span>Kč goes out in ${name}${miss}</span></p>` : net < 0 ? `<p class="num"><b class="cond">${nf(-net)}</b><span>Kč to find in ${name}${miss}</span></p>` : `<p class="num"><b class="cond">${nf(net)}</b><span>Kč left over in ${name}${miss}</span></p>`
  const cells = cs.map(([m, c]) => `<i style="--mc:${hue(m)}" title="${mn(m)}: ${kc(c.inn)} of ${kc(c.out)}"><i style="width:${part(c.inn, c.out)}%"></i></i>`).join('')
  const keys = ms.length > 3 ? '' : cs.map(([m, c]) => `<span style="--mc:${hue(m)}"><i></i>${sh(m)}<b>${c.bare ? `${nf(c.out)} goes out` : sg(c.left)}</b></span>`).join('')
  return `<div class="qsm" data-k="qsm"><section class="card g qdb">${left}<div class="qdr cv">${cells}</div>${keys ? `<div class="qdk num">${keys}</div>` : ''}</section><section class="card g qdb"><p class="num"><b class="cond">${nf(z)}</b><span>Kč of debt left after ${mn(ms[ms.length - 1])}</span></p><div class="qdr"><i class="rest" style="flex-grow:${Math.max(1, z)}"></i>${by.map(([, n, h]) => `<i style="flex-grow:${Math.max(0, -n)};--mc:${h}"></i>`).join('')}</div>${ms.length > 3 && ms.length < 7 ? '' : `<div class="qdk num">${by.map(([l, n, h]) => `<span style="--mc:${h}"><i></i>${l}<b>${n ? sg(n) : '0'}</b></span>`).join('')}${int ? `<span style="--mc:transparent" class="int">Interest<b>${nf(int)}</b></span>` : ''}</div>`}</section></div>`
}

/* ---------- the page ---------- */
/* goals set for the whole quarter or half year on Habits & Goals: shown here, made there */
function wide(tf, k, label) {
  const gs = goalsOf(tf, k); if (!gs.length) return ''
  return `<section class="card g qwd" data-k="qwd-${k}" style="--mc:#fff"><div class="qhd"><h3>${label}</h3><span class="num">${gs.filter(won).length} of ${gs.length}</span></div><div class="qwg">${gs.map((g) => goalItem(g, null)).join('')}</div></section>`
}
const note = (t, x = '') => `<div class="in qp"><section class="card g qnt"><p>${t}</p>${x}</section></div>`
let seen = ''
function tPage() {
  memo = null
  if (!core.ready) return note('Loading')
  if (!Q.v) start()
  YEAR = Q.y
  const at = Q.v + Q.y + Q.money; if (seen && seen !== at) requestAnimationFrame(() => { const e = document.querySelector('main'); if (e) e.scrollTop = 0 })
  seen = at; setTimeout(feeds, 0)
  if (Q.money) { const L = ledger(); if (!L.d) return L.err ? note(`Money could not be loaded: ${esc(L.err)}`, `<button class="pill w press" data-act="${A('retry')}">Try again</button>`) : note('Loading your money') }
  const ms = range(), t = trayOn()
  const qs = []; for (let k = 0; k < ms.length; k += 3) qs.push(ms.slice(k, k + 3))
  const body = Q.v === 'y' ? `<div class="qblk">${yearLine()}<div class="qgr yr">${[0, 1, 2, 3].map(yearCol).join('')}</div></div>` : qs.map((x) => `<div class="qblk" data-k="qb-${x[0]}">${qs.length > 1 ? `<h2 class="qbn">Q${x[0] / 3 + 1}</h2>` : ''}${line(x)}<div class="qgr${Q.money ? ' qmn' : ''}">${x.map((m, i) => (Q.money ? moneyCol : monthCol)(m, i)).join('')}</div>${Q.money ? '' : wide('quarter', `${YEAR}-Q${x[0] / 3 + 1}`, 'For the whole quarter')}</div>`).join('') + (Q.money || ms.length !== 6 ? '' : wide('half', `${YEAR}-H${ms[0] ? 2 : 1}`, 'For the whole half year'))
  return `<div class="in qp"><div class="qwr${t ? ' tr1' : ''}">${t ? tray() : ''}<div class="qbs">${Q.money ? sumBar(ms) : ''}${body}</div></div></div>`
}
/* an empty stretch opens with his To do next to it, so there is something to plan with */
const trayOn = () => !Q.money && (Q.tray == null ? Q.v !== 'y' && !range().some((m) => goalsIn(m).length || tasksIn(m).length) && waiting().length > 0 : Q.tray)
const seg = (cls, label, l, act, now) => `<div class="seg g ${cls}" data-seg role="group" aria-label="${label}">${l.map(([k, n]) => `<button class="press" data-act="${A(act)}" data-v="${k}" aria-pressed="${now === k}">${n}</button>`).join('')}<i class="lens g"></i></div>`
function slot() {
  if (!core.ready) return ''
  if (!Q.v) start()
  const nav = (d, l) => `<button class="ibs press" data-act="${A('step')}" data-v="${d}" aria-label="${l}">${I(d < 0 ? 'prev' : 'next', 20)}</button>`, on = trayOn()
  return `<div class="qnv">${nav(-1, 'Earlier')}${seg('qseg', 'Period', [['q1', 'Q1'], ['q2', 'Q2'], ['q3', 'Q3'], ['q4', 'Q4'], ['h1', 'H1'], ['h2', 'H2'], ['y', 'Year']], 'view', Q.v)}${nav(1, 'Later')}</div>` + seg('qsw', 'What to show', [['work', 'Work'], ['money', 'Money']], 'mode', Q.money ? 'money' : 'work') + (Q.money ? '' : `<button class="${on ? 'g' : 'pill w'} press qtb" data-act="${A('tray')}" aria-expanded="${on}"><i>Add from </i>To do</button>`)
}
const title = () => (Q.v ? `${VN[Q.v] ? VN[Q.v] + ' ' : ''}${Q.y}` : 'Quarter')
/* the place he left it, for the rest of that day */
function start() {
  let s = {}; try { s = JSON.parse(localStorage.getItem(KEY) || '{}') || {} } catch {}
  Q = { ...Q, moved: s.moved || {}, ...opening(), on: core.today() }
  if (s.on === Q.on && VIEWS[s.v] && s.y) Object.assign(Q, { v: s.v, y: +s.y, money: !!s.money, tray: s.tray == null ? null : !!s.tray })
  YEAR = Q.y
}

/* ---------- goals that count themselves ---------- */
/* the number a feed has reached in the goal's period; n is null while it is not known */
function countOf(feed, tf, k) {
  const r = core.M.ops_goals.goalPeriodRange(tf, k), inR = (d) => d >= r.from && d <= r.to
  if (r.from > core.today()) return { n: 0, at: Date.now() }
  if (feed === 'outreach') {
    const { rows, at } = prospectStore.get()
    if (!rows || (core.live && !rows.length)) return { n: null, at: 0 }
    return { n: rows.filter((p) => { const f = p.touches.map((t) => t.day).filter(Boolean).sort()[0]; return f && inR(f) }).length, at }
  }
  const { days: by, at } = floorStore.get(r.from)
  return { n: by ? Object.keys(by).filter(inR).reduce((a, d) => a + by[d], 0) : null, at }
}
/* Writes the counted number into the goal when it changed, only from a reading under two minutes old: two devices holding
   different copies would otherwise take turns. Older readings are fetched again, at most every five minutes. A month
   closed up to two weeks ago is corrected. Never held offline: a later replay would put an old number back. */
let feeding = false, asked = 0
async function feeds() {
  if (feeding || !core.ready || core.pending || document.hidden) return
  const t = Date.now(), out = [], today = core.today(), old = {}
  for (const g of arr('goals')) {
    const f = fedBy(g); if (!f || !g.periodKey || !g.timeframe) continue
    if (g.closed && t - Date.parse(g.closed.on + 'T12:00:00Z') > 14 * 864e5) continue
    const from = core.M.ops_goals.goalPeriodRange(g.timeframe, g.periodKey).from; if (from > today) continue
    const { n, at } = countOf(f, g.timeframe, g.periodKey), had = g.closed ? g.closed.final : g.current
    if (n == null || t - at > 12e4) { if (t - at > 3e5) old[f] = !old[f] || from < old[f] ? from : old[f]; continue }
    if (n !== had) out.push({ id: g.id, feed: f, period_key: g.periodKey, n })
  }
  if (Object.keys(old).length && t - asked > 3e5) {
    asked = t
    Promise.all([old.outreach && prospectStore.reload(), old.floors && floorStore.reload(old.floors)]).then(() => feeds()).catch(() => {})
  }
  if (!out.length) return
  feeding = true
  try { await core.op('sync_goal_counts', { counts: out }, { server: true, hold: false }) } finally { setTimeout(() => { feeding = false }, 3000) }
}

/* ---------- changes: all through the same operations the rest of the app uses ---------- */
let flash = null, ft = 0
const lit = (id) => { flash = id; clearTimeout(ft); ft = setTimeout(() => { flash = null; C.render() }, 2600) }
const counted = (n) => (n == null ? {} : { count: n })
const op = async (n, a) => { const r = await core.op(n, a); return !!(r && r.ok) }
function undo(msg, fn) {
  C.toast(msg)
  const e = document.getElementById('toast'); if (!e) return
  e.querySelector('.tundo')?.remove()
  const b = document.createElement('button'); b.className = 'tundo'; b.textContent = 'Undo'
  b.onclick = async () => { b.remove(); await fn(); draw() }
  e.appendChild(b); e.classList.add('act', 'on')
  const T = setInterval(() => { if (b.isConnected) e.classList.add('act', 'on') }, 200)
  setTimeout(() => { clearInterval(T); if (b.isConnected) { b.remove(); e.classList.remove('act', 'on') } }, 8000)
}
async function put(id, m) {
  const t = task(id); if (!t) return false
  if (monthOf(t) !== m && !(await op('commit_task', { id, horizon: 'monthly', period_key: key(m) }))) return false
  lit(id); return true
}
async function takeOff(id) { const t = task(id); if (!t || !t.horizon) return; if (await op('commit_task', { id, horizon: null })) C.toast(`${cut(t.title)} is back in To do without a month`) }
async function newTask(s, m) {
  const { t, p } = tags(s); if (!t) return
  const k = key(m), was = new Set(arr('tasks').map((x) => x.id)) // the year on screen can change while this is saved
  if (!(await op('add_tasks', { items: [{ title: t, space: p ? p.space : 'personal', ...(p ? { project: core.M.tagOf(p) } : {}), horizon: 'monthly', period_key: k }] }))) return
  const n = arr('tasks').find((x) => !was.has(x.id) && x.title === t); if (n) lit(n.id)
  C.toast(`Added to ${mn(m)} and To do${p ? ' in ' + p.name : ''}`)
}
async function newGoal(s, m) {
  const { t, p } = tags(s); if (!t) return false
  const g0 = target(t), v = g0 ? src || guess(t, g0.n) : 'tick', g = v === 'tick' ? null : g0, h = habits().find((x) => x.id === v), k = key(m), space = h ? h.space : p ? p.space : 'personal'
  if (g && (v === 'outreach' || v === 'floors')) { const y = await op('add_fed_goal', { name: t, target: g.n, feed: v, period_key: k, space }); if (y) { asked = 0; setTimeout(feeds, 1200) } return y }
  const off = p && core.M.tagOf(p) === 'offplate'
  return op('add_goal', { name: t, timeframe: 'monthly', period_key: k, category: off ? 'offplate' : h ? 'health' : p && p.space === 'work' ? 'work' : 'life', space, target: g ? g.n : 1, ...(h ? { habit: h.id } : { unit: g ? g.unit : 'goal' }) })
}
/* answers with the id it has there: a goal of a finished month stays as it ended and a new one starts */
async function moveGoal(id, m, quiet) {
  const g = goal(id); if (!g || gMonth(g) === m) return
  const copy = `g-q${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`, closed = !!g.closed || isPast(gMonth(g))
  if (!(await op('move_goal', { id, period_key: key(m), copy_id: copy }))) return
  const n = closed ? copy : id; lit(n)
  if (!quiet) C.toast(closed ? `${cut(g.name)} starts again in ${mn(m)}` : `${cut(g.name)} moved to ${mn(m)}`)
  return n
}
const local = () => 'demo' + Math.random().toString(36).slice(2)
const MT = { in: ['compass_cycle_income', 'cycleIncome'], out: ['compass_planned', 'planned'] }
const insRow = (w, row, msg) => { const id = local(); return moneyStore.write({ t: 'ins', table: MT[w][0], row }, () => ledger().d[MT[w][1]].push({ id, ...row }), msg) }
async function addMoney(w, m, t, a) {
  const c = MC.cycleForKey(key(m)), s = MC.iso(c.start), was = calc(m).left, end = `${key(m)}-${last(m)}`
  const row = w === 'in' ? { label: t, expected_income: a, cycle_start: s } : { name: t, amount: a, kind: 'expense', priority: 'mandatory', due_on: [[end, core.today()].sort()[1], MC.addDays(MC.iso(c.end), -1)].sort()[0], cycle_start: s }
  if (!(await insRow(w, row, w === 'in' ? 'Income saved in Money' : 'Cost saved in Money'))) return false
  memo = null; covered(m, was); return true
}
async function rmMoney(w, id) {
  const l = ledger().d[MT[w][1]], x = l.find((q) => q.id === id); if (!x) return
  const { id: _, user_id: _u, created_at: _c, updated_at: _d, ...row } = x
  if (await moneyStore.write({ t: 'del', table: MT[w][0], id }, () => { const L = ledger().d; L[MT[w][1]] = L[MT[w][1]].filter((q) => q.id !== id) })) undo(`${cut(x.label || x.name || 'Salary')} removed`, () => insRow(w, row))
}
const wipe = () => { txt = ''; const e = document.getElementById('qT'); if (e) e.value = '' }
/* finishing something should feel like it: the bead pops, colour flies from it, a whole month gets a bigger one */
function burst(sel, color, n) {
  if (matchMedia('(prefers-reduced-motion:reduce)').matches) return
  setTimeout(() => {
    const e = document.querySelector(sel); if (!e) return
    const b = e.getBoundingClientRect(), x = b.left + b.width / 2, y = b.top + b.height / 2
    for (let i = 0; i < n; i++) {
      const d = document.createElement('i'), a = Math.PI * 2 * (i / n) + Math.random() * .5, r = (n > 20 ? 110 : 52) * (.6 + Math.random() * .7), z = 5 + Math.random() * 5
      d.className = 'qpt2'; Object.assign(d.style, { left: x - z / 2 + 'px', top: y - z / 2 + 'px', width: z + 'px', height: z * (i % 3 ? 1 : .45) + 'px', background: i % 4 ? color : '#fff' }); document.body.appendChild(d)
      d.animate([{ transform: 'none', opacity: 1 }, { transform: `translate(${Math.cos(a) * r}px,${Math.sin(a) * r}px) rotate(${a * 90}deg)`, opacity: 1, offset: .6 }, { transform: `translate(${Math.cos(a) * r * 1.12}px,${Math.sin(a) * r * 1.12 + 34}px) rotate(${a * 160}deg)`, opacity: 0 }], { duration: 850 + Math.random() * 350, easing: 'cubic-bezier(.16,1,.3,1)' }).finished.then(() => d.remove())
    }
    e.animate([{ scale: 1 }, { scale: 1.45 }, { scale: 1 }], { duration: 420, easing: 'cubic-bezier(.3,1.3,.5,1)' })
  }, 60)
}
const covered = (m, was) => { if (was < 0 && calc(m).left >= 0) { burst(`[data-k="qnd-${m}"]`, hue(m), 34); C.toast(`${mn(m)} is covered`) } }
function cheer(id) {
  const g = goal(id); if (!g || !won(g)) return
  const m = gMonth(g); if (m == null) return burst(`[data-k="qg-${id}"] .qgh`, '#fff', 14)
  const all = goalsIn(m), q = [0, 1, 2].map((k) => Math.floor(m / 3) * 3 + k).flatMap(goalsIn)
  burst(`[data-k="qbd-${id}"]`, hue(m), 14)
  if (q.every(won)) { burst('.qend .qrg', '#fff', 44); C.toast(`Every goal of Q${Math.floor(mod(m, 12) / 3) + 1} is reached`) }
  else if (all.every(won)) { burst(`[data-k="qnd-${m}"]`, hue(m), 34); C.toast(`All of ${mn(m)} is reached`) }
}
const focus = (id) => setTimeout(() => { const e = document.getElementById(id); if (e) { e.focus(); e.setSelectionRange && e.setSelectionRange(e.value.length, e.value.length) } }, 40)

async function act(a, v) {
  const [x, y] = String(v || '').split('|')
  if (a !== 'src' && a !== 'srco') srcO = null
  if (a === 'view') { Q.v = v; Q.tray = null; add = open = amtG = null }
  else if (a === 'step') {
    const c = Q.v[0], n = c === 'q' ? 4 : c === 'h' ? 2 : 1, z = Q.y * n + (n > 1 ? +Q.v[1] - 1 : 0) + +v
    Q.y = Math.floor(z / n); if (n > 1) Q.v = c + (mod(z, n) + 1); Q.tray = null; add = open = amtG = null
  }
  else if (a === 'mode') { Q.money = v === 'money'; add = open = amtG = null }
  else if (a === 'retry') moneyStore.retry()
  else if (a === 'tray') { Q.tray = !trayOn(); tq = '' }
  else if (a === 'open') open = open === v || open === 'x:' + x.slice(2) ? null : v
  else if (a === 'add') { add = { k: x, m: +y }; txt = amt = ''; src = null; open = amtG = null; if (x === 'sal') amt = String(salaryAt(key(+y)) || ''); focus(x === 'sal' ? 'qA' : 'qT') }
  else if (a === 'cancel') add = null
  else if (a === 'ren') { ren = v; open = null; focus('qR') }
  else if (a === 'amt') { amtG = v; amtV = ''; open = null; focus('qG') }
  else if (a === 'srco') srcO = srcO === v ? null : v
  else if (a === 'src') {
    srcO = null
    if (x === 'new') { src = y; focus('qT') }
    else { const g = goal(x), f = y === 'outreach' || y === 'floors'; if (g && y !== srcOf(g) && (await op('set_goal_source', { id: x, source: y, ...(f ? counted(countOf(y, g.timeframe, g.periodKey).n) : {}) }))) C.toast(y === 'hand' ? `${cut(g.name)} is counted by hand` : `${cut(g.name)} counts from ${srcName(y)}`) }
  }
  else if (a === 'pickm') pickM = pickM === v ? null : v
  else if (a === 'pull') { const { m } = add; wipe(); if (await put(x, m)) C.toast(`${cut(task(x).title)} is in ${mn(m)}`); focus('qT') }
  else if (a === 'move') { const t = task(x); open = pickM = null; if (t && (await put(x, +y))) C.toast(`${cut(t.title)} is in ${mn(+y)}`) }
  else if (a === 'off') { open = null; await takeOff(x) }
  else if (a === 'done') { const t = task(x); if (t) await op(t.done ? 'reopen_task' : 'complete_task', { id: x }) }
  else if (a === 'bump') { await op('set_goal_progress', { id: x, by: +y }); if (+y > 0) { draw(); cheer(x) } }
  else if (a === 'reach') { const g = goal(x); await op('set_goal_progress', { id: x, set: g.current ? 0 : 1 }); draw(); cheer(x) }
  else if (a === 'see') { const e = document.querySelector(`[data-k="qg-${v}"]`); if (e) { lit(v); e.scrollIntoView({ block: 'nearest', behavior: 'smooth' }) } }
  else if (a === 'roll') {
    const m = +v, to = Math.max(m + 1, nowM()), from = key(m), ts = tasksIn(m).filter((q) => !q.done).map((t) => t.id), gs = []
    for (const id of ts) await op('commit_task', { id, horizon: 'monthly', period_key: key(to) })
    for (const g of goalsIn(m).filter((q) => !won(q) && !carried(q, to))) { const n = await moveGoal(g.id, to, true); if (n) gs.push([n, n !== g.id]) }
    Q.moved = { ...Q.moved, [from]: ts.length + gs.length }; keep(); flash = null
    /* an open goal of a month that is over cannot go back into it, it would be closed there at once */
    undo(`${ts.length + gs.length} moved to ${mny(to)}`, async () => { for (const id of ts) await op('commit_task', { id, horizon: 'monthly', period_key: from }); for (const [id, copy] of gs) if (copy) await op('delete_goal', { id }); delete Q.moved[from] })
  }
  else if (a === 'gmove') { open = null; await moveGoal(x, +y) }
  else if (a === 'tdel') { if (open !== 'x:' + x) open = 'x:' + x; else { open = null; const t = structuredClone(task(x)); if (await op('delete_task', { id: x })) undo(`Deleted ${cut(t.title)}`, () => op('restore_task', { task: t })) } }
  else if (a === 'gdel') { if (open !== 'x:' + x) open = 'x:' + x; else { open = null; const g = goal(x); if (await op('delete_goal', { id: x })) C.toast(`Deleted ${cut(g.name)}`) } }
  else if (a === 'todo') { const t = task(x); C.S.tq = t.title; keep(); C.S.p = 'plan' }
  else if (a === 'proj') { keep(); C.S.p = 'projects' }
  else if (a === 'goals') { const g = goal(x), n = core.today(); if (g && g.timeframe === 'monthly') C.S.gl_off = { ...(C.S.gl_off || {}), monthly: (+g.periodKey.slice(0, 4) - +n.slice(0, 4)) * 12 + +g.periodKey.slice(5) - +n.slice(5, 7) }; C.S.hf = 'goals'; keep(); C.S.p = 'habits' }
  else if (a === 'inv') { const i = unpaidInvoices().find((q) => q.id === y); if (i && !busy) { busy = true; try { if (await addMoney('in', +x, `${i.client} ${i.number}`.trim(), Math.round(i.total))) add = null } finally { busy = false } } }
  else if (a === 'rm') await rmMoney(x, y)
  draw()
}
const amount = (s) => { const w = String(s || '').replace(/[\s\u00a0]|kč/gi, ''), t = /^[+-]?\d{1,3}([.,]\d{3})+$/.test(w) ? w.replace(/[.,]/g, '') : w.replace(',', '.'), n = parseFloat(t); return Number.isFinite(n) ? Math.round(n * (/k$/i.test(t) ? 1000 : 1) * 100) / 100 : 0 }
const bad = (id) => { focus(id); const e = document.getElementById(id); e?.parentElement.classList.add('bad'); e?.addEventListener('input', () => e.parentElement.classList.remove('bad'), { once: true }) }
let busy = false
async function submit(m) {
  const k = add.k; let s = txt.trim(); if (busy) return
  if (!s && k !== 'sal') { focus('qT'); return }
  busy = true
  try {
    if (k === 'task') { wipe(); await newTask(s, m); focus('qT') }
    else if (k === 'goal') { if (await newGoal(s, m)) { C.toast(`Added to ${mn(m)} and Habits & Goals`); add = null; txt = '' } }
    else {
      if ((k === 'in' || k === 'out') && !amt.trim()) { const h = s.match(/^(.*\S)\s+(\d[\d\s.,]*k?)\s*(kč)?$/i); if (h && (h[3] || /k$/i.test(h[2]) || (amount(h[2]) >= 100 && !/^(19|20)\d\d$/.test(h[2].trim())))) { s = h[1]; amt = h[2] } }
      const n = Math.round(Math.abs(amount(amt)))
      if (k === 'sal') {
        if (!n && !/^\s*0/.test(amt)) return bad('qA')
        const from = { ...ledger().salary, [key(m)]: n }
        if (await moneyStore.write({ t: 'settings', patch: { salaryFrom: from } }, () => { const p = ledger().d.profile; p.settings = { ...p.settings, salaryFrom: from } }, 'Salary saved')) { add = null; amt = '' }
      } else if (!n) { C.toast('Add the amount in Kč'); return bad('qA') }
      else if (await addMoney(k, m, s, n)) { txt = amt = ''; add = null }
    }
  } finally { busy = false }
  draw()
}
async function submitAmount(id) {
  const n = amount(amtV); if (!n) return bad('qG')
  if (busy) return
  busy = true
  try { if (await op('log_goal_amount', { id, amount: n })) { amtG = null; amtV = '' } } finally { busy = false }
  draw(); if (n > 0) cheer(id)
}
/* plan.js hands over drops on a month (mo:0); the dragged row is a task or a goal */
globalThis.__mcQuarterDrop = async (id, d) => {
  const v = d.slice(3), g = goal(id), t = task(id)
  if (v !== 'x' && isPast(+v)) { if ((g ? gMonth(g) : t && monthOf(t)) !== +v) C.toast(`${mn(+v)} is over`) }
  else if (g) { if (v !== 'x') await moveGoal(id, +v) }
  else if (t && v === 'x') { if (monthOf(t) != null) await takeOff(id) }
  else if (t && monthOf(t) !== +v && (await put(id, +v))) C.toast(`${cut(t.title)} is in ${mn(+v)}`)
  draw()
}
/* the month tag other pages show on a task */
globalThis.__mcMonthTag = (t) => (t && t.horizon === 'monthly' && t.horizonKey ? `<span class="qmt">${MON[+t.horizonKey.slice(5) - 1]}</span>` : '')

function wire() {
  document.addEventListener('input', (e) => {
    const id = e.target && e.target.id
    if (id === 'qT') { txt = e.target.value; const o = document.getElementById('qOf'); if (o && add) { if (add.k === 'task') o.innerHTML = offers(); else if (add.k === 'goal') o.innerHTML = goalHint() } }
    else if (id === 'qA') amt = e.target.value
    else if (id === 'qG') amtV = e.target.value
    else if (id === 'qS') { tq = e.target.value; C.render() }
  })
  document.addEventListener('submit', async (e) => {
    const d = (e.target && e.target.dataset) || {}; if (d.qf == null && !d.qr && !d.qg) return
    e.preventDefault(); e.stopPropagation()
    if (d.qf != null) return submit(+d.qf)
    if (d.qg) return submitAmount(d.qg)
    const id = d.qr, n = e.target.querySelector('input').value.trim(), g = goal(id), t = task(id), k = target(n); ren = null
    if (n && t && n !== t.title) await op('update_task', { id, new_title: n })
    if (n && g && n !== g.name) await op('edit_goal', { id, name: n, ...(counts(g) && !stepped(g) && k && (target(g.name) || {}).n === g.target ? { target: k.n } : {}) })
    draw()
  }, true)
  document.addEventListener('click', (e) => { if (srcO && !(e.target.closest && e.target.closest('.qlb,.qsb'))) { srcO = null; C.render() } })
  document.addEventListener('keydown', (e) => { if (e.key !== 'Escape' || C.S.p !== 'quarter' || !(add || open || ren || srcO || amtG)) return; e.stopPropagation(); if (srcO) srcO = null; else add = open = ren = amtG = null; draw() }, true)
  /* counted goals stay right without opening this page: a look after start and at every sync */
  setTimeout(feeds, 6000); addEventListener('mc-sync', () => setTimeout(feeds, 1500))
}

/* ---------- demo rows (invented), only for a browser that is not signed in ---------- */
function seed(b) {
  if (b.goals.some((g) => String(g.id).startsWith('qd-'))) return
  const { v, y } = opening(), a = (+v[1] - 1) * 3, k = (i) => `${y}-${String(a + i + 1).padStart(2, '0')}`
  const G = (id, i, name, target, unit, x = {}) => ({ id: 'qd-g' + id, space: 'personal', name, current: 0, target, unit, note: '', timeframe: 'monthly', category: 'life', periodKey: k(i), createdAt: core.today(), ...x })
  b.goals.push(G(1, 0, 'Reach out to 20 prospects', 20, 'prospects', { category: 'offplate', feed: 'outreach' }), G(2, 0, 'Redesign the studio website', 1, 'goal'), G(3, 0, 'Climb 200 floors', 200, 'floors', { category: 'health', feed: 'floors' }), G(4, 1, 'Sign two new clients', 1, 'goal'), G(5, 1, 'Read 300 pages', 300, 'pages'), G(6, 2, 'Run the spring half marathon', 1, 'goal'))
  const T = (id, i, title) => ({ id: 'qd-t' + id, title, done: false, space: 'personal', list: 'backlog', horizon: 'monthly', horizonKey: k(i), addedAt: id })
  b.tasks.push(T(1, 0, 'Write the new price list'), T(2, 0, 'Book a photographer'), T(3, 0, 'Clear out the inbox'), T(4, 1, 'Prepare the workshop outline'), T(5, 1, 'Call the accountant'), T(6, 2, 'Order race shoes'), T(7, 2, 'Plan the summer holiday'))
}
export function init(ctx) {
  C = ctx; wire(); core.seed(seed)
  return { pages: { quarter: { get title() { return title() }, render: tPage, slot, side: { ws: 'life', label: 'Quarter', icon: 'quarter', at: 1 } } }, act }
}
