/* GOALS, COUNTDOWNS and Plan's THIS WEEK card, on his real data.

   V1 sources: src/goals.tsx (GoalsPage, GoalSheet, LeftBehind, PeriodTasks), src/weekgoals.tsx (WeekGoals,
   RunHabits), src/hkroom/sheets.tsx (the goal ledger), src/countdowns/*.
   Every change is a connector operation through core.op(); progress, periods and countdown maths come from
   the connector's own helpers (core.M.ops_goals, core.M.ops_countdowns), so the numbers match V1.
   UI state lives on S under gl_*. Actions are data-act="x_goals_<action>". */
import { core } from './core.js?v=240027x'

let C = null
const S = () => C.S
const esc = (s) => C.esc(s == null ? '' : String(s))
const I = (n, s) => C.I(n, s)
const A = (a) => `x_goals_${a}`

const TFS = [['weekly', 'This week', 'week'], ['monthly', 'This month', 'month'], ['quarter', 'This quarter', 'quarter'], ['half', 'Half year', 'half']]
const TF_NOW = { weekly: 'this week', monthly: 'this month', quarter: 'this quarter', half: 'this half' }
const CATS = [['money', 'Money'], ['health', 'Health'], ['life', 'Life'], ['work', 'Work'], ['offplate', 'Off-Plate'], ['habits', 'Habits']]
const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December']
const WEEK = ['Mo', 'Tu', 'We', 'Th', 'Fr', 'Sa', 'Su']
const SWATCH = ['#A3E635', '#A78BFA', '#38BDF8', '#F472B6', '#FB923C', '#2DD4BF', '#FACC15', '#F87171', '#94A3B8']
const RUN_HABIT = /^Run \/[\w-]+$/

/* ---------- small date helpers (Prague day keys, UTC arithmetic) ---------- */
const p2 = (n) => String(n).padStart(2, '0')
const at = (k) => new Date(`${k}T12:00:00Z`)
const isDay = (s) => typeof s === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(s) && at(s).toISOString().slice(0, 10) === s
const addDays = (k, n) => { const d = at(k); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10) }
const diffDays = (a, b) => Math.round((at(b) - at(a)) / 864e5)
const dShort = (k) => `${+k.slice(8)} ${MONTHS[+k.slice(5, 7) - 1].slice(0, 3)}`
const dLong = (k) => `${dShort(k)} ${k.slice(0, 4)}`
const today = () => core.today()
const fmt = (n) => { const v = Math.round((+n || 0) * 100) / 100; return v.toLocaleString('cs-CZ').replace(/\s/g, '\u00a0') }
const G = () => core.M.ops_goals
const CD = () => core.M.ops_countdowns

/* own copy of the connector's period key, used only for the demo seed (it runs before the helpers load) */
function seedKey(tf, day) {
  const [y, m, d] = day.split('-').map(Number)
  if (tf === 'weekly') {
    const t = new Date(Date.UTC(y, m - 1, d)); const dn = (t.getUTCDay() + 6) % 7; t.setUTCDate(t.getUTCDate() - dn + 3)
    const f = new Date(Date.UTC(t.getUTCFullYear(), 0, 4))
    const w = 1 + Math.round(((t - f) / 864e5 - 3 + ((f.getUTCDay() + 6) % 7)) / 7)
    return `${t.getUTCFullYear()}-W${p2(w)}`
  }
  if (tf === 'monthly') return `${y}-${p2(m)}`
  if (tf === 'quarter') return `${y}-Q${Math.floor((m - 1) / 3) + 1}`
  const md = m * 100 + d
  return md >= 815 ? `${y}-H2` : md >= 215 ? `${y}-H1` : `${y - 1}-H2`
}

/* util.ts shiftPeriodKey: weeks step by seven days, months and quarters by calendar months */
function shiftKey(tf, off) {
  const t = today(), K = G().goalPeriodKey
  if (!off || tf === 'half') return K(tf, t)
  if (tf === 'weekly') return K(tf, addDays(t, off * 7))
  const [y, m] = t.split('-').map(Number), k = y * 12 + (m - 1) + off * (tf === 'monthly' ? 1 : 3)
  return K(tf, `${Math.floor(k / 12)}-${p2((k % 12) + 1)}-01`)
}
/* util.ts periodLabel */
function periodLabel(tf, key) {
  const r = G().goalPeriodRange(tf, key)
  if (tf === 'weekly') return `${dShort(r.from)} to ${dShort(r.to)}`
  if (tf === 'monthly') { const [y, m] = key.split('-'); return `${MONTHS[+m - 1]} ${y}` }
  if (tf === 'quarter') { const [y, q] = key.split('-Q'); return `Q${q} ${y}, ${dShort(r.from)} to ${dShort(r.to)}` }
  const [y, h] = key.split('-H')
  return `${h === '1' ? 'First' : 'Second'} half of ${y}, ${dShort(r.from)} to ${dShort(r.to)}`
}
const pastLabel = (tf, key) => {
  try {
    const r = G().goalPeriodRange(tf, key)
    if (tf === 'weekly') return `week of ${dShort(r.from)}`
    if (tf === 'monthly') { const [y, m] = key.split('-'); return `${MONTHS[+m - 1]} ${y}` }
    if (tf === 'quarter') { const [y, q] = key.split('-Q'); return `Q${q} ${y}` }
    return `${dShort(r.from)} to ${dShort(r.to)}`
  } catch { return key || '' }
}
/* util.ts goalPace */
function goalPace(cur, target, tf, dailyCap) {
  if (target <= 0 || cur >= target) return cur >= target ? 'done' : 'ontrack'
  const t = today(), r = G().goalPeriodRange(tf, G().goalPeriodKey(tf, t))
  const total = diffDays(r.from, r.to) + 1, gone = diffDays(r.from, t) + 1, left = diffDays(t, r.to) + 1
  if (dailyCap && target - cur > left) return 'behind'
  const elapsed = Math.min(1, gone / total), timeLeft = Math.max(0.001, 1 - elapsed)
  return (1 - cur / target) / timeLeft < 1.5 ? 'ontrack' : 'behind'
}
const tfOf = (g) => (TFS.some((t) => t[0] === g.timeframe) ? g.timeframe : 'quarter')
const isTimeFed = (h) => !!h && ((h.auto && h.auto.from === 'focus') || (h.kind === 'measured' && h.source === 'focus'))
const arr = (b, k) => (Array.isArray(b[k]) ? b[k] : [])
function parseAmount(s) {
  const t = String(s || '').trim().toLowerCase().replace(/\s/g, '').replace(',', '.')
  const m = /^(-?\d+(?:\.\d+)?)(k)?$/.exec(t)
  return m ? parseFloat(m[1]) * (m[2] ? 1000 : 1) : null
}
const D = () => { const s = S(); if (!s.gl_d) s.gl_d = {}; return s.gl_d }
const dv = (k) => esc(D()[k] ?? '')

/* ---------- running an operation ---------- */
async function run(name, args, okText) {
  const r = await core.op(name, args)
  if (r && r.ok && okText) C.toast(okText)
  return r
}

/* V1 closes every goal whose period ended each time it opens; here once per page session, when one is due. */
let ptBusy = false // a second Enter while the first is saving made two tasks
let closedTried = '' // the day it last ran, so a page left open over New Year still closes them
/* goals the Quarter page counts (goal.feed) */
const fed = (g) => (g.habitId ? '' : { outreach: 'first contacts', floors: 'Hevy floors' }[g.feed] || '')
function closeEnded(b) {
  const t = today()
  if (closedTried === t || !core.ready) return
  const due = arr(b, 'goals').some((g) => {
    if (g.closed) return false
    const tf = tfOf(g), key = g.periodKey
    return !key || (G().validPeriodKey(tf, key) && G().periodIsPast(tf, key, t))
  })
  if (!due) return
  closedTried = t
  setTimeout(() => core.op('close_ended_goals', {}), 0)
}

