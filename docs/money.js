/* Money page for V2. Math comes from money-calc.js (the V1 math, compiled verbatim). Data: Compass tables and the
   Revolut statement, read at runtime only. Signed out, it runs on invented demo data. Writes need "Allow saving". */
import * as C from './money-calc.js'
const { iso, todayISO, cycleForKey, addMonthsToKey, activeCycleKey, cycleChecklist, resolveCycleIncome, split, PARTS, analyse, czk, addDays, debtView, debtFreeView, debtRunway, habits, frequentCategory } = C

let X = null
const M = { demo: null, real: null, rev: null, loading: false, revLoading: false, err: '' }
const PER = [['30', '30 days'], ['90', '3 months'], ['182', '6 months'], ['365', '12 months']]
const TONE = { saved: '#bcd7ff', bills: 'rgba(255,255,255,.72)', debt: 'var(--acc)', spent: 'rgba(255,255,255,.4)', due: 'rgba(255,255,255,.2)', left: '#fff' }
const DTONE = ['#ff8a4c', '#e8743a', '#cf6430', '#b3552a', '#964724']
const dayDiff = (a, b) => Math.round((Date.parse(b + 'T12:00:00Z') - Date.parse(a + 'T12:00:00Z')) / 86400000)
const shortD = (d) => d.toLocaleDateString('en-GB', { day: 'numeric', month: 'short' })
const monY = (d) => d.toLocaleDateString('en-GB', { month: 'long', year: 'numeric' })
const cap = (s) => s.charAt(0).toUpperCase() + s.slice(1)

/* ---------- demo data (invented, generic) ---------- */
function rng(seed) { let s = seed >>> 0; return () => ((s = (s * 1664525 + 1013904223) >>> 0) / 4294967296) }
function demoData() {
  const today = todayISO(), key = C.cycleKeyOn(new Date()), cyc = cycleForKey(key), r = rng(7)
  const id = (p, n) => `${p}${n}`
  const debts = [
    { id: 'd1', name: 'Credit card', creditor: 'Northbank', kind: 'unstructured', original_amount: 95000, principal_start: 80000, start_on: '2025-01-01', monthly_payment: 4000, interest_rate: 18, status: 'active', due_day: 22, sort_order: 1 },
    { id: 'd2', name: 'Car loan', creditor: 'Autofin', kind: 'structured', original_amount: 200000, principal_start: 140000, start_on: '2025-01-01', monthly_payment: 6000, interest_rate: 6, status: 'active', due_day: 12, sort_order: 2 },
    { id: 'd3', name: 'Personal loan', creditor: 'A friend', kind: 'personal', original_amount: 40000, principal_start: 40000, start_on: '2025-01-01', monthly_payment: 2500, interest_rate: 0, status: 'active', due_day: 15, sort_order: 3 },
  ]
  const rec = (n, name, amount, day, prio = 'mandatory') => ({ id: id('r', n), name, kind: 'expense', priority: prio, amount, category_id: null, debt_id: null, goal_id: null, cadence: 'monthly', day_of_month: day, month_of_year: null, start_on: '2024-01-01', end_on: null, is_active: true, is_subscription: false, sort_order: n })
  const recurring = [rec(1, 'Rent', 15000, 20), rec(2, 'Energy', 2400, 25), rec(3, 'Phone', 700, 3), rec(4, 'Internet', 600, 5), rec(5, 'Software', 450, 8, 'optional'), rec(6, 'Gym', 1100, 10, 'optional'), rec(7, 'Streaming', 330, 17, 'optional'), rec(8, 'Insurance', 1900, 28)]
  const planned = [
    { id: 'p1', name: 'Dentist', amount: 2500, category_id: null, kind: 'expense', priority: 'mandatory', due_on: addDays(today, 4), note: null, cycle_start: iso(cyc.start), tag: null, created_at: '' },
    { id: 'p2', name: 'Late snacks', amount: 420, category_id: null, kind: 'expense', priority: 'optional', due_on: null, note: null, cycle_start: iso(cyc.start), tag: 'regret', created_at: '' },
    { id: 'p3', name: 'Headphones', amount: 3200, category_id: null, kind: 'expense', priority: 'optional', due_on: null, note: null, cycle_start: iso(cyc.start), tag: 'functional', created_at: '' },
  ]
  const cycleIncome = [{ id: 'ci1', cycle_start: iso(cyc.start), expected_income: 56000, label: 'Salary', note: null }]
  const tx = []
  for (let m = 1; m <= 9; m++) for (const d of debts) { const dt = new Date(new Date().getFullYear(), new Date().getMonth() - m, 12); tx.push({ id: id('t', tx.length), occurred_on: iso(dt), amount: d.monthly_payment, kind: 'debt_payment', debt_id: d.id, recurring_id: null, planned_id: null, category_id: null, goal_id: null }) }
  for (const x of recurring) if (x.day_of_month) { const due = new Date(cyc.start.getFullYear(), cyc.start.getMonth() + (x.day_of_month < cyc.start.getDate() ? 1 : 0), x.day_of_month); if (iso(due) < today) tx.push({ id: id('t', tx.length), occurred_on: iso(due), amount: x.amount, kind: 'expense', recurring_id: x.id, planned_id: null, debt_id: null, category_id: null, goal_id: null }) }
  for (const d of debts) { const due = new Date(cyc.start.getFullYear(), cyc.start.getMonth() + (d.due_day < cyc.start.getDate() ? 1 : 0), d.due_day); if (iso(due) < today) tx.push({ id: id('t', tx.length), occurred_on: iso(due), amount: d.monthly_payment, kind: 'debt_payment', debt_id: d.id, recurring_id: null, planned_id: null, category_id: null, goal_id: null }) }
  const rows = [], places = [['groceries', 'Fresh Market', 380, 900], ['groceries', 'Corner Shop', 90, 260], ['eating out', 'Burger Place', 240, 520], ['eating out', 'Corner Cafe', 70, 160], ['transport', 'City Transit', 40, 120], ['transport', 'Quick Taxi', 160, 420], ['shopping', 'Online Shop', 300, 1800], ['entertainment', 'Cinema', 200, 420], ['health', 'Pharmacy', 90, 420]]
  const add = (day, hh, amount, category, description, internal = false, product = 'Current') => rows.push({ day, started: `${day}T${String(hh).padStart(2, '0')}:${String(Math.floor(r() * 60)).padStart(2, '0')}:00`, product, amount, balance: null, category, internal, state: 'COMPLETED', description })
  for (let k = 200; k >= 0; k--) {
    const day = addDays(today, -k)
    const n = r() < .55 ? 1 + Math.floor(r() * 2) : 0
    for (let j = 0; j < n; j++) { const p = places[Math.floor(r() * places.length)]; add(day, 8 + Math.floor(r() * 14), -Math.round(p[2] + r() * (p[3] - p[2])), p[0], p[1]) }
    if (k % 30 === 3) { add(day, 9, -330, 'subscriptions', 'Streaming Plus'); add(day, 9, -1100, 'health', 'Gym Club') }
    if (r() < .04) add(day, 1 + Math.floor(r() * 3), -Math.round(150 + r() * 300), 'eating out', 'Night Kebab')
    if (new Date(day + 'T12:00:00Z').getUTCDate() === 14) { add(day, 7, 56000, 'income', 'Employer Ltd'); add(day, 7, 5000, 'savings', 'To Savings', true, 'Savings') }
  }
  return { data: { profile: { user_id: 'demo', settings: {} }, debts, recurring, transactions: tx, planned, cycleIncome }, rev: { rows, sync: null, pockets: [{ name: 'Current', balance: 18400 }, { name: 'Savings', balance: 52000 }], asOf: today } }
}