/* ================= GOALS TAB ================= */
function goalsTab() {
  if (!core.ready) return `<div class="in"><section class="card g" style="padding:22px"><p class="sub">Loading</p></section></div>`
  const s = S(), b = core.blob(), goals = arr(b, 'goals'), t = today()
  closeEnded(b)
  const off = s.gl_off || (s.gl_off = {}), shut = s.gl_shut || (s.gl_shut = {})
  let i = 1
  const bands = TFS.map(([tf, label, word]) => {
    const o = tf === 'half' ? 0 : off[tf] || 0
    const key = shiftKey(tf, o)
    const inTf = goals.filter((g) => tfOf(g) === tf && (g.periodKey ?? G().goalPeriodKey(tf, t)) === key)
    const reached = inTf.filter((g) => G().goalNow(b, g, t) >= g.target).length
    const name = o === 0 ? label : `${o < 0 ? 'An earlier' : 'A coming'} ${word}`
    const isShut = !!shut[tf]
    const nav = tf === 'half' ? '' : `<span class="glb-nav"><button class="ibs press" data-act="${A('shift')}" data-v="${tf}:-1" aria-label="Earlier ${word}">${I('prev', 18)}</button>${o ? `<button class="pill m press glb-now" data-act="${A('shift')}" data-v="${tf}:0">Now</button>` : ''}<button class="ibs press" data-act="${A('shift')}" data-v="${tf}:1" aria-label="Later ${word}">${I('next', 18)}</button></span>`
    const head = `<div class="hsec-h glb-h"><button class="ibs press glb-tog" data-act="${A('band')}" data-v="${tf}" aria-expanded="${!isShut}" aria-label="${isShut ? 'Show' : 'Hide'} ${esc(label.toLowerCase())}">${I('down', 18)}</button><h2>${name}</h2><span class="sub glb-r">${esc(periodLabel(tf, key))}</span>${inTf.length ? `<span class="cnt num">${reached} of ${inTf.length} reached</span>` : ''}<span class="r">${nav}</span></div>`
    if (isShut) return `<div class="hsec glb is-shut" data-k="glb-${tf}">${head}</div>`
    const cards = inTf.map((g) => goalCard(b, g, i++, o)).join('')
    const none = `<p class="sub glb-none">${o < 0 ? 'No goals were set for this one.' : o > 0 ? 'Nothing planned here yet.' : 'Nothing set for this stretch.'}</p>`
    return `<div class="hsec glb" data-k="glb-${tf}">${head}${inTf.length ? `<div class="hcards">${cards}</div>` : none}${periodTasks(b, tf, key, i++)}</div>`
  }).join('')
  return `<div class="in glp">${leftBehind(b, i++)}${bands}${ended(b)}${s.gl_sheet ? sheet() : ''}</div>`
}

function ticksHtml(v, max) {
  const n = Math.max(1, Math.min(20, Math.round(max) || 1)), per = max / n
  return `<div class="ticks"> ${Array.from({ length: n }, (_, k) => `<i class="${(k + 1) * per <= v + per / 2 ? 'f' : ''}" style="--k:${k}"></i>`).join('')}</div>`
}

function goalCard(b, g, i, off) {
  const s = S(), t = today(), tf = tfOf(g)
  const cur = G().goalNow(b, g, t)
  const habits = arr(b, 'habits'), hab = g.habitId ? habits.find((h) => h.id === g.habitId) : null
  const ms = Array.isArray(g.milestones) ? g.milestones : []
  const msm = G().milestoneMeasured(g)
  const pct = Math.min(100, Math.round((cur / Math.max(1, g.target)) * 100))
  const st = goalPace(cur, g.target, tf, !!hab && !isTimeFed(hab))
  const label = off > 0 ? 'Planned' : g.closed ? (g.closed.final >= g.target ? 'Reached' : `Ended at ${fmt(g.closed.final)}`) : st === 'done' ? 'Reached' : st === 'behind' ? 'Needs a push' : 'On pace'
  const manual = !hab && !msm && !g.closed && !fed(g)
  const menu = s.gl_menu === g.id
  const arm = s.gl_arm === 'g:' + g.id
  const cat = CATS.find((c) => c[0] === g.category)
  const dl = g.deadline ? (isDay(g.deadline) ? `by ${dLong(g.deadline)}` : `by ${g.deadline}`) : ''
  const meta = [cat ? cat[1] : '', g.space === 'work' ? 'Work space' : '', dl].filter(Boolean)
  const menuHtml = menu ? `<div class="tr-menu gl-menu">${!g.closed ? `<button class="pill m press" data-act="${A('edit')}" data-v="${g.id}">Edit</button>` : ''}${manual ? `<button class="pill m press" data-act="${A('log')}" data-v="${g.id}">Log an amount</button>` : ''}<button class="pill press del${arm ? ' arm' : ''}" data-act="${A('del')}" data-v="${g.id}">${arm ? 'Press again to delete' : 'Delete'}</button></div>` : ''
  const msHtml = ms.length ? `<div class="gl-ms">${ms.map((m) => `<button class="prow press${m.done ? ' on' : ''}" data-act="${A('ms')}" data-v="${g.id}|${esc(m.id)}" ${g.closed ? 'disabled' : ''} aria-pressed="${!!m.done}">${C.CK}<span class="t"><span class="tl">${esc(m.label)}</span></span></button>`).join('')}</div>` : ''
  const logOpen = s.gl_log === g.id && manual
  const entries = Array.isArray(g.entries) ? [...g.entries].reverse().slice(0, 8) : []
  const logHtml = logOpen ? `<div class="gl-log"><div class="gl-logrow"><span class="pin gl-pin"><input id="gl-amt-${esc(g.id)}" data-gld="amt_${esc(g.id)}" value="${dv('amt_' + g.id)}" inputmode="decimal" autocomplete="off" placeholder="${g.unit === 'CZK' ? 'Amount, 12 500 or 12.5k' : 'Amount'}" aria-label="Amount" data-glenter="logadd" data-v="${g.id}"></span><button class="pill w press" data-act="${A('logadd')}" data-v="${g.id}">Add</button></div><span class="pin gl-pin"><input data-gld="note_${esc(g.id)}" value="${dv('note_' + g.id)}" autocomplete="off" placeholder="Note, optional: who paid, what for" aria-label="Note" data-glenter="logadd" data-v="${g.id}"></span>${entries.length ? `<div class="gl-ent">${entries.map((e) => `<div class="prow"><span class="sub num gl-ed">${dShort(e.day)}</span><span class="t"><span class="tl">${esc(e.note || '')}</span></span><b class="num">${e.v > 0 ? '+' : ''}${fmt(e.v)}</b><button class="ibs press" data-act="${A('unlog')}" data-v="${g.id}|${esc(e.id)}" aria-label="Remove this entry">${I('x', 15)}</button></div>`).join('')}</div>` : ''}</div>` : ''
  return `<section class="card g gl glc${s.gl_flash === g.id ? ' flash' : ''}" data-k="glc-${esc(g.id)}" data-goal-id="${esc(g.id)}" style="--i:${i}">
<div class="ch"><h3>${esc(g.name)}</h3><span class="x gls s-${off > 0 ? 'plan' : g.closed ? (g.closed.final >= g.target ? 'done' : 'behind') : st}">${label}</span><button class="ibs press" data-act="${A('menu')}" data-v="${g.id}" aria-expanded="${menu}" aria-label="Options for ${esc(g.name)}">${I('dots', 18)}</button></div>
${menuHtml}
<div class="big cond num">${fmt(cur)}<span class="sub glu"> of ${fmt(g.target)} ${esc(g.unit || '')}</span></div>
${ticksHtml(Math.min(cur, g.target), g.target)}
<div class="row"><span class="sub">${pct}%${fed(g) ? `, counts itself from ${fed(g)}` : hab ? `, counts itself from ${esc(hab.name)}` : g.habitId ? ', its habit is gone' : msm ? ', one per milestone' : ''}</span>${manual ? `<span class="glpm"><button class="rb g press" data-act="${A('bump')}" data-v="${g.id}|-1" ${cur <= 0 ? 'disabled' : ''} aria-label="Less">${I('minus', 16)}</button><button class="rb g press glplus" data-act="${A('bump')}" data-v="${g.id}|1" ${cur >= g.target ? 'disabled' : ''} aria-label="More">${I('plus', 16)}</button></span>` : ''}</div>
${g.why ? `<p class="gl-why">${esc(g.why)}</p>` : ''}${meta.length ? `<p class="sub gl-meta">${esc(meta.join(', '))}</p>` : ''}
${msHtml}${logHtml}</section>`
}