/* ---------- data access ---------- */
const real = () => X.REAL.on
/* The rows of the last visit stay in this browser, so the page is there at once; the fresh ones replace them. */
const CK = 'mc-money-cache', whoami = () => JSON.stringify(X.REAL.me || '')
const readCache = () => { try { const c = JSON.parse(localStorage.getItem(CK) || 'null'); return c && c.me === whoami() ? c : null } catch { return null } }
const writeCache = () => { try { localStorage.setItem(CK, JSON.stringify({ me: whoami(), data: M.real, food: M.food })) } catch {} }
const late = (p) => Promise.race([p, new Promise((_, no) => setTimeout(() => no(new Error('No answer')), 15000))])
function fresh(data) {
  const was = M.real; M.real = data; M.fresh = true; writeCache()
  /* a device that saved from an older copy of the settings can drop rows of a map: put back what is newer here */
  for (const key of MAPS) { const now = mapIn(data, key), lost = Object.fromEntries(Object.entries(mapIn(was, key)).filter(([id, t]) => !now[id] || (t.at || 0) > (now[id].at || 0))); if (Object.keys(lost).length) saveMap(key, lost) }
}
function ensureRows() {
  if (!M.real) { const c = readCache(); if (c && c.data) { M.real = c.data; M.food = c.food } }
  if (M.fresh || M.loading || M.err) return
  M.loading = true
  late(X.REAL.mod.loadCompass()).then((r) => { if (r.ok) fresh(r.data); else M.err = r.message || r.reason }).catch((e) => { M.err = String((e && e.message) || e) }).then(() => { M.loading = false; X.render() })
}
/* ---------- maps by id in the profile settings: the Quarter page's own tasks (never in To do) and the challenges ---------- */
const MAPS = ['quarterTasks', 'challenges']
const mapIn = (d, key) => (d && d.profile && d.profile.settings && d.profile.settings[key]) || {}
const setMap = (d, key, patch) => { d.profile = d.profile || { settings: {} }; d.profile.settings = { ...(d.profile.settings || {}), [key]: { ...mapIn(d, key), ...patch } } }
const held = { quarterTasks: {}, challenges: {} }
let line = Promise.resolve()
function saveMap(key, patch) {
  if (!real()) { ensure(); setMap(D(), key, patch); X.render(); return Promise.resolve(true) }
  Object.assign(held[key], patch); X.render()
  const p = line.then(() => late(X.REAL.mod.moneyOp({ t: 'settings', patch: { [key]: patch } }))).catch((e) => ({ ok: false, message: String((e && e.message) || e) })).then((r) => {
    if (r.ok && M.real) { setMap(M.real, key, patch); writeCache() }
    for (const id of Object.keys(patch)) if (held[key][id] === patch[id]) delete held[key][id]
    if (!r.ok) X.toast('Not saved: ' + r.message)
    X.render(); return r.ok
  })
  line = p; return p
}
/** One change to one row of a map, made on the newest copy: the phone may have written to it since this page was opened. Shown at once. */
async function changeRow(key, id, make) {
  const now = () => ({ ...mapIn(D(), key), ...held[key] })[id]
  if (!real()) return saveMap(key, { [id]: make(now()) })
  const shown = make(now()), drop = () => { if (held[key][id] === shown) delete held[key][id] }
  held[key][id] = shown; X.render()
  const r = await late(X.REAL.mod.loadCompass()).catch((e) => ({ ok: false, message: String((e && e.message) || e) }))
  if (!r.ok) { drop(); X.toast('Not saved: ' + (r.message || r.reason)); X.render(); return false }
  drop(); fresh(r.data)
  const c = now(); return c ? saveMap(key, { [id]: make(c) }) : (X.render(), false)
}
function ensure() {
  if (!real()) { if (!M.demo) M.demo = demoData(); return }
  ensureRows()
  if (!M.rev && !M.revLoading) {
    M.revLoading = true
    X.REAL.mod.loadRevolut(addDays(todayISO(), -730)).catch((e) => ({ ok: false, message: String((e && e.message) || e) })).then((r) => { M.revLoading = false; M.rev = r.ok ? { rows: r.rows, sync: r.sync, pockets: r.pockets, asOf: (r.sync && r.sync.range_to) || todayISO() } : { rows: null, sync: null, pockets: [], asOf: todayISO(), err: r.message } ; X.render() })
  }
}
const D = () => (real() ? M.real : M.demo && M.demo.data)
const R = () => (real() ? M.rev : M.demo && M.demo.rev)
async function reload() { const r = await X.REAL.mod.loadCompass(); if (r.ok) fresh(r.data) }
let writing = false // a double click on Paid recorded the payment twice
async function write(op, local, msg) {
  if (writing) return false
  writing = true
  try { return await writeNow(op, local, msg) } finally { writing = false }
}
async function writeNow(op, local, msg) {
  if (!real()) { local(); X.render(); if (msg) X.toast(msg); return true }
  if (!X.REAL.write) { X.toast('Saving is off. Use Allow saving in the bar to change Money.'); return false }
  const r = await X.REAL.mod.moneyOp(op)
  if (!r.ok) { X.toast('Could not save: ' + r.message); return false }
  await reload(); X.render(); if (msg) X.toast(msg); return r.row || true
}

/* ---------- derived ---------- */
function calc() {
  const d = D(), S = X.S, rv = R(), today = todayISO()
  const settings = (d.profile && d.profile.settings) || {}
  const off = S.moff || 0
  const cycle = cycleForKey(addMonthsToKey(activeCycleKey(d.profile), off))
  const skips = (settings.skips && settings.skips[cycle.key]) || []
  const dismissed = new Set(Object.values(settings.skips || {}).flat())
  const carry = (settings.carryover && settings.carryover[cycle.key]) || 0
  const income = resolveCycleIncome(cycle, d.cycleIncome).amount
  const items = cycleChecklist(d.recurring, d.planned, d.debts, d.transactions, cycle, income, dismissed).items
  const asOf = rv ? rv.asOf : today
  const last = new Date(cycle.end); last.setDate(last.getDate() - 1)
  const from = iso(cycle.start), to = iso(last) < asOf ? iso(last) : asOf
  const s = split({ items, skips, income, carry, rows: rv ? rv.rows : null, from, to })
  return { d, rv, today, settings, off, cycle, skips, carry, income, items, s, from, to, asOf, nextKey: addMonthsToKey(activeCycleKey(d.profile), 1) }
}
function board(debts, tx) {
  const active = debts.filter((x) => x.status === 'active')
  const lines = active.map((x) => { const v = debtView(x, tx), base = Math.max(x.original_amount ?? x.principal_start, x.principal_start), paid = Math.max(0, base - v.remaining); return { ...v, paid, progress: base > 0 ? Math.min(1, paid / base) : 0, base, name: x.name, sort: x.sort_order } }).filter((l) => l.remaining > 0).sort((a, b) => a.sort - b.sort)
  const free = debtFreeView(active, tx)
  return { lines, owed: lines.reduce((t, l) => t + l.remaining, 0), baseline: lines.reduce((t, l) => t + l.base, 0), paid: lines.reduce((t, l) => t + l.paid, 0), monthly: lines.reduce((t, l) => t + l.debt.monthly_payment, 0), freeDate: free.freeDate, freeMonths: free.freeMonths, stalled: free.stalled.map((x) => x.name) }
}

/* ---------- views ---------- */
const head = (t, extra = '') => `<div class="ch"><h3>${t}</h3>${extra}</div>`
const empty = (t) => `<p class="mn-empty">${t}</p>`
const part = (s) => ({ saved: s.saved, bills: s.bills, debt: s.debt, spent: s.spent, due: s.due, left: Math.max(0, s.left) })

function rowHtml(i, k) {
  const { I, esc } = X, late = i.overdue || (i.dueOn && dayDiff(k.today, i.dueOn) < 0 && !i.paid), skipped = k.skips.includes(i.id)
  const when = i.dueOn ? (dayDiff(k.today, i.dueOn) === 0 ? 'Today' : shortD(new Date(i.dueOn + 'T12:00:00'))) : i.source === 'unreasonable' ? (i.tag === 'regret' ? 'Regret' : 'Needed') : ''
  const acts = i.source === 'unreasonable'
    ? `<button class="mchip press${i.tag === 'regret' ? ' on' : ''}" data-act="m_tag" data-v="${i.link.planned_id}">${i.tag === 'regret' ? 'Regret' : 'Needed'}</button>`
    : i.paid ? `<button class="mx press" data-act="m_undo" data-v="${esc(i.id)}" aria-label="Undo paid" title="Undo">${I('chevl', 16)}</button>`
      : `<button class="mx press" data-act="m_skip" data-v="${esc(i.id)}" aria-label="${skipped ? 'Bring back' : 'Skip this cycle'}" title="${skipped ? 'Bring back' : 'Skip this cycle'}">${I(skipped ? 'plus' : 'x', 15)}</button><button class="mx ok press" data-act="m_pay" data-v="${esc(i.id)}" aria-label="Mark paid" title="Mark paid">${I('habits', 17)}</button>`
  return `<li class="mrow${i.paid ? ' paid' : ''}${skipped ? ' skip' : ''}" data-k="${esc(i.id)}"><button class="mn1 press" data-act="m_edit" data-v="${esc(i.id)}" aria-label="Edit ${esc(i.name)}"><b>${esc(i.name)}</b><small class="${late ? 'late' : ''}">${late ? 'Late, ' : ''}${esc(when)}${i.priority === 'optional' && i.source !== 'unreasonable' ? ', optional' : ''}${skipped ? ', skipped' : ''}</small></button><span class="mamt${i.kind === 'debt_payment' ? ' debt' : ''}">${czk(i.amount)}</span><span class="macts">${acts}</span></li>`
}
const foot = (...b) => `<div class="mfoot">${b.map(([a, l, v]) => `<button class="pill m press" data-act="m_open" data-v="${a}">${l}</button>`).join('')}</div>`
const lineH = (l, v, sign, cls = '') => `<li class="${cls}"><span>${l}</span><span class="mamt">${sign && v !== 0 ? sign : ''}${czk(Math.abs(v))}</span></li>`