/* goals.tsx LeftBehind: tasks promised to a period that has ended */
function leftBehind(b, i) {
  const t = today()
  const left = arr(b, 'tasks').filter((x) => !x.done && x.horizon && x.horizonKey && TFS.some((f) => f[0] === x.horizon) && G().validPeriodKey(x.horizon, x.horizonKey) && G().periodIsPast(x.horizon, x.horizonKey, t))
  if (!left.length) return ''
  return `<section class="card g gl-lb2" data-k="gl-left" style="--i:${i}"><div class="ch"><h3>Left behind</h3><span class="cnt num">${left.length}</span></div>${left.map((x) => `<div class="prow"><span class="t"><span class="tl">${esc(x.title)}</span><span class="m">${esc(pastLabel(x.horizon, x.horizonKey))}</span></span><button class="pill m press" data-act="${A('commit')}" data-v="${x.id}|${x.horizon}|now">Move to ${TF_NOW[x.horizon]}</button><button class="pill press" data-act="${A('commit')}" data-v="${x.id}||">Take off</button></div>`).join('')}</section>`
}

/* goals.tsx PeriodTasks: the to-dos promised to the period shown */
function periodTasks(b, tf, key, i) {
  const s = S(), tasks = arr(b, 'tasks')
  const mine = tasks.filter((x) => x.horizon === tf && x.horizonKey === key)
  const list = [...mine.filter((x) => !x.done), ...mine.filter((x) => x.done)]
  const adding = s.gl_pt === tf
  const q = String(D()['pt_' + tf] || '').trim().toLowerCase()
  const offer = adding ? tasks.filter((x) => !x.done && !x.horizon && x.title && (!q || x.title.toLowerCase().includes(q))).slice(0, 6) : []
  const doneN = mine.filter((x) => x.done).length
  if (!list.length && !adding) return `<div class="gl-ptbar" data-k="glpt-${tf}"><button class="pill m press" data-act="${A('pt')}" data-v="${tf}">${I('plus', 14)}Put a task on this ${tf === 'weekly' ? 'week' : tf === 'monthly' ? 'month' : tf === 'quarter' ? 'quarter' : 'half'}</button></div>`
  return `<section class="card g gl-pt" data-k="glpt-${tf}" style="--i:${i}"><div class="ch"><h3>Tasks</h3>${mine.length ? `<span class="sub">${doneN} of ${mine.length} done</span>` : ''}<button class="ibs press x" data-act="${A('pt')}" data-v="${tf}" aria-label="${adding ? 'Close' : 'Put a task on this period'}" aria-expanded="${adding}">${I(adding ? 'x' : 'plus', 17)}</button></div>
${list.map((x) => `<div class="prow${x.done ? ' on' : ''}"><button class="gl-tck press" data-act="${A('tdone')}" data-v="${x.id}" aria-pressed="${!!x.done}" aria-label="${x.done ? 'Reopen' : 'Finish'} ${esc(x.title)}">${C.CK}</button><span class="t"><span class="tl">${esc(x.title)}</span></span><button class="pill press gl-off" data-act="${A('commit')}" data-v="${x.id}||">Take off</button></div>`).join('')}
${adding ? `<div class="gl-ptadd"><span class="pin gl-pin"><input id="gl-pt-${tf}" data-gld="pt_${tf}" data-glr="1" value="${dv('pt_' + tf)}" autocomplete="off" placeholder="Find a task, or write a new one" aria-label="Find a task, or write a new one" data-glenter="ptenter" data-v="${tf}|${key}"></span>${offer.map((x) => `<button class="prow press" data-act="${A('commit')}" data-v="${x.id}|${tf}|${key}"><span class="t"><span class="tl">${esc(x.title)}</span></span><span class="sub">${x.list === 'today' ? 'today' : 'to do'}</span></button>`).join('')}${q ? `<button class="pill m press gl-ptnew" data-act="${A('ptnew')}" data-v="${tf}|${key}">${I('plus', 14)}Add “${esc(String(D()['pt_' + tf]).trim())}” as a new task</button>` : ''}</div>` : ''}</section>`
}

/* Finished periods: the number each one finished on, and Set it again */
function ended(b) {
  const s = S()
  const past = arr(b, 'goals').filter((g) => g.closed).sort((a, c) => (a.closed.on < c.closed.on ? 1 : -1))
  if (!past.length) return ''
  const all = s.gl_allpast, shown = all ? past : past.slice(0, 8)
  return `<div class="hsec glb" data-k="gl-ended"><div class="hsec-h"><h2>Finished periods</h2><span class="cnt num">${past.length}</span></div><section class="card g gl-end"><div class="gl-endl">${shown.map((g) => {
    const tf = tfOf(g), hit = g.closed.final >= g.target, arm = s.gl_arm === 'g:' + g.id
    return `<div class="prow${s.gl_flash === g.id ? ' flash' : ''}"><span class="t"><span class="tl">${esc(g.name)}</span><span class="m">${esc(pastLabel(tf, g.periodKey))}</span></span><span class="num gl-fin${hit ? ' hit' : ''}">${fmt(g.closed.final)} of ${fmt(g.target)}</span><button class="pill m press" data-act="${A('again')}" data-v="${g.id}">Set it again</button><button class="ibs press del${arm ? ' arm' : ''}" data-act="${A('del')}" data-v="${g.id}" aria-label="${arm ? 'Press again to delete' : 'Delete ' + esc(g.name)}">${I('trash', 16)}</button></div>`
  }).join('')}</div>${past.length > 8 ? `<button class="pill m press gl-more" data-act="${A('allpast')}">${all ? 'Show fewer' : `Show all ${past.length}`}</button>` : ''}</section></div>`
}

/* ================= THE SHEETS (add/edit goal, add/edit countdown) ================= */
function pickField(id, label, value, open, body) {
  return `<div class="gl-pw" data-pick="${id}"><button type="button" class="gl-pf press" data-act="${A('pick')}" data-v="${id}" aria-haspopup="listbox" aria-expanded="${open}">${label ? `<small>${label}</small>` : ''}<span>${value}</span>${I('down', 15)}</button>${open ? body : ''}</div>`
}
function listbox(id, opts, sel) {
  return `<div class="gl-lb" role="listbox">${opts.map(([v, l, sub]) => `<button type="button" role="option" class="press" data-act="${A('set')}" data-v="${id}:${esc(v)}" aria-selected="${v === sel}"><span>${esc(l)}</span>${sub ? `<small>${esc(sub)}</small>` : ''}</button>`).join('')}</div>`
}
function dayPicker(id, value, extra) {
  const s = S(), t = today()
  const base = isDay(value) ? value : t
  const cal = s.gl_cal && s.gl_cal.id === id ? s.gl_cal : (s.gl_cal = { id, y: +base.slice(0, 4), m: +base.slice(5, 7) })
  const { y, m } = cal
  const lead = (new Date(Date.UTC(y, m - 1, 1)).getUTCDay() + 6) % 7, len = new Date(Date.UTC(y, m, 0)).getUTCDate()
  return `<div class="gl-cal" role="dialog" aria-label="Choose a day"><div class="gl-calh"><button type="button" class="ibs press" data-act="${A('cal')}" data-v="-1" aria-label="Previous month">${I('prev', 16)}</button><b>${MONTHS[m - 1]} ${y}</b><button type="button" class="ibs press" data-act="${A('cal')}" data-v="1" aria-label="Next month">${I('next', 16)}</button></div>
<div class="gl-calg">${WEEK.map((w) => `<span>${w}</span>`).join('')}${'<i></i>'.repeat(lead)}${Array.from({ length: len }, (_, i) => { const k = `${y}-${p2(m)}-${p2(i + 1)}`; return `<button type="button" class="press${k === t ? ' td' : ''}" data-act="${A('day')}" data-v="${id}:${k}" aria-pressed="${k === value}">${i + 1}</button>` }).join('')}</div>
<div class="gl-calf"><button type="button" class="pill m press" data-act="${A('day')}" data-v="${id}:${t}">Today</button>${extra}</div></div>`
}

function goalSheetBody() {
  const s = S(), sh = s.gl_sheet, d = D(), b = core.blob(), pick = s.gl_pick
  const space = d.sh_space || 'personal'
  const linkable = arr(b, 'habits').filter((h) => h.space === space && !h.paused && !h.archivedAt).reverse()
  const tracking = !!d.sh_track
  const hab = linkable.find((h) => h.id === d.sh_habit)
  const tf = d.sh_tf || 'monthly'
  const ms = d.sh_ms || []
  const editing = !!sh.id
  const offOf = tf === 'half' ? 0 : (s.gl_off && s.gl_off[tf]) || 0
  const forKey = shiftKey(tf, editing ? 0 : offOf)
  const habOpts = linkable.map((h) => [h.id, `${h.name}${h.kind === 'break' ? ' (quitting)' : ''}`])
  const dl = d.sh_dl || ''
  const problem = sheetProblem()
  return `<div class="gl-sc">
<div class="plbl">What kind of goal?</div>
<div class="gl-kind"><button type="button" class="opt press" data-act="${A('kind')}" data-v="new" aria-pressed="${!tracking}"><span><b>Something new</b><small>You log the progress yourself</small></span></button><button type="button" class="opt press" data-act="${A('kind')}" data-v="habit" aria-pressed="${tracking}" ${linkable.length ? '' : 'disabled'}><span><b>Track one of my habits</b><small>${linkable.length ? 'It counts itself as you keep it' : 'No habits in this space yet'}</small></span></button></div>
${tracking ? `<div class="plbl">Which habit?</div>${pickField('habit', '', hab ? esc(hab.name) : 'Pick a habit', pick === 'habit', listbox('habit', habOpts, d.sh_habit))}${hab ? `<p class="sample gl-note">Every time ${esc(hab.name)} is kept, this goal moves. Nothing to log twice.</p>` : ''}` : ''}
<label class="plbl" for="gl-sh-name">What is the outcome?</label>
<span class="pin gl-pin"><input id="gl-sh-name" data-gld="sh_name" value="${dv('sh_name')}" autocomplete="off" maxlength="200" placeholder="Twelve gym sessions" data-glenter="save"></span>
<label class="plbl" for="gl-sh-why">Why does it matter?</label>
<span class="pin gl-pin"><input id="gl-sh-why" data-gld="sh_why" value="${dv('sh_why')}" autocomplete="off" maxlength="300" placeholder="The thing that keeps it alive when you do not feel like it" data-glenter="save"></span>
<div class="plbl">Timeframe</div>
${pickField('tf', '', esc(TFS.find((x) => x[0] === tf)[1] + ', ' + periodLabel(tf, forKey)), pick === 'tf', listbox('tf', TFS.map(([v, l]) => [v, l, periodLabel(v, shiftKey(v, editing || v === 'half' ? 0 : (s.gl_off && s.gl_off[v]) || 0))]), tf))}
${editing && sh.tf0 !== tf ? `<p class="sample gl-note">Changing the timeframe moves the goal to the one running now.</p>` : ''}
<div class="gl-two"><div><label class="plbl" for="gl-sh-t">Target</label><div class="gl-tu"><span class="pin gl-pin gl-num"><input id="gl-sh-t" data-gld="sh_target" value="${dv('sh_target')}" inputmode="decimal" autocomplete="off" ${ms.length && !tracking ? 'disabled' : ''} aria-label="Target"></span>${tracking ? `<span class="sub">${hab && isTimeFed(hab) ? 'hours of focus' : 'checkoffs'}</span>` : ms.length ? `<span class="sub">milestones</span>` : `<span class="pin gl-pin"><input data-gld="sh_unit" value="${dv('sh_unit')}" autocomplete="off" maxlength="40" placeholder="unit, e.g. sessions" aria-label="Unit"></span>`}</div></div>
<div><div class="plbl">By when</div>${pickField('dl', '', dl ? esc(isDay(dl) ? dLong(dl) : dl) : 'No date', pick === 'dl', dayPicker('dl', dl, dl ? `<button type="button" class="pill m press" data-act="${A('day')}" data-v="dl:">Clear</button>` : ''))}</div></div>
<div class="plbl">Space</div>
<div class="gl-chips">${[['personal', 'Personal'], ['work', 'Work']].map(([v, l]) => `<button type="button" class="pill press${space === v ? ' w' : ' m'}" data-act="${A('set')}" data-v="space:${v}" aria-pressed="${space === v}" ${editing ? 'disabled' : ''}>${l}</button>`).join('')}</div>
<div class="plbl">Area</div>
<div class="gl-chips">${CATS.map(([v, l]) => `<button type="button" class="pill press${(d.sh_cat || 'life') === v ? ' w' : ' m'}" data-act="${A('set')}" data-v="cat:${v}" aria-pressed="${(d.sh_cat || 'life') === v}">${l}</button>`).join('')}</div>
${tracking ? '' : `<label class="plbl" for="gl-sh-ms">Milestones, if it comes in steps</label>
${ms.length ? `<div class="gl-msl">${ms.map((m, k) => `<div class="prow"><span class="t"><span class="tl">${esc(m)}</span></span><button type="button" class="ibs press" data-act="${A('msdel')}" data-v="${k}" aria-label="Remove milestone ${esc(m)}">${I('x', 15)}</button></div>`).join('')}</div>` : ''}
<div class="gl-logrow"><span class="pin gl-pin"><input id="gl-sh-ms" data-gld="sh_msd" value="${dv('sh_msd')}" autocomplete="off" maxlength="200" placeholder="Outline written" data-glenter="msadd"></span><button type="button" class="pill m press" data-act="${A('msadd')}">Add</button></div>
${ms.length ? `<p class="sample gl-note">The target becomes ${ms.length}: one per milestone, ticked on the goal card.</p>` : ''}`}
</div>
<div class="gl-sf"><span class="sub gl-prob">${problem && (d.sh_name || '').trim() ? esc(problem) : ''}</span><button type="button" class="pill m press" data-act="${A('close')}">Cancel</button><button type="button" class="pill w press" data-act="${A('save')}" ${problem ? 'disabled' : ''}>${editing ? 'Save changes' : 'Add goal'}</button></div>`
}
function sheetProblem() {
  const d = D(), sh = S().gl_sheet
  if (!sh) return ''
  if (sh.kind === 'cd') {
    if (!(d.cd_title || '').trim()) return 'Give it a name.'
    if (!isDay(d.cd_start) || !isDay(d.cd_target)) return 'Pick both days.'
    if (d.cd_target <= d.cd_start) return 'The target day must come after the start day.'
    return ''
  }
  const tracking = !!d.sh_track
  if (tracking && !d.sh_habit) return 'Pick a habit.'
  if (!(d.sh_name || '').trim() && !tracking) return 'Write the outcome.'
  const ms = d.sh_ms || []
  if (!(ms.length && !tracking)) { const n = parseAmount(d.sh_target); if (!(n >= 1)) return 'The target is a number from 1.' }
  return ''
}
function cdSheetBody() {
  const s = S(), d = D(), pick = s.gl_pick, sh = s.gl_sheet, arm = s.gl_arm === 'c:' + sh.id
  const problem = sheetProblem()
  return `<div class="gl-sc">
<label class="plbl" for="gl-cd-t">Name</label>
<span class="pin gl-pin"><input id="gl-cd-t" data-gld="cd_title" value="${dv('cd_title')}" maxlength="60" autocomplete="off" placeholder="Trip to the coast" data-glenter="save"></span>
<div class="gl-two"><div><div class="plbl">Started</div>${pickField('cs', '', isDay(d.cd_start) ? dLong(d.cd_start) : 'Pick a day', pick === 'cs', dayPicker('cs', d.cd_start, ''))}</div>
<div><div class="plbl">Lands on</div>${pickField('ct', '', isDay(d.cd_target) ? dLong(d.cd_target) : 'Pick a day', pick === 'ct', dayPicker('ct', d.cd_target, `<button type="button" class="pill m press" data-act="${A('day')}" data-v="ct:${addDays(isDay(d.cd_target) ? d.cd_target : today(), 30)}">+30 days</button>`))}</div></div>
<div class="plbl">Colour</div>
<div class="gl-sw"><button type="button" class="press gl-auto" data-act="${A('set')}" data-v="color:" aria-pressed="${!d.cd_color}" aria-label="No colour"></button>${SWATCH.map((c) => `<button type="button" class="press" style="--c:${c}" data-act="${A('set')}" data-v="color:${c}" aria-pressed="${d.cd_color === c}" aria-label="Colour ${c}"></button>`).join('')}</div>
</div>
<div class="gl-sf">${sh.id ? `<button type="button" class="pill press del${arm ? ' arm' : ''}" data-act="${A('cddel')}" data-v="${esc(sh.id)}">${arm ? 'Press again to delete' : 'Delete'}</button>` : ''}<span class="sub gl-prob">${problem && (d.cd_title || '').trim() ? esc(problem) : ''}</span><button type="button" class="pill m press" data-act="${A('close')}">Cancel</button><button type="button" class="pill w press" data-act="${A('save')}" ${problem ? 'disabled' : ''}>Save</button></div>`
}
function sheet() {
  const sh = S().gl_sheet
  const title = sh.kind === 'cd' ? (sh.id ? 'Edit countdown' : 'New countdown') : sh.id ? 'Edit this goal' : 'Add a goal'
  return `<div class="cmdk gl-ov" data-act="${A('close')}"><div class="box g gl-sheet" role="dialog" aria-modal="true" aria-label="${title}"><div class="gl-shh"><h3>${title}</h3><button type="button" class="ibs press" data-act="${A('close')}" aria-label="Close">${I('x', 17)}</button></div>${sh.kind === 'cd' ? cdSheetBody() : goalSheetBody()}</div></div>`
}