/* a cycle nobody has added income to is not short, the figure is what the income has to be */
const noInc = (k) => k.s.left < 0 && !(k.income > 0)
const leftName = (k) => (noInc(k) ? 'Income needed' : k.s.left < 0 ? 'Short at payday' : 'Left at payday')
function detail(k) {
  const { s, items, skips, d } = k, sel = X.S.msel || 'due', rowOf = (i) => rowHtml(i, k)
  const fig = (v, c = '') => `<span class="mfig ${c}">${czk(v)}</span>`
  if (sel === 'due') { const open = items.filter((i) => !i.paid && i.source !== 'unreasonable'); return head('Still due', fig(s.due)) + `<div class="msc">${open.length ? `<ul class="mrows">${open.filter((i) => !skips.includes(i.id)).map(rowOf).join('')}${open.filter((i) => skips.includes(i.id)).map(rowOf).join('')}</ul>` : empty('Everything this cycle is paid.')}${foot(['oneoff:new', 'Add a one-off'], ['list:bill', 'Edit bills'])}</div>` }
  if (sel === 'bills') { const p = items.filter((i) => i.paid && i.kind !== 'debt_payment' && i.source !== 'unreasonable' && !skips.includes(i.id)); return head('Bills paid', fig(s.bills)) + `<div class="msc">${p.length ? `<ul class="mrows">${p.map(rowOf).join('')}</ul>` : empty('No bill marked paid yet this cycle.')}${foot(['list:bill', 'Edit bills'], ['list:oneoff', 'One-offs'])}</div>` }
  if (sel === 'debt') { const all = items.filter((i) => i.kind === 'debt_payment'), p = all.filter((i) => i.paid), open = all.filter((i) => !i.paid); return head('Debt paid', fig(s.debt)) + `<div class="msc">${p.length ? `<ul class="mrows">${p.map(rowOf).join('')}</ul>` : empty(all.length ? 'No debt payment made yet this cycle.' : 'No debt payment falls in this cycle.')}${open.length ? `<h4 class="msub">Not paid yet</h4><ul class="mrows">${open.map(rowOf).join('')}</ul>` : ''}${foot(['list:debt', 'Edit debts'], ['debt:new', 'Add a debt'])}</div>` }
  if (sel === 'spent') {
    const imp = items.filter((i) => i.source === 'unreasonable'), days = Math.max(0, dayDiff(k.from, k.to) + 1)
    const a = k.rv && k.rv.rows && days > 0 ? analyse(k.rv.rows, k.to, days) : null
    return head('Spent', fig(s.spent)) + `<div class="msc">${days > 0 && s.spent > 0 ? `<p class="mlead">Outside bills and debt, ${czk(s.spent / days)} a day over ${days} ${days === 1 ? 'day' : 'days'}.</p>` : ''}${a && a.cats.length ? catBars(a, 5, false) : ''}${!k.rv || !k.rv.rows ? empty('No statement yet. Run /revolut-sync to see where it went.') : ''}<h4 class="msub">Impulse buys</h4>${imp.length ? `<ul class="mrows">${imp.map(rowOf).join('')}</ul>` : empty('None logged this cycle.')}${foot(['impulse:new', 'Log an impulse buy'])}</div>`
  }
  if (sel === 'saved') return head('Saved', fig(s.saved, 'good')) + `<div class="msc"><ul class="msum">${s.pocketMoves !== 0 ? lineH('Moved to savings pockets', s.pocketMoves) : ''}${s.invested > 0 ? lineH('Invested', s.invested) : ''}${s.savedItems > 0 ? lineH('Savings payments ticked', s.savedItems) : ''}${s.saved === 0 ? `<li>${empty('Nothing moved to savings this cycle.')}</li>` : ''}</ul>${k.rv && k.rv.pockets.length ? `<h4 class="msub">Pockets</h4><ul class="msum">${k.rv.pockets.map((p) => lineH(X.esc(p.name), p.balance)).join('')}</ul>` : ''}</div>`
  const inc = d.cycleIncome.filter((ci) => ci.cycle_start >= k.from && ci.cycle_start < iso(k.cycle.end))
  const short = s.left < 0
  return head(leftName(k), fig(Math.abs(s.left), short && !noInc(k) ? 'bad' : 'good')) + `<div class="msc"><ul class="msum">${inc.map((ci) => lineH(X.esc(ci.label || 'Income'), ci.expected_income, '+')).join('')}${inc.length ? '' : `<li>${empty('No income set for this cycle.')}</li>`}${s.carry !== 0 ? lineH('Carried in', s.carry, s.carry < 0 ? '-' : '+') : ''}${s.saved > 0 ? lineH('Saved', s.saved, '-') : ''}${s.bills > 0 ? lineH('Bills paid', s.bills, '-') : ''}${s.debt > 0 ? lineH('Debt paid', s.debt, '-') : ''}${s.spent > 0 ? lineH('Spent', s.spent, '-') : ''}${s.due > 0 ? lineH('Still due', s.due, '-') : ''}${lineH(leftName(k), s.left, short ? '-' : '', 'tot')}</ul>${foot(['income:new', 'Add income'], ...inc.map((ci) => ['income:' + ci.id, 'Edit ' + X.esc(ci.label || 'income') + (inc.filter((x) => (x.label || '') === (ci.label || '')).length > 1 ? ', ' + czk(ci.expected_income) : '')]))}</div>`
}
function catBars(a, max, compare) {
  const top = a.cats[0] ? a.cats[0].spending : 1
  return `<ul class="mcats">${a.cats.slice(0, max).map((c, i) => `<li style="--i:${i}"><span class="mcn">${X.esc(cap(c.category))}</span><span class="mamt">${czk(c.spending)}</span><span class="mbar"><i style="transform:scaleX(${(c.spending / top).toFixed(3)})"></i></span><small>${Math.round(c.share * 100)}%${compare && c.deltaPct !== null ? `, ${c.deltaPct > 0 ? 'up' : 'down'} ${Math.round(Math.abs(c.deltaPct) * 100)}%` : ''}</small></li>`).join('')}</ul>`
}
function next7(k) {
  const n = k.items.filter((i) => !i.paid && i.source !== 'unreasonable' && !k.skips.includes(i.id) && (i.overdue || (i.dueOn && dayDiff(k.today, i.dueOn) <= 7))).sort((a, b) => (a.dueOn || '').localeCompare(b.dueOn || ''))
  const sum = n.reduce((t, i) => t + i.amount, 0)
  return head('Next 7 days', n.length ? `<span class="mfig sm">${czk(sum)}</span>` : '') + `<div class="msc">${n.length ? `<ul class="mrows">${n.map((i) => rowHtml(i, k)).join('')}</ul>` : empty('Nothing due in the next 7 days.')}</div>`
}
function owed(k) {
  const b = board(k.d.debts, k.d.transactions), lines = [...b.lines].sort((a, c) => c.remaining - a.remaining)
  return head('Owed', lines.length ? `<span class="mfig sm bad">${czk(b.owed)}</span>` : '') + `<div class="msc">${lines.length ? `<p class="mlead">${b.freeDate ? `Debt free in ${monY(b.freeDate)} at ${czk(b.monthly)} a month.` : `No debt-free date yet: ${b.stalled.length === 1 ? 'one debt has' : b.stalled.length + ' debts have'} no payment that clears it.`}</p><div class="mowe">${lines.map((l, i) => `<i style="flex-grow:${l.remaining};background:${DTONE[Math.min(i, 4)]}" title="${X.esc(l.name)} ${czk(l.remaining)}"></i>`).join('')}</div><ul class="mdl">${lines.map((l, i) => `<li class="clk" tabindex="0" data-act="m_open" data-v="debt:${l.debt.id}"><span class="mdn"><i style="background:${DTONE[Math.min(i, 4)]}"></i>${X.esc(l.name)}</span><b>${czk(l.remaining)}</b><small>${l.debt.monthly_payment > 0 ? czk(l.debt.monthly_payment) + ' a month' + (l.payoffDate ? ', clear ' + monY(l.payoffDate) : '') : 'No payment set'}</small></li>`).join('')}</ul>` : empty('No open debts.')}${foot(['debt:new', 'Add a debt'], ['import:new', 'Paste a list'])}</div>`
}
function cycleTab(k) {
  const { s, cycle, today } = k, sel = X.S.msel || 'due', v = part(s), tot = Math.max(1, s.total, PARTS.reduce((t, p) => t + v[p.id], 0)), now = k.off === 0
  const t = new Date(today + 'T12:00:00'), daysLeft = Math.max(1, dayDiff(today, iso(cycle.end))), cur = k.rv && k.rv.pockets.find((p) => p.name === 'Current'), short = s.left < 0
  /* the balance is as old as the last sync: what he ticked as paid after it has left the account too */
  const at = k.rv && k.rv.sync && Date.parse(k.rv.sync.synced_at), since = !cur ? 0 : k.d.transactions.filter((x) => x.kind !== 'income' && (at && x.created_at ? Date.parse(x.created_at) > at : x.occurred_on >= k.rv.asOf)).reduce((n, x) => n + Number(x.amount || 0), 0), has = cur ? cur.balance - since : 0
  /* the plan can still look fine while the account cannot pay what is due: say which is which, and offer no daily spend */
  const thin = now && cur && !short && s.left > 0 && v.due > 0 && has < v.due
  /* a day's spend is only what the account really has free after the bills, when that is less than the plan */
  const free = cur ? Math.min(s.left, has - v.due) : s.left
  const gap = tot - PARTS.reduce((a, p) => a + v[p.id], 0)
  return `<div class="in mn mn-cycle"><section class="card g mnhead" style="--i:1">
  <div class="mntop"><div class="mdate">${now ? `<b class="cond num">${t.getDate()}</b><span><strong>${t.toLocaleDateString('en-GB', { weekday: 'long' })}</strong>${daysLeft} ${daysLeft === 1 ? 'day' : 'days'} to payday</span>` : `<span><strong>${shortD(cycle.start)} to ${shortD(cycle.end)}</strong>${cycle.start > t ? 'A cycle ahead' : 'A past cycle'}</span>`}</div>
  <div class="mleft"><small>${leftName(k)}</small><b class="cond num ${short && !noInc(k) ? 'bad' : ''}">${czk(Math.abs(s.left))}</b>${noInc(k) ? `<small>${iso(cycle.end) <= iso(t) ? 'no income added' : 'no income added yet'}</small>` : thin ? '<small>on paper, Current is short</small>' : now && !short && s.left > 0 ? `<small>${czk(Math.max(0, free) / daysLeft)} a day ${free < s.left ? 'from what Current has free' : 'until payday'}</small>` : ''}</div>
  ${cur && now ? `<div class="mnow"><small>In Current</small><b>${czk(has)}</b>${since > 0 ? `<small>${czk(cur.balance)} at the last sync, ${czk(since)} paid since</small>` : ''}${v.due > 0 ? `<small class="${has < v.due ? 'warn' : 'fine'}">${has < v.due ? `${czk(v.due - has)} short of the ${czk(v.due)} still due` : `Covers the ${czk(v.due)} still due`}</small>${thin ? `<small>To end with ${czk(s.left)}, ${czk(s.left + v.due - has)} more has to come in</small>` : ''}` : ''}</div>` : ''}
  <div class="mcyc"><button class="mx press" data-act="m_prev" aria-label="Previous cycle">${X.I('chevl', 16)}</button><span>${shortD(cycle.start)} to ${shortD(cycle.end)}</span><button class="mx press" data-act="m_next" aria-label="Next cycle">${X.I('arrow', 16)}</button>${now ? '' : `<button class="mchip press" data-act="m_now">This cycle</button>`}</div></div>
  <div class="msplit" role="tablist">${PARTS.map((p) => `<button class="mseg press${sel === p.id ? ' on' : ''}" data-act="m_sel" data-v="${p.id}" role="tab" aria-selected="${sel === p.id}" aria-label="${p.name} ${czk(v[p.id])}" style="flex-grow:${v[p.id]};background:${TONE[p.id]};display:${v[p.id] > 0 ? 'block' : 'none'}"></button>`).join('')}${gap > 0 ? `<span style="flex-grow:${gap}"></span>` : ''}</div>
  <div class="mleg">${PARTS.map((p) => `<button class="mlg press${sel === p.id ? ' on' : ''}" data-act="m_sel" data-v="${p.id}" aria-pressed="${sel === p.id}"><span><i style="background:${TONE[p.id]}"></i>${p.id === 'left' && short ? leftName(k) : p.name}</span><b>${czk(p.id === 'left' ? Math.abs(s.left) : v[p.id])}</b></button>`).join('')}</div></section>
  <div class="mncols"><section class="card g mncard" style="--i:2">${detail(k)}</section><div class="mnside">${now ? `<section class="card g mncard" style="--i:3">${next7(k)}</section>` : ''}<section class="card g mncard" style="--i:4">${owed(k)}</section></div></div></div>`
}