function openGoalSheet(g) {
  const s = S(), d = D()
  for (const k of Object.keys(d)) if (k.startsWith('sh_')) delete d[k]
  s.gl_pick = null; s.gl_cal = null; s.gl_menu = null
  if (g) {
    Object.assign(d, {
      sh_name: g.name || '', sh_why: g.why || '', sh_target: String(g.target ?? ''), sh_unit: g.habitId || G().milestoneMeasured(g) ? 'steps' : g.unit || '',
      sh_tf: tfOf(g), sh_cat: g.category || 'life', sh_space: g.space === 'work' ? 'work' : 'personal', sh_dl: g.deadline || '',
      sh_track: !!g.habitId, sh_habit: g.habitId || '', sh_ms: (g.milestones || []).map((m) => String(m.label)), sh_named: true,
    })
    s.gl_sheet = { kind: 'goal', id: g.id, tf0: tfOf(g) }
  } else {
    Object.assign(d, { sh_name: '', sh_why: '', sh_target: '3', sh_unit: 'steps', sh_tf: 'monthly', sh_cat: 'life', sh_space: 'personal', sh_dl: '', sh_track: false, sh_habit: '', sh_ms: [], sh_named: false })
    s.gl_sheet = { kind: 'goal', id: null }
  }
  C.render()
  setTimeout(() => document.getElementById('gl-sh-name')?.focus(), 30)
}
function openCdSheet(c) {
  const s = S(), d = D(), t = today()
  s.gl_pick = null; s.gl_cal = null; s.gl_arm = null
  Object.assign(d, c ? { cd_title: c.title, cd_start: c.start || t, cd_target: c.target, cd_color: c.color || '' } : { cd_title: '', cd_start: t, cd_target: addDays(t, 30), cd_color: '' })
  s.gl_sheet = { kind: 'cd', id: c ? c.id : null }
  C.render()
  setTimeout(() => document.getElementById('gl-cd-t')?.focus(), 30)
}

async function saveSheet() {
  const s = S(), sh = s.gl_sheet, d = D()
  if (!sh || sheetProblem()) return
  if (sh.kind === 'cd') {
    const args = { title: d.cd_title.trim(), start: d.cd_start, target: d.cd_target }
    let r
    if (sh.id) r = await core.op('edit_countdown', { id: sh.id, new_title: args.title, start: args.start, target: args.target, color: d.cd_color || '' })
    else r = await core.op('add_countdown', { ...args, ...(d.cd_color ? { color: d.cd_color } : {}) })
    if (r.ok) { s.gl_sheet = null; C.toast(sh.id ? `Saved ${args.title}` : `Added ${args.title}`); C.render() }
    return
  }
  const b = core.blob(), tracking = !!d.sh_track, ms = tracking ? [] : d.sh_ms || []
  const tf = d.sh_tf || 'monthly', name = (d.sh_name || '').trim(), why = (d.sh_why || '').trim(), dl = d.sh_dl || ''
  const target = parseAmount(d.sh_target), unit = (d.sh_unit || '').trim()
  let r
  if (!sh.id) {
    const off = tf === 'half' ? 0 : (s.gl_off && s.gl_off[tf]) || 0
    const args = { timeframe: tf, category: d.sh_cat || 'life', space: d.sh_space || 'personal', period_key: shiftKey(tf, off) }
    if (name) args.name = name
    if (why) args.why = why
    if (dl) args.deadline = dl
    if (tracking) { args.habit = d.sh_habit; args.target = target }
    else if (ms.length) args.milestones = ms
    else { args.target = target; args.unit = unit || 'steps' }
    r = await core.op('add_goal', args)
  } else {
    const g = arr(b, 'goals').find((x) => x.id === sh.id)
    if (!g) { s.gl_sheet = null; C.render(); return }
    const args = { id: g.id, why: why || '', deadline: dl || '', category: d.sh_cat || 'life' }
    if (name && name !== g.name) args.name = name
    if (tf !== tfOf(g)) args.timeframe = tf
    if (tracking) {
      if (d.sh_habit !== g.habitId) args.habit = d.sh_habit
      if (Array.isArray(g.milestones) && g.milestones.length) args.milestones = []
      if (target !== g.target) args.target = target
    } else {
      if (g.habitId) args.habit = null
      const old = (g.milestones || []).map((m) => String(m.label))
      if (ms.length || old.length) { if (JSON.stringify(ms) !== JSON.stringify(old)) args.milestones = ms }
      if (!ms.length) { if (target !== g.target) args.target = target; if ((unit || 'steps') !== g.unit) args.unit = unit || 'steps' }
    }
    r = await core.op('edit_goal', args)
  }
  if (r.ok) { s.gl_sheet = null; C.toast(sh.id ? 'Goal saved' : `Added ${name || 'the goal'}`); C.render() }
}

/* ================= COUNTDOWNS TAB ================= */
function countTab() {
  if (!core.ready) return `<div class="in"><section class="card g" style="padding:22px"><p class="sub">Loading</p></section></div>`
  const b = core.blob(), t = today(), s = S()
  const list = [...arr(b, 'countdowns')].filter((c) => c && c.id && c.title && c.target).sort((a, c) => String(a.target).localeCompare(String(c.target)) || (a.createdAt || 0) - (c.createdAt || 0))
  const cards = list.map((c, i) => {
    const start = isDay(c.start) ? c.start : c.target
    const left = CD().daysLeft(c.target, t), pct = CD().percent(start, c.target, t), d = diffDays(t, c.target)
    const line = d > 0 ? `${left === 1 ? 'day' : 'days'} left, until ${dLong(c.target)}` : d === 0 ? `lands today, ${dLong(c.target)}` : `passed on ${dLong(c.target)}`
    return `<section class="qt g cdn glcd press" data-k="glcd-${esc(c.id)}" style="--i:${i + 1}${c.color ? `;--cc:${esc(c.color)}` : ''}" role="button" tabindex="0" data-act="${A('cdedit')}" data-v="${esc(c.id)}" aria-label="${esc(c.title)}, ${left} days left. Edit"><div class="ch" style="margin:0"><span class="glcd-i">${I('hour', 28)}</span><h3>${esc(c.title)}</h3></div><b class="cond num">${left}</b><span class="sub">${line}</span><div class="cbar" role="progressbar" aria-valuenow="${pct}" aria-valuemin="0" aria-valuemax="100"><i style="--p:${pct}%"></i></div><span class="sub glcd-f">${pct}% gone since ${dLong(start)}</span></section>`
  }).join('')
  return `<div class="in glp"><div class="hcards">${cards}<button class="qt g gl-addt press" data-k="glcd-add" style="--i:${list.length + 1}" data-act="${A('cdnew')}">${I('plus', 24)}<span>New countdown</span></button></div>${s.gl_sheet ? sheet() : ''}</div>`
}

/* ================= PLAN: THIS WEEK ================= */
const DAYSTART_KEY = 'mc:goal-daystart'
function dayStart(rows) {
  const t = today()
  let st = null
  try { st = JSON.parse(localStorage.getItem(DAYSTART_KEY) || 'null') } catch {}
  const base = st && st.day === t && st.v ? st.v : {}
  if (rows.some((r) => base[r.g.id] === undefined)) {
    const next = { day: t, v: { ...base } }
    for (const r of rows) if (next.v[r.g.id] === undefined) next.v[r.g.id] = r.cur
    try { localStorage.setItem(DAYSTART_KEY, JSON.stringify(next)) } catch {}
    return next.v
  }
  return base
}
const stepsFor = (target) => (target >= 50 ? [1, 10] : target >= 15 ? [1, 5] : [1])