function bars(items, hi) {
  const max = Math.max(1, ...items.map((x) => x.v))
  return `<div class="mvb">${items.map((x, i) => `<div class="mvbar" title="${czk(x.v)}"><span><i class="${i === hi ? 'hi' : ''}" style="height:${Math.max(3, (x.v / max) * 100)}%"></i></span><small>${x.l}</small></div>`).join('')}</div>`
}
const CTONE = ['#ffffff', '#ffb27a', '#bcd7ff', '#ff8a4c', '#9fb4d6', 'rgba(255,255,255,.4)']
function dailySeries(rows, from, to, bucket) {
  const m = new Map()
  for (const r of rows) {
    if (r.day < from || r.day > to || !C.isReal(r) || r.category === 'investing') continue
    const o = r.amount < 0 ? -r.amount : (r.category === 'refund' && r.amount > 0 ? -r.amount : 0)
    if (o) m.set(r.day, (m.get(r.day) || 0) + o)
  }
  const out = []
  for (let d = from; d <= to; d = addDays(d, bucket)) {
    let v = 0; for (let i = 0; i < bucket; i++) { const x = addDays(d, i); if (x <= to) v += m.get(x) || 0 }
    out.push({ d, v, end: addDays(d, bucket - 1) < to ? addDays(d, bucket - 1) : to })
  }
  return out
}
const dlab = (d) => new Date(d + 'T12:00:00').toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric', month: 'short' })
function spendTab(k) {
  const rv = k.rv, days = +(X.S.mper || '30')
  const card = (inner, i = 1, cls = '') => `<section class="card g mncard ${cls}" style="--i:${i}">${inner}</section>`
  if (!rv || !rv.rows) return `<div class="in mn">${card(head('Spending') + empty(real() ? (rv && rv.err ? 'Could not load the statement: ' + X.esc(rv.err) : 'Loading the statement') : 'No statement.'))}</div>`
  const a = analyse(rv.rows, rv.asOf, days)
  if (a.cur.spending <= 0) return `<div class="in mn">${card(head('Spending') + empty('No spending in this period.'))}</div>`
  const hb = habits(rv.rows, a, days).filter((h) => h.id !== 'pace'), cutSum = a.cuts.reduce((t, c) => t + c.monthly, 0)
  const ch = a.prev.spending > 0 ? (a.cur.spending - a.prev.spending) / a.prev.spending : null
  const order = [1, 2, 3, 4, 5, 6, 0], wd = order.map((d) => a.pattern.weekday[(d + 6) % 7]), wdMax = wd.reduce((m, w, i, ar) => (w.spending > ar[m].spending ? i : m), 0)
  const hMax = a.pattern.hours.reduce((m, v, i, ar) => (v > ar[m] ? i : m), 0), mTop = Math.max(1, ...a.frequent.slice(0, 6).map((m) => m.total)), cuts = a.cuts.slice(0, 8)
  const label = PER.find((p) => p[0] === String(days))[1]
  const bucket = days <= 90 ? 1 : 7, ser = dailySeries(rv.rows, a.from, a.to, bucket), sMax = Math.max(1, ...ser.map((x) => x.v)), avg = a.cur.spending / ser.length
  const top = a.cats.slice(0, 5), rest = a.cats.slice(5).reduce((t, c) => t + c.spending, 0), segs = [...top.map((c) => ({ n: cap(c.category), v: c.spending })), ...(rest > 0 ? [{ n: 'Other', v: rest }] : [])]
  const sum = segs.reduce((t, x) => t + x.v, 0) || 1; let acc = 0
  const conic = segs.map((x, i) => { const s0 = acc / sum * 100; acc += x.v; return `${CTONE[i]} ${s0.toFixed(2)}% ${(acc / sum * 100).toFixed(2)}%` }).join(',')
  const stat = (l, v, sub = '', c = '') => `<div class="mstat"><small>${l}</small><b class="num ${c}">${v}</b>${sub ? `<em>${sub}</em>` : ''}</div>`
  const net = a.cur.net
  const hero = `<section class="card g mnspend" style="--i:1">
    <div class="msL"><span class="meye">Spent in ${label}</span><div class="mhero cond num">${czk(a.cur.spending)}</div>${ch !== null ? `<span class="mdelta ${ch > 0 ? 'up' : 'dn'}">${ch > 0 ? 'Up' : 'Down'} ${Math.round(Math.abs(ch) * 100)}% on the period before</span>` : ''}
    <div class="mstats">${stat('A day', czk(a.cur.avgDaily))}${stat('Came in', czk(a.cur.income))}${stat(net >= 0 ? 'Balance grew' : 'Balance fell', czk(Math.abs(net)), '', net >= 0 ? '' : 'bad')}${stat('Invested', czk(a.cur.invested))}</div></div>
    <div class="msM"><div class="mdonut" style="--bg:conic-gradient(${conic})"><div><b class="cond num">${Math.round((segs[0].v / sum) * 100)}%</b><small>${X.esc(segs[0].n)}</small></div></div><ul class="mdleg">${segs.map((x, i) => `<li title="${czk(x.v)}"><i style="background:${CTONE[i]}"></i><span>${X.esc(x.n)}</span><b>${Math.round(x.v / sum * 100)}%</b></li>`).join('')}</ul></div>
    <div class="msR"><div class="mchead"><span class="meye">${bucket === 1 ? 'Every day' : 'Every week'}</span><span class="meye">Most ${czk(sMax)}</span></div><div class="mdays${bucket === 1 && ser.length > 45 ? ' tight' : ''}" style="--n:${ser.length}">${ser.map((x, i) => `<span class="mdc" data-t="${bucket === 1 ? dlab(x.d) : dlab(x.d) + ' to ' + dlab(x.end)}: ${czk(x.v)}" style="--h:${Math.max(2, (x.v / sMax) * 100).toFixed(1)}%;--i:${i}"><i class="${x.v > avg * 1.8 ? 'hi' : ''}"></i></span>`).join('')}</div><div class="mxl"><small>${shortD(new Date(a.from + 'T12:00:00'))}</small><small>${shortD(new Date(a.to + 'T12:00:00'))}</small></div></div></section>`
  const cats = card(head('Categories', `<span class="mfig sm">${a.cats.length}</span>`) + `<div class="msc">${catBars(a, 14, true)}</div>`, 2)
  const pat = card(head('When you spend') + `<div class="msc"><h4 class="msub first">By weekday</h4>${bars(wd.map((w) => ({ l: w.name.slice(0, 3), v: w.spending })), wdMax)}<p class="mlead">${wd[wdMax].name}s are the heaviest, ${czk(wd[wdMax].spending)}.</p><h4 class="msub">By hour</h4>${bars(a.pattern.hours.map((v, h) => ({ l: h % 6 === 0 ? String(h) : '', v })), hMax)}<p class="mlead dim">Busiest hour: ${String(hMax).padStart(2, '0')}:00 to ${String((hMax + 1) % 24).padStart(2, '0')}:00.${a.pattern.nightDays ? ` ${a.pattern.nightDays} ${a.pattern.nightDays === 1 ? 'night' : 'nights'} with spending after midnight, ${czk(a.pattern.nightSpending)}.` : ''}</p>
    <h4 class="msub">Most often</h4>${a.frequent.length ? `<ul class="mfreq">${a.frequent.slice(0, 6).map((m) => `<li><b class="num">${m.n}<small>x</small></b><span>${X.esc(m.name)}</span><span class="mamt">${czk(m.total)}</span><i style="transform:scaleX(${(m.total / mTop).toFixed(3)})"></i></li>`).join('')}</ul>` : empty('Nothing paid twice in this period.')}</div>`, 3)
  const sav = card(head('Ways to save', cutSum > 0 ? `<span class="mfig sm good">${czk(cutSum)} a month</span>` : '') + `<div class="msc">${cuts.length ? `<ol class="mcuts">${cuts.map((c) => `<li class="mcut"><div><b>${X.esc(c.title)}</b><p>${X.esc(c.detail)}</p></div><span class="mamt">${czk(c.monthly)}<small>a month</small></span></li>`).join('')}</ol>` : empty('Nothing stands out to cut in this period.')}${hb.length ? `<h4 class="msub">Habits</h4><ul class="mhabs">${hb.map((h) => `<li class="mhab">${X.esc(h.text)}</li>`).join('')}</ul>` : ''}</div>`, 4)
  return `<div class="in mn mn-spend">${hero}<div class="mrow3">${cats}${pat}${sav}</div></div>`
}
function debtsTab(k) {
  const b = board(k.d.debts, k.d.transactions), fr = C.debtFreedom(k.d.debts, k.d.transactions), run = debtRunway(k.d.debts, k.d.transactions)
  const lines = b.lines
  return `<div class="in mn mn-debts"><section class="card g mncard" style="--i:1">${head('Debts', lines.length ? `<span class="mfig sm bad">${czk(b.owed)}</span>` : '')}<div class="msc">${lines.length ? `<ul class="mdebts">${lines.map((l, i) => `<li class="clk" tabindex="0" data-act="m_open" data-v="debt:${l.debt.id}"><div class="mdh"><b>${X.esc(l.name)}</b><span class="mamt">${czk(l.remaining)}</span></div><div class="mpb"><i style="transform:scaleX(${l.progress.toFixed(3)});background:${DTONE[Math.min(i, 4)]}"></i></div><small>${Math.round(l.progress * 100)}% paid, ${czk(l.paid)} of ${czk(l.base)}${l.debt.creditor ? ', ' + X.esc(l.debt.creditor) : ''}</small><small>${l.debt.monthly_payment > 0 ? czk(l.debt.monthly_payment) + ' a month' + (l.payoffDate ? ', clear ' + monY(l.payoffDate) : l.monthsLeft === Infinity ? ', never clears at this payment' : '') : 'No monthly payment set'}${l.debt.interest_rate ? ', ' + l.debt.interest_rate + '% interest' : ''}</small></li>`).join('')}</ul>` : empty('No open debts.')}${foot(['debt:new', 'Add a debt'], ['import:new', 'Paste a list'], ['list:debt', 'Edit debts'])}</div></section>
  <section class="card g mncard" style="--i:2">${head('Debt free')}<div class="msc"><span class="meye">${b.freeDate ? 'Debt free in' : 'No debt-free date yet'}</span><div class="mhero cond num">${b.freeDate ? monY(b.freeDate) : '-'}</div><p class="mlead">${czk(b.monthly)} a month goes to debt. ${b.stalled.length ? `${b.stalled.map(X.esc).join(', ')} ${b.stalled.length === 1 ? 'has' : 'have'} no payment that clears ${b.stalled.length === 1 ? 'it' : 'them'}.` : ''}</p>
  <div class="mpb big"><i style="transform:scaleX(${fr.pct.toFixed(3)})"></i></div><small class="dim">${Math.round(fr.pct * 100)}% of ${czk(fr.baseline)} paid so far</small>
  <h4 class="msub">Payment runway</h4>${run.milestones.length ? `<ul class="mrun">${run.milestones.map((m) => `<li><span class="mamt">${monY(m.date)}</span><span><b>${X.esc(m.debtName)}</b> is cleared</span><small>${czk(m.freed)} a month freed, ${czk(m.totalAfter)} left to pay</small></li>`).join('')}</ul>` : empty('Nothing to schedule.')}</div></section></div>`
}


/* ---------- sheets (add and edit) ---------- */
let SH = null
const KINDS = { structured: 'Loan', unstructured: 'Overdue', personal: 'Personal', tax: 'Tax' }
const TB = { compass_recurring: 'recurring', compass_planned: 'planned', compass_cycle_income: 'cycleIncome', compass_debts: 'debts' }
const num = (t) => Number(String(t == null ? '' : t).replace(/\s/g, '').replace(',', '.')) || 0
function parseDate(t) {
  t = String(t || '').trim(); if (/^\d{4}-\d{2}-\d{2}$/.test(t)) return t
  const m = t.match(/^(\d{1,2})[./-](\d{1,2})(?:[./-](\d{2,4}))?$/); if (!m) return null
  let y = m[3] ? +m[3] : new Date().getFullYear(); if (y < 100) y += 2000
  const d = new Date(y, +m[2] - 1, +m[1], 12); return isNaN(d) ? null : iso(d)
}
const fmtIn = (v) => (v === 0 || v ? String(v) : '')
function openSheet(spec) {
  const [k, id] = spec.split(':'), d = D(), f = {}
  if (k === 'bill') { const r = id !== 'new' && d.recurring.find((x) => x.id === id); Object.assign(f, { name: r ? r.name : '', amount: r ? fmtIn(r.amount) : '', cadence: r ? r.cadence : 'monthly', day: r && r.day_of_month ? String(r.day_of_month) : '1', priority: r ? r.priority : 'mandatory' }) }
  else if (k === 'oneoff') { const r = id !== 'new' && d.planned.find((x) => x.id === id); Object.assign(f, { name: r ? r.name : '', amount: r ? fmtIn(r.amount) : '', priority: r ? r.priority : 'mandatory', due: r && r.due_on ? r.due_on : todayISO() }) }
  else if (k === 'impulse') { const r = id !== 'new' && d.planned.find((x) => x.id === id); Object.assign(f, { name: r ? r.name : '', amount: r ? fmtIn(r.amount) : '', tag: r && r.tag ? r.tag : 'functional' }) }
  else if (k === 'income') { const r = id !== 'new' && d.cycleIncome.find((x) => x.id === id); Object.assign(f, { label: r ? r.label || '' : '', amount: r ? fmtIn(r.expected_income) : '' }) }
  else if (k === 'debt') { const r = id !== 'new' && d.debts.find((x) => x.id === id); Object.assign(f, { name: r ? r.name : '', creditor: r && r.creditor ? r.creditor : '', kind: r ? r.kind : 'structured', principal: r ? fmtIn(r.principal_start) : '', baseline: r ? fmtIn(r.original_amount ?? r.principal_start) : '', monthly: r ? fmtIn(r.monthly_payment) : '', due: r && r.due_day != null ? String(r.due_day) : '', rate: r ? fmtIn(r.interest_rate) : '' }) }
  else if (k === 'import') Object.assign(f, { text: '', kinds: {}, skip: {} })
  else if (k === 'end') Object.assign(f, { left: String(Math.round(calc().s.left)) })
  else if (k !== 'list') return
  SH = { k, id: id === 'new' ? null : id, f, arm: false }
}
function readSheet() {
  if (!SH) return
  document.querySelectorAll('.msh [data-f]').forEach((el) => { SH.f[el.dataset.f] = el.value })
}
const inp = (n, label, ph = '', mode = '') => `<label>${label}<input data-f="${n}" value="${X.esc(SH.f[n] ?? '')}" placeholder="${ph}" autocomplete="off"${mode ? ` inputmode="${mode}"` : ''}></label>`
const pills = (n, opts) => `<div class="pchs">${opts.map(([v, l]) => `<button type="button" class="pill ${SH.f[n] === v ? 'w' : 'm'} press" data-act="m_pill" data-v="${n}:${v}">${l}</button>`).join('')}</div>`
const btns = (label, del) => `<div class="pchs" style="margin-top:8px"><button class="pill w press" data-act="m_save">${label}</button><button class="pill m press" data-act="m_close">Cancel</button>${del ? `<button class="pill press pdel${SH.arm ? ' arm' : ''}" data-act="m_del">${SH.arm ? 'Tap again to delete' : 'Delete'}</button>` : ''}</div>`
function sheetHtml() {
  if (!SH) return ''
  const f = SH.f, d = D(), isNew = !SH.id, k = calc(); let title = '', body = ''
  if (SH.k === 'bill') { title = isNew ? 'New bill' : 'Edit bill'; body = `${inp('name', 'Name')}${inp('amount', 'Amount', '0', 'decimal')}<div class="plabel">How often</div>${pills('cadence', [['monthly', 'Monthly'], ['weekly', 'Weekly'], ['yearly', 'Yearly']])}${f.cadence === 'weekly' ? '' : inp('day', 'Day of the month', '1', 'numeric')}<div class="plabel">Priority</div>${pills('priority', [['mandatory', 'Mandatory'], ['optional', 'Optional']])}${btns(isNew ? 'Add bill' : 'Save', !isNew)}` }
  else if (SH.k === 'oneoff') { title = isNew ? 'New one-off' : 'Edit one-off'; body = `${inp('name', 'Name')}${inp('amount', 'Amount', '0', 'decimal')}${inp('due', 'Due on', '25/12 or 2026-12-25')}<div class="plabel">Priority</div>${pills('priority', [['mandatory', 'Mandatory'], ['optional', 'Optional']])}${btns(isNew ? 'Add one-off' : 'Save', !isNew)}` }
  else if (SH.k === 'impulse') { title = isNew ? 'Log an impulse buy' : 'Edit impulse buy'; body = `${inp('name', 'What was it')}${inp('amount', 'Amount', '0', 'decimal')}<div class="plabel">Was it needed</div>${pills('tag', [['functional', 'Needed'], ['regret', 'Regret']])}${btns(isNew ? 'Log it' : 'Save', !isNew)}` }
  else if (SH.k === 'income') { title = isNew ? 'Add income' : 'Edit income'; body = `<p class="sub">For the cycle ${shortD(k.cycle.start)} to ${shortD(k.cycle.end)}.</p>${inp('label', 'Label', 'Salary')}${inp('amount', 'Expected amount', '0', 'decimal')}${btns(isNew ? 'Add income' : 'Save', !isNew)}` }
  else if (SH.k === 'debt') { title = isNew ? 'New debt' : 'Edit debt'; body = `${inp('name', 'Name')}${inp('creditor', 'Lender', 'Bank, person')}<div class="plabel">Type</div>${pills('kind', Object.entries(KINDS))}${inp('principal', 'Balance owed', '0', 'decimal')}${inp('baseline', 'Started at', f.principal || 'same as the balance', 'decimal')}<p class="sub" style="margin:-4px 2px 0;font-size:12.5px">What it was before you paid anything. Progress is measured from here.</p>${inp('monthly', 'Monthly payment, 0 if no plan yet', '0', 'decimal')}${inp('due', 'Day of the month it is due, optional', '', 'numeric')}${inp('rate', 'Interest per year in percent, optional', '0', 'decimal')}${btns(isNew ? 'Add debt' : 'Save', !isNew)}` }
  else if (SH.k === 'end') { const nk = cycleForKey(k.nextKey); title = 'End this cycle'; body = `<p class="sub">Move to ${shortD(nk.start)} to ${shortD(nk.end)}. How much money do you actually have left? It rolls into the next cycle as money carried in. Anything still unpaid carries over as overdue. Nothing is deleted.</p>${inp('left', 'Money left right now', '0', 'decimal')}<div class="pchs" style="margin-top:8px"><button class="pill w press" data-act="m_save">End cycle</button><button class="pill m press" data-act="m_close">Not yet</button></div>` }
  else if (SH.k === 'import') {
    const byName = new Map(d.debts.filter((x) => x.status === 'active').map((x) => [x.name.toLowerCase().replace(/\s+/g, ' ').trim(), x]))
    const rows = importRows(byName), usable = rows.filter((r) => r.amount !== null && !r.skip)
    title = 'Paste your debts'
    body = `<p class="sub">One debt per line, name then amount. This sets the balance and the baseline progress is measured from, counting from today. Monthly payments stay at zero until you set them.</p><label>Debts<textarea data-f="text" rows="6" spellcheck="false" placeholder="Credit card: 45 000 Kc&#10;Car loan: 120 000">${X.esc(f.text)}</textarea></label>${rows.length ? `<ul class="mimp">${rows.map((r) => `<li class="${r.amount === null || r.skip ? 'off' : ''}"><span>${X.esc(r.name)}<small>${r.amount === null ? 'no amount on this line' : r.match ? 'updates ' + X.esc(r.match.name) : 'new debt'}</small></span>${r.amount === null ? '' : `<button type="button" class="pill m press" data-act="m_kindrow" data-v="${r.i}">${KINDS[r.kind]}</button><b>${czk(r.amount)}</b><button type="button" class="mx press" data-act="m_skiprow" data-v="${r.i}" aria-label="${r.skip ? 'Include' : 'Skip'}">${X.I(r.skip ? 'plus' : 'x', 15)}</button>`}</li>`).join('')}</ul>` : ''}<div class="pchs" style="margin-top:8px"><button class="pill w press" data-act="m_save"${usable.length ? '' : ' disabled'}>Save ${usable.length || ''} ${usable.length === 1 ? 'debt' : 'debts'}</button><button class="pill m press" data-act="m_close">Cancel</button></div>`
  } else if (SH.k === 'list') {
    const kind = SH.id, rows = kind === 'bill' ? d.recurring.filter((r) => r.is_active).map((r) => [r.id, r.name, r.cadence, czk(r.amount)])
      : kind === 'debt' ? d.debts.map((x) => [x.id, x.name, x.creditor || '', czk(x.monthly_payment) + ' a month'])
        : d.planned.filter((p) => p.due_on).map((p) => [p.id, p.name, p.due_on ? shortD(new Date(p.due_on + 'T12:00:00')) : '', czk(p.amount)])
    title = kind === 'bill' ? 'Bills' : kind === 'debt' ? 'Debts' : 'One-offs'
    body = `<ul class="mrows">${rows.map(([id, n, sub, amt]) => `<li class="mrow"><button class="mn1 press" data-act="m_open" data-v="${kind}:${id}"><b>${X.esc(n)}</b><small>${X.esc(sub)}</small></button><span class="mamt">${amt}</span><span></span></li>`).join('') || `<li>${empty('Nothing here yet.')}</li>`}</ul><div class="pchs" style="margin-top:8px"><button class="pill w press" data-act="m_open" data-v="${kind}:new">Add</button><button class="pill m press" data-act="m_close">Close</button></div>`
  }
  return `<div class="msh-bg"><div class="msh g" role="dialog" aria-label="${title}"><div class="pd"><div class="t"><h2>${title}</h2></div><button class="x press" data-act="m_close" aria-label="Close">${X.I('x', 16)}</button></div><div class="pform">${body}</div></div></div>`
}
function importRows(byName) {
  return C.parseDebtLines(SH.f.text || '').map((r, i) => { const match = byName.get(r.name.toLowerCase().replace(/\s+/g, ' ').trim()) || null; return { ...r, match, kind: SH.f.kinds[i] || (match && match.kind) || 'unstructured', skip: !!SH.f.skip[i], i } })
}
async function saveSheet() {
  readSheet(); if (!SH) return
  const f = SH.f, k = calc(), today = todayISO(), id = SH.id
  const ins = (table, row, defaults) => ({ op: id ? { t: 'upd', table, id, patch: row } : { t: 'ins', table, row: { ...defaults, ...row } }, local: () => { const L = D()[TB[table]]; if (id) Object.assign(L.find((x) => x.id === id), row); else L.push({ id: 'demo' + Math.random().toString(36).slice(2), ...defaults, ...row }) } })
  let w, msg
  if (SH.k === 'bill') {
    if (!f.name.trim() || num(f.amount) <= 0) return X.toast('Give it a name and an amount')
    w = ins('compass_recurring', { name: f.name.trim(), amount: num(f.amount), kind: 'expense', cadence: f.cadence, priority: f.priority, day_of_month: f.cadence === 'weekly' ? null : Math.min(31, Math.max(1, Math.round(num(f.day)) || 1)), is_active: true, ...(id ? {} : { start_on: today }) }, { category_id: null, debt_id: null, goal_id: null, month_of_year: null, end_on: null, is_subscription: false, sort_order: 99, start_on: today }); msg = 'Bill saved'
  } else if (SH.k === 'oneoff') {
    const due = parseDate(f.due); if (!f.name.trim() || num(f.amount) <= 0 || !due) return X.toast('Give it a name, an amount and a date like 25/12')
    w = ins('compass_planned', { name: f.name.trim(), amount: num(f.amount), kind: 'expense', priority: f.priority, due_on: due, cycle_start: iso(k.cycle.start) }, { category_id: null, note: null, tag: null, created_at: '' }); msg = 'One-off saved'
  } else if (SH.k === 'impulse') {
    if (!f.name.trim() || num(f.amount) <= 0) return X.toast('Give it a name and an amount')
    w = ins('compass_planned', { name: f.name.trim(), amount: num(f.amount), kind: 'expense', priority: 'optional', due_on: null, cycle_start: iso(k.cycle.start), tag: f.tag }, { category_id: null, note: null, created_at: '' }); msg = 'Logged'
  } else if (SH.k === 'income') {
    if (num(f.amount) <= 0) return X.toast('Enter the expected amount')
    w = ins('compass_cycle_income', { label: f.label.trim() || null, expected_income: num(f.amount), cycle_start: iso(k.cycle.start) }, { note: null }); msg = 'Income saved'
  } else if (SH.k === 'debt') {
    const p = num(f.principal); if (!f.name.trim() || p <= 0) return X.toast('Give it a name and a balance above 0')
    const b = num(f.baseline), dd = Math.round(num(f.due))
    const row = { name: f.name.trim(), creditor: f.creditor.trim() || null, kind: f.kind, principal_start: p, monthly_payment: num(f.monthly), original_amount: b >= p ? b : p, interest_rate: num(f.rate), due_day: f.due && dd ? Math.min(31, Math.max(1, dd)) : null }
    w = ins('compass_debts', { ...row, ...(id ? {} : { start_on: today, status: 'active' }) }, { start_on: today, status: 'active', sort_order: 99 }); msg = 'Debt saved'
  } else if (SH.k === 'end') {
    const v = num(f.left), nk = k.nextKey
    w = { op: { t: 'settings', patch: { carryover: { [nk]: v }, active_cycle: nk } }, local: () => { const s0 = D().profile.settings; D().profile.settings = { ...s0, carryover: { ...(s0.carryover || {}), [nk]: v }, active_cycle: nk } } }; msg = 'Cycle ended'
  } else if (SH.k === 'import') {
    const byName = new Map(D().debts.filter((x) => x.status === 'active').map((x) => [x.name.toLowerCase().replace(/\s+/g, ' ').trim(), x]))
    const use = importRows(byName).filter((r) => r.amount !== null && !r.skip); if (!use.length) return
    for (const r of use) {
      const row = r.match ? { principal_start: r.amount, original_amount: r.amount, kind: r.kind, start_on: today } : { name: r.name, creditor: null, kind: r.kind, principal_start: r.amount, original_amount: r.amount, monthly_payment: 0, interest_rate: 0, due_day: null, start_on: today, status: 'active' }
      const ok = await write(r.match ? { t: 'upd', table: 'compass_debts', id: r.match.id, patch: row } : { t: 'ins', table: 'compass_debts', row }, () => { const L = D().debts; if (r.match) Object.assign(r.match, row); else L.push({ id: 'demo' + Math.random().toString(36).slice(2), sort_order: 99, ...row }) })
      if (!ok) return
    }
    SH = null; X.S.moff = 0; X.render(); X.toast(`${use.length} ${use.length === 1 ? 'debt' : 'debts'} saved`); return
  } else return
  if (await write(w.op, w.local, msg)) { if (SH && SH.k === 'end') X.S.moff = 0; SH = null; X.render() }
}
async function delSheet() {
  if (!SH || !SH.id) return
  if (!SH.arm) { SH.arm = true; X.render(); return }
  const id = SH.id, k = SH.k
  const t = k === 'bill' ? ['compass_recurring', 'recurring'] : k === 'debt' ? ['compass_debts', 'debts'] : k === 'income' ? ['compass_cycle_income', 'cycleIncome'] : ['compass_planned', 'planned']
  const soft = k === 'bill'
  const ok = await write(soft ? { t: 'upd', table: t[0], id, patch: { is_active: false } } : { t: 'del', table: t[0], id }, () => { const d = D(); if (soft) d.recurring.find((x) => x.id === id).is_active = false; else d[t[1]] = d[t[1]].filter((x) => x.id !== id) }, 'Removed')
  if (ok) { SH = null; X.render() } else { SH.arm = false; X.render() }
}
function editItem(i) {
  const d = D()
  if (i.debtId && d.debts.some((x) => x.id === i.debtId)) return openSheet('debt:' + i.debtId)
  if (i.link.recurring_id) return openSheet('bill:' + i.link.recurring_id)
  if (i.link.planned_id) return openSheet((i.source === 'unreasonable' ? 'impulse:' : 'oneoff:') + i.link.planned_id)
}
if (typeof document !== 'undefined') {
  document.addEventListener('input', (e) => { const t = e.target.closest && e.target.closest('.msh [data-f]'); if (t && SH) { readSheet(); if (SH.k === 'import') X.render() } })
  document.addEventListener('click', (e) => { if (SH && e.target.classList && e.target.classList.contains('msh-bg')) { SH = null; X.render() } })
  document.addEventListener('keydown', (e) => { if (e.key === 'Escape' && SH) { SH = null; X.render(); e.stopPropagation() } }, true)
}