function weekCard() {
  if (!core.ready) return `<section class="card g wk gwk" style="--i:2"><div class="ch"><h3>This week</h3></div><p class="sub" style="margin:0">Loading</p></section>`
  const s = S(), b = core.blob(), t = today()
  closeEnded(b)
  const key = G().goalPeriodKey('weekly', t), range = G().goalPeriodRange('weekly', key)
  const goals = arr(b, 'goals')
  const week = goals.filter((g) => g.timeframe === 'weekly' && g.periodKey === key && !g.closed)
  const rows0 = week.map((g) => ({ g, cur: G().goalNow(b, g, t) }))
  const base = dayStart(rows0)
  const daysLeft = Math.max(1, diffDays(t, range.to) + 1)
  const lastKey = G().goalPeriodKey('weekly', addDays(t, -7))
  const carry = goals.filter((g) => g.timeframe === 'weekly' && g.periodKey === lastKey && g.closed && g.closed.final < g.target && !g.habitId && !week.some((w) => w.name === g.name))
  const habits = arr(b, 'habits'), log = arr(b, 'habitLog')
  const runs = habits.filter((h) => h && RUN_HABIT.test(h.name || '') && !h.archivedAt)
  const runsHtml = runs.length ? `<div class="runs" title="Tick themselves when the skill finishes">${runs.map((h) => { const on = log.some((l) => l && l.habitId === h.id && l.day === t); return `<span class="run${on ? ' on' : ''}"><i>${on ? I('habits', 11) : ''}</i>${esc(h.name.replace(/^Run /, ''))}</span>` }).join('')}</div>` : ''
  const adding = !!s.gl_wadd
  const add = adding ? `<div class="gwk-add"><span class="pin gl-pin"><input id="gl-wk-name" data-gld="wk_name" value="${dv('wk_name')}" autocomplete="off" maxlength="200" placeholder="Reach out to clients" aria-label="Goal for this week" data-glenter="wkadd"></span><div class="gl-logrow"><span class="pin gl-pin gl-num"><input data-gld="wk_n" value="${dv('wk_n')}" inputmode="numeric" autocomplete="off" placeholder="100" aria-label="How many" data-glenter="wkadd"></span><button class="pill w press" data-act="${A('wkadd')}">Add</button></div></div>` : ''
  const rows = rows0.map(({ g, cur }) => {
    const auto = !!g.habitId || !!fed(g), msm = G().milestoneMeasured(g)
    const start = base[g.id] ?? cur
    const share = Math.max(1, Math.ceil(Math.max(0, g.target - start) / daysLeft)), added = Math.max(0, cur - start)
    const left = Math.max(0, share - added), done = cur >= g.target
    const unit = g.unit && g.unit !== 'steps' && g.unit !== 'checkoffs' ? ' ' + g.unit : ''
    const one = (n) => (n === 1 && unit.endsWith('s') ? unit.slice(0, -1) : unit)
    const n = Math.max(1, Math.min(10, Math.round(g.target) || 1)), per = g.target / n
    const f = Math.min(n, Math.floor(cur / per + 1e-9)), pace = Math.min(n, Math.floor(Math.min(g.target, cur + left) / per + 1e-9))
    const typing = s.gl_wtype === g.id, menu = s.gl_wmenu === g.id, arm = s.gl_arm === 'g:' + g.id
    const manual = !auto && !msm
    const count = typing
      ? `<span class="pin gl-pin gl-num gwk-in"><input id="gl-wt-${esc(g.id)}" data-gld="wt_${esc(g.id)}" value="${dv('wt_' + g.id)}" inputmode="numeric" autocomplete="off" aria-label="Progress on ${esc(g.name)}" data-glenter="wtset" data-v="${g.id}"></span>`
      : `<button class="gwk-c press" data-act="${A('wtype')}" data-v="${g.id}" ${manual ? '' : 'disabled'} title="${manual ? 'Type the number yourself' : auto ? 'Counts itself from a habit' : 'Moves with its milestones'}"><b class="num">${fmt(cur)}</b><span class="sub">&nbsp;of ${fmt(g.target)}${esc(unit)}</span></button>`
    return `<div class="gwr${done ? ' on' : ''}" data-k="gwr-${esc(g.id)}"><div class="gwr-h"><b>${esc(g.name)}</b><button class="ibs press" data-act="${A('wmenu')}" data-v="${g.id}" aria-expanded="${menu}" aria-label="Options for ${esc(g.name)}">${I('dots', 16)}</button></div>
${menu ? `<div class="tr-menu gl-menu"><button class="pill press del${arm ? ' arm' : ''}" data-act="${A('del')}" data-v="${g.id}">${arm ? 'Press again to delete' : 'Delete'}</button></div>` : ''}
<div class="pbar">${Array.from({ length: n }, (_, k) => `<i class="${k < f ? 'f' : k < pace ? 'pace' : ''}"></i>`).join('')}</div>
<div class="row">${count}${manual && !done ? stepsFor(g.target).filter((x) => x > 1).map((x) => `<button class="pill m press gwk-st" data-act="${A('bump')}" data-v="${g.id}|${x}" aria-label="Add ${x} to ${esc(g.name)}">+${x}</button>`).join('') : ''}${manual ? `<button class="mini w press" data-act="${A('bump')}" data-v="${g.id}|1" ${done ? 'disabled' : ''} aria-label="Add 1 to ${esc(g.name)}">${I('plus', 15)}</button>` : ''}</div>
<p class="sub gwk-sh">${done ? 'Done for the week' : left === 0 ? 'Today\'s share is done' : `${fmt(left)}${esc(one(left))} more today`}</p></div>`
  }).join('')
  return `<section class="card g wk gwk" style="--i:2" data-k="gl-week"><div class="ch"><h3>This week</h3><span class="x sub">${week.length > 1 ? week.length + ' goals' : week.length ? 'Goal' : ''}</span><button class="ibs press" data-act="${A('wadd')}" aria-expanded="${adding}" aria-label="${adding ? 'Close' : 'Add a goal for this week'}">${I(adding ? 'x' : 'plus', 17)}</button></div>
${runsHtml}${carry.length ? `<button class="pill m press gwk-carry" data-act="${A('carry')}">Carry over ${carry.length} from last week</button>` : ''}${add}
${rows ? `<div class="gwk-l">${rows}</div>` : adding ? '' : '<p class="sub" style="margin:0">No goal for this week yet. Add the one thing the week is for, with a number.</p>'}</section>`
}

/* ================= ACTIONS ================= */
function flash(id) {
  const s = S(); s.gl_flash = id; C.render()
  setTimeout(() => document.querySelector(`[data-goal-id="${CSS.escape(id)}"]`)?.scrollIntoView({ block: 'center', behavior: 'smooth' }), 60)
  setTimeout(() => { if (S().gl_flash === id) { S().gl_flash = null; C.render() } }, 2600)
}
let armT = 0
function armOr(key, fn) {
  const s = S()
  if (s.gl_arm === key) { s.gl_arm = null; clearTimeout(armT); fn(); return }
  s.gl_arm = key; clearTimeout(armT); armT = setTimeout(() => { if (S().gl_arm === key) { S().gl_arm = null; C.render() } }, 3500); C.render()
}