/* ---------- page, header, actions ---------- */
function tMoney() {
  ensure()
  const d = D()
  if (!d) return `<div class="in mn"><section class="card g mncard" style="--i:1">${head('Money')}${empty(M.err ? 'Could not load: ' + X.esc(M.err) : 'Loading')}${M.err ? '<button class="pill w press" data-act="m_retry">Try again</button>' : ''}</section></div>`
  const k = calc(), t = X.S.mt || 'cycle'
  const page = t === 'spend' ? spendTab(k) : t === 'debts' ? debtsTab(k) : cycleTab(k)
  return SH ? page.replace(/<\/div>$/, sheetHtml() + '</div>') : page
}
const TABS = [['cycle', 'This cycle', 'money'], ['spend', 'Spending', 'chart'], ['debts', 'Debts', 'flag']]
function slot() {
  const { I, S } = X, t = S.mt || 'cycle'
  const seg = `<div class="seg g hseg" data-seg role="tablist">${TABS.map(([k, l, ic]) => `<button class="press" role="tab" data-act="m_tab" data-v="${k}" aria-pressed="${t === k}" aria-label="${l}" title="${l}">${I(ic, 19)}<span>${l}</span></button>`).join('')}<i class="lens g"></i></div>`
  const per = t === 'spend' ? `<div class="seg g hseg mper" data-seg role="tablist">${PER.map(([k, l]) => `<button class="press" role="tab" data-act="m_per" data-v="${k}" aria-pressed="${(S.mper || '30') === k}">${l}</button>`).join('')}<i class="lens g"></i></div>` : ''
  const end = t === 'cycle' ? `<button class="g calbtn press" data-act="m_open" data-v="end:new">${I('sync', 19)}<span>End cycle</span></button>` : ''
  return syncLine() + seg + per + end
}

/* The statement's freshness, as V1 shows it beside the title: when it was synced, amber after three days. */
const when = (t) => new Date(t).toLocaleString('en-GB', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' })
function syncLine() {
  if (!real()) return `<span class="g nsync msync">Demo data</span>`
  const rv = M.rev
  if (!rv || rv.err) return ''
  if (!rv.sync) return `<span class="g nsync msync stale">Statement not synced yet. Run /revolut-sync.</span>`
  const stale = (Date.now() - Date.parse(rv.sync.synced_at)) / 3600000 > 72
  return `<span class="g nsync msync${stale ? ' stale' : ''}"${stale ? ' title="Older than three days. Run /revolut-sync."' : ''}>Statement synced ${when(rv.sync.synced_at)}</span>`
}

/* "Rent marked paid, 15 000 Kč" with an Undo, gone after four seconds (V1 money/parts.tsx Toast). It lives on
   <body>, outside the morphing page, so a re-render never drops it. */
let TO = null
function undoToast(msg, rowId, name) {
  let el = document.getElementById('mtoast')
  if (!el) {
    el = document.createElement('div'); el.id = 'mtoast'; el.className = 'toast g mtoast'; el.setAttribute('role', 'status')
    document.body.appendChild(el)
    el.addEventListener('click', (e) => {
      if (!e.target.closest('button')) return
      hideToast()
      const id = el.dataset.k, name = el.dataset.n // the very row that was just written, whatever month is open now
      if (id) write({ t: 'del', table: 'compass_transactions', id }, () => { const d = D(); d.transactions = d.transactions.filter((x) => x.id !== id) }, `${name} back to unpaid`)
    })
  }
  el.dataset.k = rowId; el.dataset.n = name
  el.innerHTML = `<span>${X.esc(msg)}</span><button type="button" class="press">Undo</button>`
  clearTimeout(TO); requestAnimationFrame(() => el.classList.add('on'))
  TO = setTimeout(hideToast, 4000)
}
function hideToast() { clearTimeout(TO); const el = document.getElementById('mtoast'); if (el) el.classList.remove('on') }
function act(a, v) {
  const S = X.S
  if (a === 'open') { openSheet(v); return }
  if (a === 'retry') { M.err = null; M.rev = null; return }
  if (a === 'close') { SH = null; return }
  if (a === 'pill') { readSheet(); const [n, val] = v.split(':'); SH.f[n] = val; return }
  if (a === 'kindrow') { readSheet(); const order = Object.keys(KINDS), cur = SH.f.kinds[v] || 'unstructured'; SH.f.kinds[v] = order[(order.indexOf(cur) + 1) % order.length]; return }
  if (a === 'skiprow') { readSheet(); SH.f.skip[v] = !SH.f.skip[v]; return }
  if (a === 'save') { saveSheet(); return 'async' }
  if (a === 'del') { delSheet(); return 'async' }
  if (a === 'edit') { const it = calc().items.find((i) => i.id === v); if (it) editItem(it); return }
  if (a === 'tab') { S.mt = v; return }
  if (a === 'per') { S.mper = v; return }
  if (a === 'sel') { S.msel = v; return }
  if (a === 'prev') { S.moff = (S.moff || 0) - 1; return }
  if (a === 'next') { S.moff = (S.moff || 0) + 1; return }
  if (a === 'now') { S.moff = 0; return }
  const k = calc(), it = k.items.find((i) => i.id === v)
  if (a === 'pay' && it) {
    const off = k.off, occurred_on = off === 0 ? k.today : off < 0 ? iso(new Date(k.cycle.end.getFullYear(), k.cycle.end.getMonth(), k.cycle.end.getDate() - 1)) : (it.dueOn || iso(k.cycle.start))
    const row = { kind: it.kind, amount: it.amount, occurred_on, recurring_id: it.link.recurring_id || null, planned_id: it.link.planned_id || null, debt_id: it.debtId, category_id: it.categoryId, goal_id: it.goalId, account_id: null }
    const did = 'demo' + Math.random().toString(36).slice(2)
    write({ t: 'ins', table: 'compass_transactions', row }, () => D().transactions.push({ id: did, merchant: null, note: null, ...row }))
      .then((ok) => { if (ok) undoToast(`${it.name} marked paid, ${czk(it.amount)}`, ok.id || did, it.name) }); return 'async'
  }
  if (a === 'undo' && it && it.paidTxId) { write({ t: 'del', table: 'compass_transactions', id: it.paidTxId }, () => { const d = D(); d.transactions = d.transactions.filter((x) => x.id !== it.paidTxId) }, `${it.name} back to unpaid`); return 'async' }
  if (a === 'skip') {
    const set = new Set(k.skips); set.has(v) ? set.delete(v) : set.add(v)
    write({ t: 'settings', patch: { skips: { [k.cycle.key]: [...set] } } }, () => { const d = D(); d.profile.settings = { ...d.profile.settings, skips: { ...(d.profile.settings.skips || {}), [k.cycle.key]: [...set] } } }); return 'async'
  }
  if (a === 'tag') {
    const p = k.d.planned.find((x) => x.id === v); if (!p) return
    const tag = p.tag === 'regret' ? 'functional' : 'regret'
    write({ t: 'upd', table: 'compass_planned', id: p.id, patch: { tag } }, () => { p.tag = tag }); return 'async'
  }
}
/* other devices write bills and debts too: read them again on wake and on Sync now */
let synced = 0
const again = async (k) => {
  if (!real() || writing || k === 'change' || (!['money', 'quarter', 'habits'].includes(X.S.p) && k !== 'force') || (k === 'tick' && Date.now() - synced < 120000)) return
  synced = Date.now(); await reload()
  if (k !== 'tick') { const r = await X.REAL.mod.loadRevolut(addDays(todayISO(), -730)); if (r.ok) M.rev = { rows: r.rows, sync: r.sync, pockets: r.pockets, asOf: (r.sync && r.sync.range_to) || todayISO() } }
  X.render()
}
/* what the Quarter page reads and writes: the same rows, the same save */
export const moneyStore = {
  get ready() { return !!X },
  get() { if (!X) return { d: null }; ensure(); return { d: D(), rv: R(), err: M.err, statement: !real() || !!M.rev, food: real() ? M.food : null, noRows: real() && !!M.rev && !M.rev.rows } },
  retry() { M.err = ''; if (X) X.render() },
  write: (op, local, msg) => write(op, local, msg),
  keepFood(n) { if (real() && M.food !== n) { M.food = n; if (M.real) writeCache() } },
  /** The rows of one settings map, or null while they are not read yet. */
  map(key) { if (!X) return null; if (real()) ensureRows(); else ensure(); return D() ? { ...mapIn(D(), key), ...(real() ? held[key] : {}) } : null },
  error: () => M.err,
  tasks() { return this.map('quarterTasks') || {} },
  saveMap, changeRow, saveTasks: (patch) => saveMap('quarterTasks', patch),
}
export function initMoney(ctx) { X = ctx; if (typeof window !== 'undefined') addEventListener('mc-sync', (e) => { again(e.detail).catch(() => {}) }); return { tMoney, slot, act, warm: () => { if (real()) ensureRows() } } }