async function act(a, v) {
  const s = S(), d = D(), b = core.blob()
  const split = (x) => String(x || '').split('|')
  switch (a) {
    case 'new': if (s.hf === 'count') openCdSheet(null); else openGoalSheet(null); return
    case 'cdnew': openCdSheet(null); return
    case 'cdedit': { const c = arr(b, 'countdowns').find((x) => x.id === v); if (c) openCdSheet(c); return }
    case 'close': s.gl_sheet = null; s.gl_pick = null; s.gl_arm = null; C.render(); return
    case 'save': await saveSheet(); return
    case 'shift': { const [tf, n] = v.split(':'); s.gl_off = s.gl_off || {}; s.gl_off[tf] = +n === 0 ? 0 : (s.gl_off[tf] || 0) + +n; C.render(); return }
    case 'band': s.gl_shut = s.gl_shut || {}; s.gl_shut[v] = !s.gl_shut[v]; C.render(); return
    case 'menu': s.gl_menu = s.gl_menu === v ? null : v; s.gl_arm = null; C.render(); return
    case 'wmenu': s.gl_wmenu = s.gl_wmenu === v ? null : v; s.gl_arm = null; C.render(); return
    case 'edit': { const g = arr(b, 'goals').find((x) => x.id === v); if (g) openGoalSheet(g); return }
    case 'log': s.gl_log = s.gl_log === v ? null : v; s.gl_menu = null; C.render(); setTimeout(() => document.getElementById('gl-amt-' + v)?.focus(), 30); return
    case 'logadd': {
      const amt = parseAmount(d['amt_' + v])
      if (!amt) { C.toast('Type an amount, like 500 or 12.5k'); return }
      const r = await core.op('log_goal_amount', { id: v, amount: amt, note: (d['note_' + v] || '').trim() || undefined }, { server: true })
      if (r.ok) { d['amt_' + v] = ''; d['note_' + v] = ''; C.render(); C.toast(`${amt > 0 ? '+' : ''}${fmt(amt)} logged`) }
      return
    }
    case 'unlog': { const [id, eid] = split(v); await core.op('remove_goal_entry', { id, entry_id: eid }); return }
    case 'bump': { const [id, n] = split(v); await core.op('set_goal_progress', { id, by: +n }); return }
    case 'ms': { const [id, mid] = split(v); const g = arr(b, 'goals').find((x) => x.id === id), m = g && (g.milestones || []).find((x) => x.id === mid); await core.op('tick_milestone', { id, milestone: mid, ...(m ? { done: !m.done } : {}) }); return }
    case 'del': {
      const g = arr(b, 'goals').find((x) => x.id === v)
      armOr('g:' + v, async () => { s.gl_menu = null; s.gl_wmenu = null; const r = await core.op('delete_goal', { id: v }); if (r.ok) C.toast(`Deleted ${g ? g.name : 'the goal'}`) })
      return
    }
    case 'cddel': armOr('c:' + v, async () => { const r = await core.op('delete_countdown', { id: v }); if (r.ok) { s.gl_sheet = null; C.toast('Countdown deleted'); C.render() } }); return
    case 'again': {
      const r = await core.op('repeat_goal', { id: v })
      if (r.ok) { const m = /\((?:new )?id ([^)\s]+)\)/.exec(r.text); C.toast(/already running/.test(r.text) ? 'Already set for this period' : 'Set again for this period'); if (m) flash(m[1]) }
      return
    }
    case 'allpast': s.gl_allpast = !s.gl_allpast; C.render(); return
    case 'commit': {
      const [id, hz, key] = split(v)
      const args = { id, horizon: hz || null }
      if (hz && key && key !== 'now') args.period_key = key
      const r = await core.op('commit_task', args)
      if (r.ok && hz) { d['pt_' + hz] = ''; s.gl_pt = null; C.render() }
      return
    }
    case 'pt': s.gl_pt = s.gl_pt === v ? null : v; d['pt_' + v] = ''; C.render(); setTimeout(() => document.getElementById('gl-pt-' + v)?.focus(), 30); return
    case 'ptenter': {
      const [tf, key] = split(v), q = String(d['pt_' + tf] || '').trim().toLowerCase()
      if (!q) return
      const offer = arr(b, 'tasks').filter((x) => !x.done && !x.horizon && x.title && x.title.toLowerCase().includes(q))
      if (offer.length === 1) return act('commit', `${offer[0].id}|${tf}|${key}`)
      return act('ptnew', v)
    }
    case 'ptnew': {
      const [tf, key] = split(v), title = String(d['pt_' + tf] || '').trim()
      if (!title || ptBusy) return
      ptBusy = true
      let r
      try { r = await core.op('add_task', { title, list: 'backlog', allow_duplicate: true }) } finally { ptBusy = false }
      if (!r.ok) return
      const made = arr(core.blob(), 'tasks').filter((x) => x.title === title && !x.horizon).sort((x, y) => (y.addedAt || 0) - (x.addedAt || 0))[0]
      if (made) await act('commit', `${made.id}|${tf}|${key}`)
      return
    }
    case 'tdone': { const tk = arr(b, 'tasks').find((x) => x.id === v); if (tk) await core.op(tk.done ? 'reopen_task' : 'complete_task', { id: v }); return }
    case 'kind': {
      if (v === 'habit') {
        const space = d.sh_space || 'personal'
        const linkable = arr(b, 'habits').filter((h) => h.space === space && !h.paused && !h.archivedAt).reverse()
        const h = linkable.find((x) => x.id === d.sh_habit) || linkable[0]
        d.sh_track = true; d.sh_habit = h ? h.id : ''
        if (!d.sh_named && h) d.sh_name = h.name
        if (h && !(parseAmount(d.sh_target) >= 1)) d.sh_target = '12'
      } else d.sh_track = false
      s.gl_pick = null; C.render(); return
    }
    case 'pick': s.gl_pick = s.gl_pick === v ? null : v; s.gl_cal = null; C.render(); if (s.gl_pick) requestAnimationFrame(() => document.querySelector(`.gl-pw[data-pick="${v}"] .gl-lb, .gl-pw[data-pick="${v}"] .gl-cal`)?.scrollIntoView({ block: 'nearest', behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' })); return
    case 'set': {
      const i = v.indexOf(':'), k = v.slice(0, i), val = v.slice(i + 1)
      if (k === 'habit') { d.sh_habit = val; if (!d.sh_named) { const h = arr(b, 'habits').find((x) => x.id === val); if (h) d.sh_name = h.name } }
      else if (k === 'tf') d.sh_tf = val
      else if (k === 'space') { d.sh_space = val; if (d.sh_track) { d.sh_habit = ''; d.sh_track = false } }
      else if (k === 'cat') d.sh_cat = val
      else if (k === 'color') d.cd_color = val
      s.gl_pick = null; C.render(); return
    }
    case 'cal': { const c = s.gl_cal; if (!c) return; const k = c.y * 12 + (c.m - 1) + +v; c.y = Math.floor(k / 12); c.m = (k % 12) + 1; C.render(); return }
    case 'day': {
      const i = v.indexOf(':'), id = v.slice(0, i), k = v.slice(i + 1)
      if (id === 'dl') d.sh_dl = k
      else if (id === 'cs') d.cd_start = k
      else if (id === 'ct') d.cd_target = k
      s.gl_pick = null; s.gl_cal = null; C.render(); return
    }
    case 'msadd': { const t = String(d.sh_msd || '').trim(); if (!t) return; d.sh_ms = [...(d.sh_ms || []), t]; d.sh_msd = ''; C.render(); setTimeout(() => document.getElementById('gl-sh-ms')?.focus(), 20); return }
    case 'msdel': d.sh_ms = (d.sh_ms || []).filter((_, k) => k !== +v); C.render(); return
    /* Plan's This week card */
    case 'wadd': s.gl_wadd = !s.gl_wadd; C.render(); if (s.gl_wadd) setTimeout(() => document.getElementById('gl-wk-name')?.focus(), 30); return
    case 'wkadd': {
      const name = String(d.wk_name || '').trim(), n = Math.round(Number(String(d.wk_n || '').replace(/\s/g, '')))
      if (!name || !(n > 0)) { C.toast('Name the goal and give it a number'); return }
      const r = await core.op('add_goal', { name, target: n, timeframe: 'weekly', category: 'work', period_key: G().goalPeriodKey('weekly', today()) })
      if (r.ok) { d.wk_name = ''; d.wk_n = ''; s.gl_wadd = false; C.render() }
      return
    }
    case 'wtype': { const g = arr(b, 'goals').find((x) => x.id === v); if (!g) return; s.gl_wtype = v; d['wt_' + v] = String(G().goalNow(b, g, today())); C.render(); setTimeout(() => { const el = document.getElementById('gl-wt-' + v); if (el) { el.focus(); el.select() } }, 20); return }
    case 'wtset': {
      if (s.gl_wtype !== v) return
      const g = arr(b, 'goals').find((x) => x.id === v); s.gl_wtype = null
      const n = Math.round(Number(String(d['wt_' + v] || '').replace(/\s/g, '')))
      if (g && Number.isFinite(n) && n >= 0 && n !== g.current) await core.op('set_goal_progress', { id: v, set: Math.min(g.target, n) })
      else C.render()
      return
    }
    case 'carry': {
      const t = today(), lastKey = G().goalPeriodKey('weekly', addDays(t, -7)), key = G().goalPeriodKey('weekly', t)
      const week = arr(b, 'goals').filter((g) => g.timeframe === 'weekly' && g.periodKey === key && !g.closed)
      const carry = arr(b, 'goals').filter((g) => g.timeframe === 'weekly' && g.periodKey === lastKey && g.closed && g.closed.final < g.target && !g.habitId && !week.some((w) => w.name === g.name))
      for (const g of carry) await core.op('repeat_goal', { id: g.id })
      C.toast(`Carried over ${carry.length}`)
      return
    }
  }
}

/* ---------- inputs, Enter, Escape, outside clicks ---------- */
function wire() {
  document.addEventListener('input', (e) => {
    const el = e.target
    if (!el || !el.dataset || !el.dataset.gld) return
    D()[el.dataset.gld] = el.value
    if (el.dataset.gld === 'sh_name') D().sh_named = true
    if (el.dataset.glr || el.dataset.gld === 'sh_name' || el.dataset.gld === 'sh_target' || el.dataset.gld === 'cd_title' || el.dataset.gld === 'sh_msd') C.render()
  })
  document.addEventListener('keydown', (e) => {
    const s = C && S()
    if (!s) return
    const el = e.target
    if (e.key === 'Enter' && el && el.dataset && el.dataset.glenter) { e.preventDefault(); e.stopPropagation(); act(el.dataset.glenter, el.dataset.v); return }
    if (e.key !== 'Escape') return
    if (s.gl_wtype && el && el.dataset && el.dataset.gld === 'wt_' + s.gl_wtype) { e.stopPropagation(); s.gl_wtype = null; C.render(); return }
    if (s.gl_pick) { e.stopPropagation(); s.gl_pick = null; s.gl_cal = null; C.render(); return }
    if (s.gl_sheet) { e.stopPropagation(); s.gl_sheet = null; s.gl_arm = null; C.render(); return }
    if (s.gl_menu || s.gl_wmenu || s.gl_pt || s.gl_log || s.gl_wadd) { e.stopPropagation(); s.gl_menu = null; s.gl_wmenu = null; s.gl_pt = null; s.gl_log = null; s.gl_wadd = false; C.render() }
  }, true)
  document.addEventListener('pointerdown', (e) => {
    const s = C && S()
    if (!s) return
    const t = e.target
    let ch = false
    if (s.gl_pick && !(t.closest && t.closest(`.gl-pw[data-pick="${s.gl_pick}"]`))) { s.gl_pick = null; s.gl_cal = null; ch = true }
    if (s.gl_menu && !(t.closest && t.closest(`[data-goal-id="${CSS.escape(s.gl_menu)}"]`))) { s.gl_menu = null; ch = true }
    if (s.gl_wmenu && !(t.closest && t.closest(`[data-k="gwr-${CSS.escape(s.gl_wmenu)}"]`))) { s.gl_wmenu = null; ch = true }
    if (s.gl_wtype && !(t.closest && t.closest('.gwk-in'))) { const id = s.gl_wtype; setTimeout(() => act('wtset', id), 0) }
    if (ch) { C.render() }
  }, true)
}

/* ---------- demo rows (signed out): generic, invented ---------- */
function seed(b) {
  const t = new Intl.DateTimeFormat('sv-SE', { timeZone: 'Europe/Prague' }).format(new Date())
  if (b.goals.some((g) => String(g.id).startsWith('gl-demo'))) return
  const wk = seedKey('weekly', t), mo = seedKey('monthly', t), qu = seedKey('quarter', t), ha = seedKey('half', t)
  const lastWk = seedKey('weekly', addDays(t, -7))
  const [y, m] = t.split('-').map(Number), pm = m === 1 ? `${y - 1}-12` : `${y}-${p2(m - 1)}`
  const mon = addDays(t, -((at(t).getUTCDay() + 6) % 7))
  b.habits.push({ id: 'gl-demo-walk', name: 'Evening walk', space: 'personal', frequency: 'daily', days: [false, false, false, false, false, false, false], createdAt: addDays(t, -60) })
  b.habits.push({ id: 'gl-demo-run', name: 'Run /weekly-review', space: 'personal', frequency: 'daily', days: [false, false, false, false, false, false, false] })
  for (let k = 0; k < 7; k++) { const day = addDays(mon, k); if (day < t && k % 2 === 0) b.habitLog.push({ habitId: 'gl-demo-walk', day, src: 'demo-' + k }) }
  b.goals.push(
    { id: 'gl-demo-1', space: 'personal', name: 'Reach out to 20 people', current: 7, target: 20, unit: 'messages', note: '', timeframe: 'weekly', category: 'work', periodKey: wk, createdAt: mon },
    { id: 'gl-demo-2', space: 'personal', name: 'Read three chapters', current: 1, target: 3, unit: 'chapters', note: '', timeframe: 'weekly', category: 'life', periodKey: wk, createdAt: mon },
    { id: 'gl-demo-3', space: 'personal', name: 'Evening walk', current: 0, target: 5, unit: 'checkoffs', note: '', timeframe: 'weekly', category: 'health', periodKey: wk, habitId: 'gl-demo-walk' },
    { id: 'gl-demo-4', space: 'personal', name: 'Save for a trip', current: 8500, target: 20000, unit: 'CZK', note: '', timeframe: 'monthly', category: 'money', periodKey: mo, why: 'A week away without touching the savings', entries: [{ id: 'ge-d1', day: addDays(t, -9), v: 5000, note: 'Salary day' }, { id: 'ge-d2', day: addDays(t, -2), v: 3500, note: 'Sold the old bike' }] },
    { id: 'gl-demo-5', space: 'personal', name: 'Launch the portfolio site', current: 2, target: 4, unit: 'milestones', note: '', timeframe: 'monthly', category: 'work', periodKey: mo, deadline: addDays(t, 9), milestones: [{ id: 'ms-d1', label: 'Pick the three best projects', done: true }, { id: 'ms-d2', label: 'Write the about page', done: true }, { id: 'ms-d3', label: 'Photos for each project', done: false }, { id: 'ms-d4', label: 'Publish', done: false }] },
    { id: 'gl-demo-6', space: 'personal', name: 'Run 150 km', current: 62, target: 150, unit: 'km', note: '', timeframe: 'quarter', category: 'health', periodKey: qu, why: 'Ready for the spring half marathon' },
    { id: 'gl-demo-7', space: 'personal', name: 'Learn basic Spanish', current: 1, target: 3, unit: 'milestones', note: '', timeframe: 'half', category: 'life', periodKey: ha, milestones: [{ id: 'ms-d5', label: 'Finish the beginner course', done: true }, { id: 'ms-d6', label: 'Hold a ten minute conversation', done: false }, { id: 'ms-d7', label: 'Read a short book', done: false }] },
    { id: 'gl-demo-8', space: 'personal', name: 'Read three chapters', current: 2, target: 3, unit: 'chapters', note: '', timeframe: 'weekly', category: 'life', periodKey: lastWk, closed: { on: addDays(mon, -1), final: 2 } },
    { id: 'gl-demo-9', space: 'personal', name: 'Ten gym sessions', current: 10, target: 10, unit: 'sessions', note: '', timeframe: 'monthly', category: 'health', periodKey: pm, closed: { on: addDays(t, -((+t.slice(8)))), final: 10 } },
  )
  b.tasks.push(
    { id: 'gl-demo-t1', title: 'Draft the newsletter', done: false, space: 'personal', list: 'backlog', horizon: 'weekly', horizonKey: wk, addedAt: 1 },
    { id: 'gl-demo-t2', title: 'Book the flights', done: false, space: 'personal', list: 'backlog', addedAt: 2 },
    { id: 'gl-demo-t3', title: 'Update the CV', done: false, space: 'personal', list: 'backlog', addedAt: 3 },
    { id: 'gl-demo-t4', title: 'Clear out the garage', done: false, space: 'personal', list: 'backlog', horizon: 'weekly', horizonKey: lastWk, addedAt: 4 },
  )
  b.countdowns.push(
    { id: 'gl-demo-c1', title: 'Holiday in the mountains', start: addDays(t, -40), target: addDays(t, 25), createdAt: 1 },
    { id: 'gl-demo-c2', title: 'Launch the new website', start: addDays(t, -12), target: addDays(t, 9), createdAt: 2 },
    { id: 'gl-demo-c3', title: 'Tax return deadline', start: addDays(t, -90), target: addDays(t, 192), color: '#38BDF8', createdAt: 3 },
  )
}

export function init(ctx) {
  C = ctx
  document.head.insertAdjacentHTML('beforeend', '<link rel="stylesheet" href="goals.css?v=240027x">')
  core.seed(seed)
  core.onReady(() => C.render())
  wire()
  const newBtn = (label) => `<button class="pill w press" style="height:calc(50px*var(--u));padding:0 calc(20px*var(--u))" data-act="${A('new')}">${I('plus', 16)}${label}</button>`
  return {
    habTab(f) { return f === 'goals' ? goalsTab() : f === 'count' ? countTab() : null },
    habNew(f) { return f === 'goals' ? newBtn('New goal') : f === 'count' ? newBtn('New') : null },
    weekCard,
    act(a, v) { act(a, v).catch((e) => { console.error(e); C.toast('Something went wrong: ' + (e.message || e)) }) },
  }
}
