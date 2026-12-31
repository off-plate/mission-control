/* Habits, routines and quitting, on his real data (V1: src/habits.tsx, habits/row.tsx, habits/sheet.tsx,
   runner.tsx, habitrun.tsx, quitting.tsx). Every change is a connector operation through core.op, so a tick
   here is exactly the row V1 and the connector write. Derived numbers (streaks, days clean, periods) come
   from the connector's own helpers (core.M.ops_growth).

   Owns: habTab('habits'), habTab('quit'), habNew for those two, pane('habits'), and the write buttons of the
   Yesterday review (daily.js renders them with data-act="x_hab_yd*"). Sheets, menus, listboxes and the day
   picker live in one root on <body> (#hbroot), so no glass ancestor can trap their fixed position. */
import { core } from './core.js?v=312029x'

const PALETTE = ['#A3E635', '#A78BFA', '#38BDF8', '#F472B6', '#FB923C', '#2DD4BF', '#22D3EE', '#FACC15', '#4ADE80', '#818CF8', '#F87171', '#E879F9', '#60A5FA', '#34D399', '#F59E0B', '#FB7185', '#C084FC', '#5EEAD4', '#FDBA74', '#94A3B8']
const ICONS = {
  sun: '<circle cx="12" cy="12" r="4"/><path d="M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4"/>',
  cup: '<path d="M4 8h12v6a5 5 0 0 1-5 5H9a5 5 0 0 1-5-5z"/><path d="M16 10h2a2 2 0 0 1 0 4h-2M8 2v3M12 2v3"/>',
  focus: '<circle cx="12" cy="12" r="9"/><circle cx="12" cy="12" r="5"/><circle cx="12" cy="12" r="1"/>',
  bolt: '<path d="M13 2 4 14h7l-1 8 9-12h-7z"/>',
  clock: '<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/>',
  hourglass: '<path d="M6 2h12M6 22h12M7 2v4a5 5 0 0 0 10 0V2M7 22v-4a5 5 0 0 1 10 0v4"/>',
  wave: '<path d="M2 9c2-3 4-3 6 0s4 3 6 0 4-3 6 0M2 16c2-3 4-3 6 0s4 3 6 0 4-3 6 0"/>',
  heart: '<path d="M12 20s-7-4.4-9-9a4.5 4.5 0 0 1 9-3 4.5 4.5 0 0 1 9 3c-2 4.6-9 9-9 9z"/>',
  book: '<path d="M2 5h7a3 3 0 0 1 3 3v12a2 2 0 0 0-2-2H2zM22 5h-7a3 3 0 0 0-3 3v12a2 2 0 0 1 2-2h8z"/>',
  wallet: '<rect x="3" y="6" width="18" height="14" rx="2"/><path d="M16 13h2M3 10h18M6 6V4h11v2"/>',
  flag: '<path d="M5 22V4M5 4h11l-2 4 2 4H5"/>',
  calendar: '<rect x="3" y="5" width="18" height="16" rx="2"/><path d="M3 10h18M8 3v4M16 3v4"/>',
  checklist: '<path d="M3 6l2 2 3-3M3 13l2 2 3-3M11 7h10M11 14h10M11 20h10"/>',
  home: '<path d="M3 11 12 3l9 8M5 9v12h14V9"/>',
  bulb: '<path d="M9 18h6M10 22h4M12 2a7 7 0 0 0-4 12.7V17h8v-2.3A7 7 0 0 0 12 2z"/>',
  eye: '<path d="M2 12s4-7 10-7 10 7 10 7-4 7-10 7S2 12 2 12z"/><circle cx="12" cy="12" r="3"/>',
  note: '<path d="M5 3h10l4 4v14H5z"/><path d="M9 12h6M9 16h6M14 3v5h5"/>',
}
const UI = {
  hb_chk: '<path d="M5 12.5l4.2 4.2L19 7"/>',
  hb_chr: '<path d="m9 6 6 6-6 6"/>',
  hb_chd: '<path d="m6 9 6 6 6-6"/>',
  hb_ext: '<path d="M14 4h6v6M20 4l-9 9M18 14v6H4V6h6"/>',
  hb_undo: '<path d="M9 14 4 9l5-5"/><path d="M4 9h11a5 5 0 0 1 0 10h-3"/>',
  hb_lock: '<rect x="5" y="11" width="14" height="10" rx="2"/><path d="M8 11V7a4 4 0 0 1 8 0v4"/>',
  hb_cards: '<rect x="3" y="3" width="7.5" height="7.5" rx="2"/><rect x="13.5" y="3" width="7.5" height="7.5" rx="2"/><rect x="3" y="13.5" width="7.5" height="7.5" rx="2"/><rect x="13.5" y="13.5" width="7.5" height="7.5" rx="2"/>',
  hb_list: '<path d="M8 6h13M8 12h13M8 18h13M3.5 6h.01M3.5 12h.01M3.5 18h.01"/>',
  hb_prev: '<path d="m15 6-6 6 6 6"/>',
}
const FREQ = [['daily', 'Every day'], ['weekdays', 'Monday to Friday'], ['times-per-week', 'A few times a week'], ['weekly', 'Once a week'], ['monthly', 'Once a month']]
const PARTS = [['morning', 'Morning, 6 AM to noon'], ['noon', 'Noon, 12 to 2 PM'], ['afternoon', 'Afternoon, 2 to 6 PM'], ['evening', 'Evening, 6 PM to midnight'], ['', 'Any time']]
const CAD = [['daily', 'Every day'], ['prework', 'Weekdays, before work'], ['weekly', 'Once a week'], ['monthly', 'Once a month']]
const PER = [['day', 'a day'], ['week', 'a week'], ['month', 'a month']]
const MEAS = [['times', 'Times you do it'], ['minutes', 'Minutes of focus time'], ['amount', 'An amount, like ml or pages']]
const SLOTW = { morning: 'morning', noon: 'noon', afternoon: 'afternoon', evening: 'evening' }
const HEVY = 'workout / gym / fitness', CARDIO = 'bike / run / stairs'
const QUIT_MILES = [7, 30, 90, 100, 180, 365]
const WD = ['M', 'T', 'W', 'T', 'F', 'S', 'S']

let X = null, S0 = null, root = null, lastEl = null
const S = () => X.S
const esc = (s) => X.esc(String(s ?? ''))
const I = (n, s) => X.I(n, s)
const G = () => core.M.ops_growth
const hash = (s) => { let h = 2166136261; for (const c of String(s)) { h ^= c.charCodeAt(0); h = Math.imul(h, 16777619) } return h >>> 0 }
const colOf = (x) => (x.color && PALETTE.includes(String(x.color).toUpperCase()) ? x.color : PALETTE[hash(x.id) % PALETTE.length])
const icOf = (x) => (x.icon && ICONS[x.icon] ? x.icon : Object.keys(ICONS)[hash(x.name || x.title || x.id) % 17])
const icHtml = (k, s = 20) => `<svg class="ic" viewBox="0 0 24 24" style="width:${s}px;height:${s}px">${ICONS[k] || ICONS.checklist}</svg>`
const fmtD = (k) => { if (!k) return ''; const [y, m, d] = k.split('-').map(Number); return new Date(y, m - 1, d).toLocaleDateString('en-GB', { day: 'numeric', month: 'short' }) }
const fmtDY = (k) => { if (!k) return ''; const [y, m, d] = k.split('-').map(Number); return new Date(y, m - 1, d).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' }) }
const fmtMin = (m) => { m = Math.round(m); const h = Math.floor(m / 60), r = m % 60; return h && r ? `${h}h ${r}m` : h ? `${h}h` : `${r}m` }
const isHevy = (h) => String(h.name || '').trim().toLowerCase() === HEVY
const isCardio = (h) => String(h.name || '').trim().toLowerCase() === CARDIO
const plural = (n, w, ws) => `${n} ${n === 1 ? w : ws || w + 's'}`

/* ============================== the model, read fresh every render ============================== */
function model() {
  const b = core.blob(), g = G(), t = core.today()
  const habits = (b.habits || []).filter((h) => h && h.id && !h.archivedAt)
  const routines = (b.routines || []).filter((r) => r && r.id && !r.archivedAt)
  const log = (b.habitLog || []).filter(Boolean), slips = (b.slips || []).filter(Boolean)
  const days = new Map()
  for (const x of log) { let s = days.get(x.habitId); if (!s) days.set(x.habitId, (s = new Set())); s.add(x.day) }
  /* a habit whose routine was deleted stands on its own, it never disappears with it */
  const live = new Set(routines.map((r) => r.id)), alone = (h) => !h.folderId || !live.has(h.folderId)
  const kept = (id, d) => !!(days.get(id) && days.get(id).has(d))
  const driven = new Map(routines.filter((r) => r.habitId && (r.steps || []).length).map((r) => [r.habitId, r]))
  const own = new Set(routines.map((r) => r.habitId).filter(Boolean))
  const goalOn = new Map((b.goals || []).filter((x) => x && x.habitId && !x.closed).map((x) => [x.habitId, x]))
  const fs = (b.focusSessions || []).filter((s) => s && s.day === t)
  /* a measured habit counts its own space, a habit kept by the app counts all focus (V1) */
  const focusFor = (h) => fs.filter((s) => h.kind !== 'measured' || !h.space || !s.space || s.space === h.space).reduce((a, s) => a + (s.minutes || 0), 0)
  return { b, g, t, habits, routines, log, slips, days, kept, driven, own, alone, goalOn, focusFor, stepLog: b.stepLog || [] }
}
function track(m, h) {
  if (h.kind === 'break') return 'quit'
  if (h.measure === 'amount') return 'amount'
  if (isHevy(h) || isCardio(h)) return 'sealed'
  if (m.g.isAuto(h)) return 'auto'
  if (m.g.isCounted(h)) return 'count'
  return 'check'
}
const periodic = (h) => h.frequency === 'weekly' || h.frequency === 'monthly'
function countNow(m, h) { const per = h.per || 'day', r = m.g.periodRange(per, m.t); return { have: m.g.countIn(m.log, h.id, r.from, r.to), today: m.g.countIn(m.log, h.id, m.t, m.t), target: m.g.countTarget(h), per } }
const amountOn = (m, h, d) => m.log.filter((x) => x.habitId === h.id && x.day === d).reduce((a, x) => a + (x.v || 0), 0)
const needMin = (h) => h.dailyTargetMin ?? (h.auto && h.auto.minutes) ?? 60
/** Kept for the stretch it is judged on: today, or this week / month for a periodic habit. */
function doneNow(m, h) {
  const tr = track(m, h)
  if (tr === 'count') { const c = countNow(m, h); return c.have >= c.target }
  if (tr === 'amount') return amountOn(m, h, m.t) >= (h.targetAmount || 1)
  if (tr === 'auto') return m.kept(h.id, m.t) || m.focusFor(h) >= needMin(h)
  if (periodic(h)) return m.g.keptThisPeriod(h, m.log, m.t)
  return m.kept(h.id, m.t)
}
function freqLabel(h) {
  if (h.auto && h.auto.from === 'focus') return `${fmtMin(needMin(h))} of focus a day`
  if (h.kind === 'measured' && h.measure === 'times') return `${Math.max(1, h.targetCount || 1)}x ${(PER.find((p) => p[0] === (h.per || 'day')) || PER[0])[1]}`
  if (h.measure === 'amount') return `${h.targetAmount || 1} ${h.unit || ''} a day`
  if (h.kind === 'measured') return `${fmtMin(h.dailyTargetMin ?? 60)} a day`
  if (h.frequency === 'weekdays') return 'Mon to Fri'
  if (h.frequency === 'weekly') return 'Once a week'
  if (h.frequency === 'monthly') return 'Once a month'
  if (h.frequency === 'times-per-week') return `${Math.max(1, Math.min(7, h.targetPerWeek || 3))}x a week`
  return 'Every day'
}
/* V1 habits.tsx routineRecord: kept over due across the window, in the grain the cadence deserves. */
function startOf(m, back, step) {
  const g = m.g
  if (step === 'day') return g.addDays(m.t, -back)
  if (step === 'week') return g.addDays(g.mondayOf(m.t), -7 * back)
  const [y, mo] = m.t.split('-').map(Number); return new Date(Date.UTC(y, mo - 1 - back, 1)).toISOString().slice(0, 10)
}
function endOf(m, from, step) {
  if (step === 'day') return from
  if (step === 'week') return m.g.addDays(from, 6)
  const [y, mo] = from.split('-').map(Number); return new Date(Date.UTC(y, mo, 0)).toISOString().slice(0, 10)
}
const GRAIN = { week: { day: [7, 'days'], week: [1, 'week'], month: [1, 'month'] }, month: { day: [30, 'days'], week: [4, 'weeks'], month: [1, 'month'] }, year: { day: [52, 'weeks'], week: [52, 'weeks'], month: [12, 'months'] } }
function record(m, set, freq, win) {
  const base = freq === 'monthly' ? 'month' : freq === 'weekly' ? 'week' : 'day'
  const step = base === 'day' && win === 'year' ? 'week' : base
  const [n, unit] = GRAIN[win][base]
  let hit = 0, due = 0
  for (let i = 0; i < n; i++) {
    const a = startOf(m, i, step), z = endOf(m, a, step)
    if (step === 'day' && freq === 'weekdays' && core.M.weekdayIndex(a) >= 5) continue
    due++
    for (const k of set) if (k >= a && k <= z) { hit++; break }
  }
  return { hit, due, unit }
}
function folders(m) {
  return m.routines.map((r) => ({ r, list: m.habits.filter((h) => h.folderId === r.id).sort((a, b) => (a.folderOrder ?? 0) - (b.folderOrder ?? 0)) }))
    .sort((a, b) => Number(a.r.id === 'r-nightwork') + 2 * Number(a.r.id === 'r-evening') - Number(b.r.id === 'r-nightwork') - 2 * Number(b.r.id === 'r-evening'))
}
function folderDone(m, list) { const need = list.filter((h) => !h.optional); return { done: need.filter((h) => doneNow(m, h)).length, total: need.length } }
const folderFreq = (f) => (f.list[0] && f.list[0].frequency) || (f.r.cadence === 'weekly' ? 'weekly' : f.r.cadence === 'monthly' ? 'monthly' : f.r.cadence === 'prework' ? 'weekdays' : 'daily')
const onDemand = (f) => !!f.r.repeatable && f.r.cadence === 'daily'
function rolled(m, r) { return m.g.rollRoutine(JSON.parse(JSON.stringify(r)), m.t) }

/* ============================== ops ============================== */
async function run(name, args, after) {
  if (!core.ready) { X.toast('Still loading, one moment'); return { ok: false } }
  const r = await core.op(name, args)
  if (r && r.ok && after) after(r)
  draw()
  return r || { ok: false }
}

/* ============================== habit card ============================== */
function strip(m, h, win) {
  const g = m.g, tr = track(m, h), quit = tr === 'quit'
  const began = quit ? h.quitSince : h.startedOn
  const slipped = quit ? new Set(m.slips.filter((s) => s.habitId === h.id).map((s) => s.day)) : null
  const isKept = (d) => quit ? (!!began && d >= began && d <= m.t && !slipped.has(d)) : m.kept(h.id, d)
  const handTick = tr === 'check'
  const todayHeld = m.driven.has(h.id) || (!!g.habitGate(h) && g.habitLocked(h, m.stepLog, m.t)) || !!(h.alts && h.alts.length)
  const cell = (d, cls = '', label = '') => {
    const k = isKept(d), pre = began && d < began, fut = d > m.t, sl = slipped && slipped.has(d)
    const can = handTick && !fut && !(d === m.t && todayHeld)
    const c = `${k ? 'f' : ''}${pre ? ' pre' : ''}${fut ? ' fut' : ''}${sl ? ' sl' : ''}${d === m.t ? ' td' : ''} ${cls}`
    const tip = `${fmtD(d)}${sl ? ', slipped' : k ? ', kept' : fut ? '' : ', not kept'}`
    return can ? `<button class="${c}" data-act="x_hab_day" data-v="${esc(h.id)}|${d}|${k ? 0 : 1}" title="${tip}" aria-label="${esc(h.name)}, ${tip}" aria-pressed="${k}">${label}</button>`
      : `<i class="${c}" title="${tip}">${label}</i>`
  }
  if (periodic(h) && !quit) {
    const tf = h.frequency === 'monthly' ? 'month' : 'week', n = win === 'week' ? 5 : win === 'month' ? 8 : 12
    const cells = []
    for (let i = n - 1; i >= 0; i--) { const a = startOf(m, i, tf), z = endOf(m, a, tf); const k = [...(m.days.get(h.id) || [])].some((d) => d >= a && d <= z); cells.push(`<i class="${k ? 'f' : ''}${i === 0 ? ' td' : ''}" title="${tf === 'week' ? 'Week of ' + fmtD(a) : new Date(a + 'T12:00:00').toLocaleDateString('en-GB', { month: 'long' })}${k ? ', kept' : i === 0 ? ', not yet' : ', not kept'}"></i>`) }
    return `<div class="hb-per" style="--n:${n}"><span class="sub">${tf === 'week' ? 'weeks' : 'months'}</span>${cells.join('')}</div>`
  }
  if (win === 'week') {
    const ds = Array.from({ length: 7 }, (_, i) => g.dayOfWeekKey(i))
    return `<div class="hb-wk">${ds.map((d, i) => cell(d, h.frequency === 'weekdays' && i >= 5 ? 'off' : '', WD[i])).join('')}</div>`
  }
  if (win === 'month') {
    const ds = Array.from({ length: 30 }, (_, i) => g.addDays(m.t, i - 29))
    return `<div class="hb-mo">${ds.map((d) => cell(d)).join('')}</div>`
  }
  const end = g.addDays(g.mondayOf(m.t), 6), ds = Array.from({ length: 364 }, (_, i) => g.addDays(end, i - 363))
  return `<div class="hist hb-yr">${ds.map((d) => cell(d)).join('')}</div>`
}
function trailFoot(m, h, win) {
  const g = m.g, quit = h.kind === 'break'
  const n = win === 'week' ? 7 : win === 'month' ? 30 : 364
  const from = win === 'week' ? g.dayOfWeekKey(0) : win === 'month' ? g.addDays(m.t, -29) : g.addDays(g.addDays(g.mondayOf(m.t), 6), -363)
  const ds = Array.from({ length: n }, (_, i) => g.addDays(from, i)).filter((d) => d <= m.t)
  const began = quit ? h.quitSince : h.startedOn
  const ch = began ? ds.filter((d) => d >= began) : ds
  const sl = new Set(m.slips.filter((s) => s.habitId === h.id).map((s) => s.day))
  const k = ch.filter((d) => quit ? !sl.has(d) : m.kept(h.id, d)).length
  const now = quit ? (g.daysClean(h, m.slips, m.t) ?? 0) : g.currentStreak(m.log, h.id, m.t)
  const best = quit ? g.bestCleanRun(h, m.slips, m.t) : g.bestStreak(m.log, h.id)
  return `<span>${k} of ${plural(ch.length, 'day')}</span>${began && began > from ? `<span>from ${fmtD(began)}</span>` : ''}<span>${now} now, ${best} best</span>`
}
function control(m, h) {
  const tr = track(m, h), done = doneNow(m, h), g = m.g
  if (tr === 'count') return `<button class="hck press" data-act="x_hab_cnt" data-v="${esc(h.id)}|1" aria-label="Did ${esc(h.name)} once more" title="Did it">${I('plus', 18)}</button>`
  if (tr !== 'check') return ''
  const drv = m.driven.get(h.id), locked = !!g.habitGate(h) && g.habitLocked(h, m.stepLog, m.t), alts = !!(h.alts && h.alts.length)
  const per = periodic(h)
  const why = drv ? `Set by the ${drv.title} routine` : locked ? `Log ${g.habitGate(h).target} ${g.habitGate(h).unit} or better to keep it` : alts ? 'Pick one of its answers below' : ''
  if (why) return `<span class="hck hb-held${done ? ' on' : ''}" title="${esc(why)}" aria-label="${esc(h.name)}, ${esc(why)}">${done ? `<svg viewBox="0 0 24 24">${UI.hb_chk}</svg>` : I('hb_lock', 16)}</span>`
  /* A weekly or monthly habit already kept this period by an earlier day: today's button would claim a second day. */
  const today = m.kept(h.id, m.t)
  return `<button class="hck press" data-act="x_hab_day" data-v="${esc(h.id)}|${m.t}|${today ? 0 : 1}" aria-label="${esc(h.name)}, done today" aria-pressed="${today}"${per && done && !today ? ' title="Already kept this period"' : ''}><svg viewBox="0 0 24 24">${UI.hb_chk}</svg></button>`
}
function body(m, h) {
  const tr = track(m, h), g = m.g, out = []
  if (tr === 'count') {
    const c = countNow(m, h), pct = Math.min(100, Math.round((c.have / c.target) * 100))
    out.push(`<div class="hb-meter"><b class="num">${c.have}</b><span class="sub">of ${c.target} ${(PER.find((p) => p[0] === c.per) || PER[0])[1]}</span>${c.today > 0 ? `<button class="pill m press hb-sm" data-act="x_hab_cnt" data-v="${esc(h.id)}|-1">${I('hb_undo', 14)}Take one back</button>` : ''}</div><i class="hb-bar"><u style="width:${pct}%"></u></i>`)
  } else if (tr === 'amount') {
    const tot = amountOn(m, h, m.t), tg = h.targetAmount || 1, pct = Math.min(100, Math.round((tot / tg) * 100))
    const pre = (h.presets && h.presets.length ? h.presets : [Math.max(1, Math.round(tg / 4))]).slice(0, 4)
    out.push(`<div class="hb-meter"><b class="num">${tot}</b><span class="sub">of ${tg} ${esc(h.unit || '')} today</span></div><i class="hb-bar"><u style="width:${pct}%"></u></i>
    <div class="hb-acts">${pre.map((p) => `<button class="pill m press hb-sm" data-act="x_hab_amt" data-v="${esc(h.id)}|${p}">+${p} ${esc(h.unit || '')}</button>`).join('')}${tot > 0 ? `<button class="pill m press hb-sm" data-act="x_hab_amtx" data-v="${esc(h.id)}">${I('hb_undo', 14)}Take back</button>` : ''}</div>`)
  } else if (tr === 'auto') {
    const need = needMin(h), pct = Math.min(100, Math.round((m.focusFor(h) / need) * 100))
    out.push(`<div class="hb-meter"><b class="num">${fmtMin(m.focusFor(h))}</b><span class="sub">of ${fmtMin(need)} today</span><button class="pill m press hb-sm" data-act="x_hab_go" data-v="focus">Open Focus</button></div><i class="hb-bar"><u style="width:${pct}%"></u></i><p class="sub hb-note">Fills itself from your focus blocks.</p>`)
  } else if (tr === 'sealed') {
    out.push(`<p class="sub hb-note">${isHevy(h) ? 'Kept by your workouts in Hevy.' : 'Bike and run from Intervals, stairs from Hevy.'}</p>`)
  }
  const gate = g.habitGate(h)
  if (gate && tr === 'check') {
    const num = g.habitNumberOn(m.stepLog, h, m.t)
    out.push(`<div class="hb-gate"><span class="sub">${num != null ? (num >= gate.target ? `${num} ${gate.unit} today. Passed.` : `${num} ${gate.unit} today, ${gate.target - num} short. Go again.`) : `${gate.target} ${gate.unit} or better to pass`}</span><span class="hb-gin"><input class="hb-in" inputmode="numeric" data-hbn="${esc(h.id)}" placeholder="${gate.unit}" aria-label="Speed you hit"><button class="pill m press hb-sm" data-act="x_hab_num" data-v="${esc(h.id)}">Log it</button></span></div>`)
  }
  if (h.alts && h.alts.length && tr === 'check') {
    const picked = (m.log.find((t) => t.habitId === h.id && t.day === m.t && t.src && t.src.startsWith('alt:')) || {}).src
    out.push(`<div class="hb-acts">${h.alts.map((a) => `<button class="pill ${picked === 'alt:' + a.id ? 'w' : 'm'} press hb-sm" data-act="x_hab_alt" data-v="${esc(h.id)}|${esc(a.id)}" aria-pressed="${picked === 'alt:' + a.id}" title="${esc(a.note || '')}">${esc(a.title)}</button>`).join('')}</div>`)
  }
  if (h.example) out.push(`<p class="sub hb-note hb-ex">${esc(h.example)}</p>`)
  return out.join('')
}
function foot(m, h, win) {
  const bits = []
  if (track(m, h) === 'check' || track(m, h) === 'sealed') bits.push(trailFoot(m, h, win))
  else if (track(m, h) === 'count') bits.push(`<span>${m.g.countIn(m.log, h.id, m.g.dayOfWeekKey(0), m.g.dayOfWeekKey(6))} this week</span>`)
  if (h.paused) bits.push('<span class="chip">Paused</span>')
  const gl = m.goalOn.get(h.id)
  if (gl) bits.push(`<button class="hb-lk press" data-act="x_hab_goal" data-v="${esc(h.id)}">Feeding ${gl.name === h.name ? 'its goal' : esc(gl.name)}</button>`)
  if (h.note) bits.push(`<span class="hb-nt" title="${esc(h.note)}">${esc(h.note)}</span>`)
  if (h.link) bits.push(`<a class="hb-lk" href="${esc(h.link)}" target="_blank" rel="noopener">${esc(h.linkLabel || 'Open')}${I('hb_ext', 12)}</a>`)
  if (h.goto) bits.push(`<button class="hb-lk press" data-act="x_hab_go" data-v="${esc(h.goto)}">${esc(h.gotoLabel || 'Open')}</button>`)
  if (h.seconds) bits.push(`<span>${Math.round(h.seconds / 60)}m</span>`)
  return bits.length ? `<div class="hb-foot sub">${bits.join('')}</div>` : ''
}
function card(m, h, n, win) {
  const done = doneNow(m, h), tr = track(m, h)
  const streak = tr === 'check' ? m.g.currentStreak(m.log, h.id, m.t) : 0
  const sub = `${freqLabel(h)}${streak > 1 ? `, ${streak} day streak` : ''}${h.optional ? ', optional' : ''}`
  return `<section class="hc g hb-c${done ? ' on' : ''}${h.paused ? ' hb-paused' : ''}" data-k="hc-${esc(h.id)}" style="--i:${n};--h:${colOf(h)}">
 <div class="hc-h"><span class="hic">${icHtml(icOf(h))}</span><span class="t"><b title="${esc(h.name)}">${esc(h.name)}</b><small>${esc(sub)}</small></span>
 <button class="ibs press" data-act="x_hab_menu" data-v="h|${esc(h.id)}" aria-label="Options for ${esc(h.name)}" aria-haspopup="menu">${I('dots', 18)}</button>${control(m, h)}</div>
 ${body(m, h)}${tr === 'check' || tr === 'sealed' || tr === 'auto' ? strip(m, h, win) : ''}${foot(m, h, win)}</section>`
}
function lrow(m, h) {
  const done = doneNow(m, h), tr = track(m, h), g = m.g
  const ds = Array.from({ length: 7 }, (_, i) => g.dayOfWeekKey(i))
  const ctl = control(m, h)
  const extra = tr === 'count' ? (() => { const c = countNow(m, h); return `${c.have} of ${c.target}` })() : tr === 'amount' ? `${amountOn(m, h, m.t)} of ${h.targetAmount || 1} ${esc(h.unit || '')}` : tr === 'auto' ? `${fmtMin(m.focusFor(h))} of ${fmtMin(needMin(h))}` : ''
  return `<div class="hb-lr${done ? ' on' : ''}${h.paused ? ' hb-paused' : ''}" data-k="lr-${esc(h.id)}" style="--h:${colOf(h)}">
  <span class="hic hb-sic">${icHtml(icOf(h), 16)}</span><span class="t"><span class="tl">${esc(h.name)}</span><small class="sub">${esc(freqLabel(h))}${extra ? ', ' + extra : ''}${h.paused ? ', paused' : ''}</small></span>
  ${tr === 'check' ? `<span class="hb-dots">${ds.map((d) => `<i class="${m.kept(h.id, d) ? 'f' : ''}${d === m.t ? ' td' : ''}"></i>`).join('')}</span>` : ''}
  <button class="ibs press" data-act="x_hab_menu" data-v="h|${esc(h.id)}" aria-label="Options for ${esc(h.name)}" aria-haspopup="menu">${I('dots', 18)}</button>${ctl || '<span class="hb-gap"></span>'}</div>`
}
function grid(m, list, win, n0) {
  if (!list.length) return ''
  let n = n0
  return S().hv === 'list' ? `<section class="ckl g hb-list" style="--i:${n}">${list.map((h) => lrow(m, h)).join('')}</section>` : `<div class="hcards">${list.map((h) => card(m, h, n++, win)).join('')}</div>`
}

/* ============================== routine folder ============================== */
function folderSec(m, f, win, n) {
  const st = S(), { done, total } = folderDone(m, f.list), fin = total > 0 && done === total
  const open = !!(st.hb_open && st.hb_open[f.r.id]), running = st.hb_run && st.hb_run.fid === f.r.id
  const freq = folderFreq(f), period = freq === 'monthly' ? 'this month' : freq === 'weekly' ? 'this week' : 'today'
  const ownSet = f.r.habitId ? (m.days.get(f.r.habitId) || new Set()) : null
  const rec = ownSet ? record(m, ownSet, freq, win) : null
  const pl = f.r.planned && f.r.planned.day >= m.t ? f.r.planned : null
  const when = onDemand(f) ? 'Whenever you need it' : (CAD.find((c) => c[0] === f.r.cadence) || CAD[0])[1]
  return `<div class="hsec hb-fold${fin ? ' fin' : ''}" data-k="f-${esc(f.r.id)}" style="--h:${colOf(f.r)}">
 <div class="hsec-h hb-fh"><button class="hb-cx press" data-act="x_hab_fold" data-v="${esc(f.r.id)}" aria-expanded="${open}" aria-label="${open ? 'Hide' : 'Show'} the habits of ${esc(f.r.title)}">${I('hb_chr', 16)}</button>
  <button class="hb-ft press" data-act="x_hab_fold" data-v="${esc(f.r.id)}" tabindex="-1"><h2>${esc(f.r.title)}</h2><small class="sub">${esc(when)}${pl ? `, planned ${pl.day === m.t ? 'today' : fmtD(pl.day)}${pl.slot ? ' ' + SLOTW[pl.slot] : ''}` : ''}</small></button>
  <span class="r">${rec && rec.due > 0 ? `<span class="hb-rec" title="${rec.hit} of ${rec.due} ${rec.unit} in this window"><i class="hb-bar"><u style="width:${Math.round((rec.hit / rec.due) * 100)}%"></u></i><span class="sub num">${rec.hit}/${rec.due} ${rec.unit}</span></span>` : ''}
  <span class="cnt num" title="${fin ? 'done ' + period : done + ' of ' + total + ' ' + period}">${total ? `${done}/${total}` : '0'}</span>
  ${total ? `<button class="pill ${fin ? 'm' : 'w'} press" data-act="x_hab_run" data-v="${esc(f.r.id)}" aria-pressed="${!!running}">${I('play', 13)}${running ? 'Running' : fin ? 'Run again' : 'Start'}</button>` : ''}
  <button class="ibs press" data-act="x_hab_menu" data-v="r|${esc(f.r.id)}" aria-label="Options for ${esc(f.r.title)}" aria-haspopup="menu">${I('dots', 18)}</button></span></div>
  ${open ? (f.list.length ? grid(m, f.list, win, n) : `<section class="card g hb-empty" style="--i:${n}"><p class="sub">No steps yet. Add them from the menu, Edit routine.</p></section>`) : ''}</div>`
}

/* ============================== the runner (V1 runner.tsx) ============================== */
function runner(m) {
  const st = S(), rn = st.hb_run; if (!rn) return ''
  const f = folders(m).find((x) => x.r.id === rn.fid)
  if (!f || !f.list.length) return ''
  const i = Math.min(rn.i, f.list.length - 1), h = f.list[i], total = f.list.length, last = i >= total - 1
  const keptN = f.list.filter((x) => doneNow(m, x)).length, done = doneNow(m, h), tr = track(m, h), g = m.g
  const locked = !!g.habitGate(h) && g.habitLocked(h, m.stepLog, m.t)
  const needPick = !!(h.alts && h.alts.length) && !done
  const block = !done && (locked || needPick)
  return `<section class="card g hb-run" data-k="run-${esc(f.r.id)}" style="--i:0;--h:${colOf(f.r)}" role="group" aria-label="Running ${esc(f.r.title)}">
 <div class="hb-rt"><span class="plbl">${esc(f.r.title)}</span><span class="sub num">Step ${i + 1} of ${total}</span></div>
 <i class="hb-bar"><u style="width:${Math.round((i / total) * 100)}%"></u></i>
 <h3>${esc(h.name)}${h.optional ? ' <small class="sub">optional</small>' : ''}</h3>
 ${h.note ? `<p class="sub hb-rn">${esc(h.note)}</p>` : ''}${done ? '<p class="sub hb-rn">Already kept. Next takes you past it.</p>' : ''}
 ${h.link ? `<a class="hb-lk" href="${esc(h.link)}" target="_blank" rel="noopener">${esc(h.linkLabel || (() => { try { return new URL(h.link).hostname.replace(/^www\./, '') } catch { return 'Open' } })())}${I('hb_ext', 12)}</a>` : ''}
 ${body(m, h)}${h.runner ? '<p class="sub hb-rn">Today\'s reading for this step is in the original Mission Control.</p>' : ''}
 <div class="hb-rf"><button class="pill w press" data-act="x_hab_rnext" data-v="keep"${block ? ' disabled aria-disabled="true"' : ''}>${last ? 'Finish' : 'Done, next'}</button>
 <button class="pill m press" data-act="x_hab_rnext" data-v="skip">Skip</button>${i > 0 ? '<button class="pill m press" data-act="x_hab_rnext" data-v="back">Back</button>' : ''}
 <span class="sub num hb-rk">${block ? (locked ? `Log ${g.habitGate(h).target} ${g.habitGate(h).unit} or better first` : 'Pick one answer first') : `${keptN} of ${total} kept ${tr === 'check' && periodic(h) ? 'this period' : 'today'}`}</span>
 <button class="pill m press" data-act="x_hab_rnext" data-v="close">Close</button></div></section>`
}
async function runStep(v) {
  const st = S(), rn = st.hb_run; if (!rn) return
  const m = model(), f = folders(m).find((x) => x.r.id === rn.fid)
  if (!f) { st.hb_run = null; return X.render() }
  const i = Math.min(rn.i, f.list.length - 1), h = f.list[i]
  if (v === 'close') { st.hb_run = null; return X.render() }
  if (v === 'back') { rn.i = Math.max(0, i - 1); return X.render() }
  if (v === 'keep' && !doneNow(m, h)) {
    const tr = track(m, h)
    const r = tr === 'count' ? await run('habit_count', { id: h.id, value: 1 }) : tr === 'check' ? await run('tick_habit', { id: h.id }) : tr === 'amount' ? await run('log_habit_amount', { id: h.id, amount: Math.max(1, (h.targetAmount || 1) - amountOn(m, h, m.t)) }) : { ok: true }
    if (!r.ok) return
  }
  if (i + 1 >= f.list.length) {
    st.hb_run = null
    /* Finishing here closes the routine, as V1's runner did through the store. */
    const m2 = model(), f2 = folders(m2).find((x) => x.r.id === rn.fid)
    if (f2 && (f2.r.steps || []).length) {
      const fd = folderDone(m2, f2.list), r = rolled(m2, f2.r)
      if (fd.total && fd.done === fd.total && !m2.g.routineComplete(r, m2.g.periodKeyFor(r.cadence, m2.t))) await run('routine_done', { id: f2.r.id })
    }
    X.toast(`${f.r.title} finished`)
  } else rn.i = i + 1
  X.render()
}

/* ============================== the Habits tab ============================== */
let HELD = null
for (const ev of ['click', 'keydown', 'popstate']) addEventListener(ev, () => setTimeout(() => { if (HELD && X && X.S.p !== 'habits') HELD = null }, 0), true)
function habitsTab() {
  if (!core.ready) return '<div class="in"><section class="card g" style="padding:22px"><p class="sub">Loading</p></section></div>'
  const m = model(), st = S(), win = st.hb_win || 'week'
  const fs = folders(m)
  const sched = fs.filter((f) => !onDemand(f) && ['daily', 'weekdays'].includes(folderFreq(f)))
  const rare = fs.filter((f) => !onDemand(f) && !['daily', 'weekdays'].includes(folderFreq(f)))
  const demand = fs.filter(onDemand)
  const loose = m.habits.filter((h) => m.alone(h) && !m.own.has(h.id) && h.kind !== 'break')
  const auto = loose.filter((h) => ['auto', 'sealed'].includes(track(m, h))).sort((a, b) => Number(isHevy(b)) - Number(isHevy(a)))
  const manual = loose.filter((h) => !auto.includes(h)).sort((a, b) => Number(!!a.paused) - Number(!!b.paused) || Number(doneNow(m, a)) - Number(doneNow(m, b)))
  /* a ticked card stays where it is until he leaves the page: when it jumped to the end, the next tick landed on another habit */
  if (!HELD || HELD.day !== m.t) HELD = { day: m.t, at: new Map() }
  manual.forEach((h) => { if (!HELD.at.has(h.id)) HELD.at.set(h.id, HELD.at.size) })
  manual.sort((a, b) => HELD.at.get(a.id) - HELD.at.get(b.id))
  const quits = m.habits.filter((h) => h.kind === 'break' && m.alone(h))
  const fin = (f) => { const d = folderDone(m, f.list); return d.total > 0 && d.done === d.total }
  const qClean = quits.filter((h) => !m.slips.some((s) => s.habitId === h.id && s.day === m.t)).length
  let n = 1
  const secHead = (t, c, extra = '') => `<div class="hsec-h"><h2>${t}</h2>${c != null ? `<span class="cnt num">${c}</span>` : ''}${extra ? `<span class="r">${extra}</span>` : ''}</div>`
  const fsec = (list) => list.filter((f) => !fin(f)).concat(list.filter(fin)).map((f) => folderSec(m, f, win, n++)).join('')
  const bar = `<div class="hb-bar0"><div class="hb-figs"><span><b class="num">${sched.filter(fin).length}/${sched.length}</b><small class="sub">routines run</small></span><span><b class="num">${manual.filter((h) => doneNow(m, h)).length}/${manual.length}</b><small class="sub">manual ticks</small></span><span><b class="num">${qClean}/${quits.length}</b><small class="sub">quits clean</small></span></div>
  <div class="seg g" data-seg role="group" aria-label="How far back the history looks">${[['week', 'Week'], ['month', 'Month'], ['year', 'Year']].map(([k, l]) => `<button class="press" data-act="x_hab_win" data-v="${k}" aria-pressed="${win === k}">${l}</button>`).join('')}<i class="lens g"></i></div>
  <div class="seg g hb-vw" data-seg role="group" aria-label="View">${[['cards', 'Cards', 'hb_cards'], ['list', 'List', 'hb_list']].map(([k, l, ic]) => `<button class="press" data-act="hv" data-v="${k}" aria-pressed="${(st.hv === 'list' ? 'list' : 'cards') === k}" aria-label="${l}" title="${l}">${I(ic, 17)}</button>`).join('')}<i class="lens g"></i></div></div>`
  const parts = []
  if (sched.length) parts.push(`<div class="hb-grp">${secHead('Routines', null, `<span class="sub">${sched.filter(fin).length} of ${sched.length} done today</span>`)}${fsec(sched)}</div>`)
  if (manual.length) parts.push(`<div class="hsec">${secHead('On their own', manual.length, `<span class="cnt num">${manual.filter((h) => doneNow(m, h)).length} of ${manual.length} today</span>`)}${grid(m, manual, win, n)}</div>`)
  n += manual.length
  if (auto.length) parts.push(`<div class="hsec">${secHead('Automatic', auto.length)}${grid(m, auto, win, n)}</div>`)
  n += auto.length
  if (rare.length) parts.push(`<div class="hb-grp">${secHead('Once in a while', null)}${fsec(rare)}</div>`)
  if (demand.length) parts.push(`<div class="hb-grp">${secHead('No set day', null)}${fsec(demand)}</div>`)
  if (!parts.length) parts.push(`<section class="card g hb-empty" style="--i:1"><p class="sub">No habits yet. Add one with New.</p></section>`)
  return `<div class="in hb-page">${bar}${runner(m)}${parts.join('')}</div>`
}

/* ============================== the Quitting tab (V1 quitting.tsx) ============================== */
const FALLS = [[3, 5, 'Crushing'], [7, 4, 'Very poor'], [13, 3, 'Poor'], [29, 2, 'Bad'], [Infinity, 1, 'Minor setback']]
const strength = (run) => (run >= 60 ? 6 : run >= 30 ? 5 : run >= 21 ? 4 : run >= 14 ? 3 : run >= 7 ? 2 : 1)
function attemptStart(m, h) {
  if (!h.quitSince) return undefined
  const days = [...new Set(m.slips.filter((s) => s.habitId === h.id).map((s) => s.day))].filter((k) => k >= h.quitSince).sort()
  let start = h.quitSince
  for (const d of days) { const lo = m.g.addDays(d, -6); if (days.filter((k) => k >= lo && k <= d && k >= start).length >= 4) start = m.g.addDays(d, 1) }
  return start
}
function holdOf(m, h, began) {
  if (!began) return { lvl: 'new', word: 'No start date', detail: '' }
  const age = Math.max(1, Math.round((Date.parse(m.t + 'T12:00:00Z') - Date.parse(began + 'T12:00:00Z')) / 864e5) + 1)
  const span = Math.min(90, age), from = m.g.addDays(m.t, -(span - 1))
  const n = new Set(m.slips.filter((s) => s.habitId === h.id && s.day >= from && s.day >= began).map((s) => s.day)).size
  const detail = n === 0 ? `No slips in ${span} days` : `${plural(n, 'slip')} in ${span} days`
  if (age < 14) return { lvl: 'new', word: 'Just started', detail }
  const per30 = (n / span) * 30
  if (n === 0) return { lvl: 'solid', word: 'Solid', detail }
  if (per30 <= 0.5) return { lvl: 'steady', word: 'Steady', detail }
  if (per30 <= 1.5) return { lvl: 'shaky', word: 'Shaky', detail }
  return { lvl: 'rough', word: 'Failing often', detail }
}
function heat(m, h) {
  const g = m.g, sl = new Set(m.slips.filter((s) => s.habitId === h.id).map((s) => s.day)), info = new Map()
  if (h.quitSince) {
    let run = 0
    for (let d = h.quitSince; d <= m.t; d = g.addDays(d, 1)) {
      if (sl.has(d)) { const f = FALLS.find((x) => run <= x[0]); info.set(d, [`r${f[1]}`, `${fmtD(d)}: slipped after ${plural(run, 'day')}. ${f[2]}`]); run = 0 }
      else { run++; info.set(d, [`g${strength(run)}`, `${fmtD(d)}: clean day ${run}`]) }
    }
  }
  const end = g.addDays(g.mondayOf(m.t), 6), out = []
  for (let i = 0; i < 18 * 7; i++) {
    const d = g.addDays(end, i - (18 * 7 - 1))
    if (d > m.t) { out.push('<i class="no"></i>'); continue }
    const c = info.get(d) || ['pre', `${fmtD(d)}: before you started`]
    out.push(`<i class="${c[0]}" title="${esc(c[1])}"></i>`)
  }
  return `<div class="hb-heat" aria-label="Last 18 weeks">${out.join('')}</div>`
}
function quitTab() {
  if (!core.ready) return '<div class="in"><section class="card g" style="padding:22px"><p class="sub">Loading</p></section></div>'
  const m = model(), g = m.g, st = S()
  const qs = m.habits.filter((h) => h.kind === 'break').map((h) => {
    const began = attemptStart(m, h)
    const dIn = began ? Math.max(0, Math.round((Date.parse(m.t + 'T12:00:00Z') - Date.parse(began + 'T12:00:00Z')) / 864e5)) : null
    return { h, clean: g.daysClean(h, m.slips, m.t) ?? 0, best: g.bestCleanRun(h, m.slips, m.t), hold: holdOf(m, h, began), dIn, slips: g.slipCount(h, m.slips) }
  }).sort((a, b) => Number(!!a.h.paused) - Number(!!b.h.paused) || b.clean - a.clean)
  if (!qs.length) return '<div class="in"><section class="card g hb-empty" style="--i:1"><p class="sub">Nothing you are quitting yet. Add one with New.</p></section></div>'
  const standing = qs.reduce((a, q) => a + q.clean, 0)
  let n = 1
  return `<div class="in hb-page"><div class="hsec-h"><h2>${qs.length === 1 ? 'One thing you are not doing' : `${qs.length} things you are not doing`}</h2><span class="r"><span class="cnt num">${standing} clean days standing</span></span></div>
 <div class="hcards hb-qs">${qs.map(({ h, clean, best, hold, dIn, slips }) => {
    const next = QUIT_MILES.find((x) => x > clean) || null
    const slippedToday = m.slips.some((s) => s.habitId === h.id && s.day === m.t)
    const last = m.slips.filter((s) => s.habitId === h.id).map((s) => s.day).sort().pop()
    const saved = h.dailyCost && h.quitSince ? g.daysClean(h, [], m.t) - slips : 0
    const pct = next ? Math.min(100, Math.round((clean / next) * 100)) : 100
    return `<section class="qt g hb-q${h.paused ? ' hb-paused' : ''}" data-k="q-${esc(h.id)}" style="--i:${n++};--h:${colOf(h)}">
   <div class="ch hb-qh">${icHtml(icOf(h), 26)}<h3>${esc(h.name)}</h3><button class="ibs press" data-act="x_hab_menu" data-v="q|${esc(h.id)}" aria-label="Options for ${esc(h.name)}" aria-haspopup="menu">${I('dots', 18)}</button></div>
   <div class="hb-qn"><span><b class="cond num${slippedToday ? ' hb-broke' : ''}">${clean}</b><span class="sub">clean streak</span></span><span><b class="cond num hb-q2">${dIn ?? '0'}</b><span class="sub">days in</span></span></div>
   <div class="hb-qhold"><span class="hb-tag ${hold.lvl}">${hold.word}</span>${hold.detail ? `<span class="sub">${hold.detail}</span>` : ''}</div>
   <div class="hb-mile"><i class="hb-bar"><u style="width:${pct}%"></u>${next && best > 0 && best < next ? `<s style="left:${Math.round((best / next) * 100)}%" title="Best run, ${best} days"></s>` : ''}</i>
   <div class="sub hb-ml"><span>${next ? `${next - clean} to ${next}` : 'Past every milestone'}</span><span>${best > 0 ? `best ${best}` : 'no run yet'}</span></div></div>
   ${heat(m, h)}
   <p class="sub hb-qmeta">${h.quitSince ? `Since ${fmtDY(h.quitSince)}` : 'No start date'}${slips ? `, ${plural(slips, 'slip')}, last ${fmtD(last)}` : ', no slips'}${h.dailyCost ? `, ${(Math.max(0, saved) * h.dailyCost).toLocaleString('cs-CZ')} Kč saved` : ''}${h.paused ? ', paused' : ''}</p>
   <div class="hb-qa">${slippedToday ? `<span class="hb-slipped">Slipped today</span><button class="pill m press" data-act="x_hab_unslip" data-v="${esc(h.id)}">${I('hb_undo', 14)}Undo</button>`
      : `<button class="hold" data-hb-hold="${esc(h.id)}"><i class="fill"></i><span>Hold to log a slip</span></button>`}
   <button class="pill m press" data-act="jar_giveup">I want to give up</button></div></section>`
  }).join('')}</div></div>`
}

/* ============================== the rail pane ============================== */
function paneBody() {
  if (!core.ready) return '<p class="sub">Loading</p>'
  const m = model(), out = []
  let n = 0
  const ix = () => `style="--i:${n++}"`
  const row = (h) => {
    const tr = track(m, h), done = doneNow(m, h), g = m.g
    const held = m.driven.has(h.id) || (!!g.habitGate(h) && g.habitLocked(h, m.stepLog, m.t)) || !!(h.alts && h.alts.length)
    if (tr === 'count') { const c = countNow(m, h); return `<button class="prow press${done ? ' on' : ''}" ${ix()} data-act="x_hab_cnt" data-v="${esc(h.id)}|1" data-k="pr-${esc(h.id)}">${X.CK}<span class="t"><span class="tl">${esc(h.name)}</span><span class="m">${c.have} of ${c.target}, tap to add one</span></span></button>` }
    if (tr === 'check' && !held && !(periodic(h) && done && !m.kept(h.id, m.t))) return `<button class="prow press${done ? ' on' : ''}" ${ix()} data-act="x_hab_day" data-v="${esc(h.id)}|${m.t}|${m.kept(h.id, m.t) ? 0 : 1}" data-k="pr-${esc(h.id)}">${X.CK}<span class="t"><span class="tl">${esc(h.name)}</span>${h.daypart ? `<span class="m">${h.daypart[0].toUpperCase() + h.daypart.slice(1)}</span>` : ''}</span></button>`
    const why = tr === 'amount' ? `${amountOn(m, h, m.t)} of ${h.targetAmount || 1} ${h.unit || ''}` : tr === 'auto' ? `${fmtMin(m.focusFor(h))} of ${fmtMin(needMin(h))} focus` : tr === 'sealed' ? 'Kept automatically' : m.driven.has(h.id) ? 'Set by its routine' : h.alts && h.alts.length ? 'Pick an answer on the Habits page' : periodic(h) && done ? 'Kept this period' : 'Needs its number on the Habits page'
    return `<div class="prow${done ? ' on' : ''}" ${ix()} data-k="pr-${esc(h.id)}">${X.CK}<span class="t"><span class="tl">${esc(h.name)}</span><span class="m">${esc(why)}</span></span></div>`
  }
  const idx = core.M.weekdayIndex(m.t)
  const due = (h) => !h.paused && h.kind !== 'break' && m.g.dueOn(h, idx, m.log, m.t) || doneNow(m, h) && h.kind !== 'break'
  for (const f of folders(m)) {
    const list = f.list.filter(due); if (!list.length) continue
    const d = folderDone(m, f.list)
    out.push(`<div class="plbl" ${ix()}>${esc(f.r.title)}, ${d.done} of ${d.total}</div>${list.map(row).join('')}`)
  }
  const loose = m.habits.filter((h) => m.alone(h) && !m.own.has(h.id) && due(h))
  if (loose.length) out.push(`<div class="plbl" ${ix()}>On their own, ${loose.filter((h) => doneNow(m, h)).length} of ${loose.length}</div>${loose.map(row).join('')}`)
  if (!out.length) out.push(`<p class="sub" ${ix()}>Nothing is due today.</p>`)
  out.push(`<button class="opt press" ${ix()} data-act="x_hab_open" data-v="habits">${I('habits', 16)}<span>Open Habits</span></button>`)
  return out.join('')
}

/* ============================== sheets, menus, listboxes, day picker (the #hbroot layer) ============================== */
function habitDraft(h) {
  const t = core.today()
  if (!h) return { kind: 'build', name: '', daypart: 'morning', frequency: 'daily', perWeek: 3, measure: 'times', count: 1, per: 'day', minutes: 60, unit: '', target: '', presets: '', since: t, started: t, cost: '', color: '', icon: '' }
  const focusKept = !!(h.auto && h.auto.from === 'focus')
  return {
    kind: h.kind === 'break' ? 'break' : h.kind === 'measured' || h.measure === 'amount' || focusKept ? 'measured' : 'build',
    name: h.name || '', daypart: h.daypart || '', frequency: h.frequency || 'daily', perWeek: h.targetPerWeek || 3,
    measure: h.measure === 'amount' ? 'amount' : h.measure === 'times' ? 'times' : 'minutes', count: h.targetCount || 1, per: h.per || 'day',
    minutes: focusKept ? needMin(h) : h.dailyTargetMin || 60, unit: h.unit || '', target: h.targetAmount || '', presets: (h.presets || []).join(', '),
    since: h.quitSince || t, started: h.startedOn || t, cost: h.dailyCost ?? '', color: h.color ? String(h.color).toUpperCase() : '', icon: h.icon || '', focusKept,
  }
}
function routineDraft(r) {
  return r ? { title: r.title || '', cadence: r.cadence || 'daily', blurb: r.blurb || '', color: r.color ? String(r.color).toUpperCase() : '', icon: r.icon || '', steps: [], stepIn: '', repeatable: !!r.repeatable, daypart: '' }
    : { title: '', cadence: 'daily', blurb: '', color: '', icon: '', steps: [], stepIn: '', repeatable: false, daypart: 'morning' }
}
function openSheet(type, id) {
  const st = S(), m = core.ready ? model() : null
  if (type === 'habit' || type === 'quit') {
    const h = id && m ? m.habits.find((x) => x.id === id) : null
    const d = habitDraft(h); if (type === 'quit' && !h) d.kind = 'break'
    st.hb_sheet = { type: 'habit', id: h ? h.id : null, d }
  } else {
    const r = id && m ? m.routines.find((x) => x.id === id) : null
    st.hb_sheet = { type: 'routine', id: r ? r.id : null, d: routineDraft(r) }
  }
  st.hb_lb = null; st.hb_dp = null; st.hb_menu = null; st.hb_arm = null
  draw(true)
  setTimeout(() => { const i = root && root.querySelector('[data-hbf=name],[data-hbf=title]'); if (i && !i.disabled) i.focus() }, 30)
}
function lb(field, opts, val, disabled) {
  const st = S(), cur = opts.find((o) => o[0] === val) || opts[0], open = st.hb_lb === field
  return `<div class="hb-sel"><button class="hb-in hb-selb press" data-act="x_hab_lb" data-v="${field}" aria-haspopup="listbox" aria-expanded="${open}"${disabled ? ' disabled' : ''}><span>${esc(cur[1])}</span>${I('hb_chd', 16)}</button>
  ${open ? `<div class="hb-lb" role="listbox">${opts.map((o) => `<button role="option" data-act="x_hab_pick" data-v="${field}|${esc(o[0])}" aria-selected="${o[0] === val}">${esc(o[1])}</button>`).join('')}</div>` : ''}</div>`
}
function dateField(field, val, disabled) {
  const st = S(), open = st.hb_dp && st.hb_dp.f === field
  let cal = ''
  if (open) {
    const ym = st.hb_dp.ym, [y, mo] = ym.split('-').map(Number), first = new Date(y, mo - 1, 1), lead = (first.getDay() + 6) % 7, nd = new Date(y, mo, 0).getDate(), t = core.today()
    const cells = []
    for (let i = 0; i < lead; i++) cells.push('<i></i>')
    for (let d = 1; d <= nd; d++) { const k = `${ym}-${String(d).padStart(2, '0')}`; cells.push(`<button data-act="x_hab_dpick" data-v="${field}|${k}" aria-pressed="${k === val}"${k > t ? ' disabled' : ''}${k === t ? ' class="td"' : ''}>${d}</button>`) }
    cal = `<div class="hb-dp" role="dialog" aria-label="Pick a day"><div class="hb-dph"><button class="ibs press" data-act="x_hab_dnav" data-v="-1" aria-label="Previous month">${I('hb_prev', 16)}</button><b>${first.toLocaleDateString('en-GB', { month: 'long', year: 'numeric' })}</b><button class="ibs press" data-act="x_hab_dnav" data-v="1" aria-label="Next month"${ym >= t.slice(0, 7) ? ' disabled' : ''}>${I('hb_chr', 16)}</button></div>
    <div class="hb-dpg">${['Mo', 'Tu', 'We', 'Th', 'Fr', 'Sa', 'Su'].map((w) => `<span>${w}</span>`).join('')}${cells.join('')}</div></div>`
  }
  return `<div class="hb-sel"><button class="hb-in hb-selb press" data-act="x_hab_dp" data-v="${field}" aria-expanded="${!!open}"${disabled ? ' disabled' : ''}><span>${esc(fmtDY(val))}</span>${icHtml('calendar', 16)}</button>${cal}</div>`
}
const fld = (label, inner, cls = '') => `<label class="hb-f${cls}"><span class="plbl">${label}</span>${inner}</label>`
const fdiv = (label, inner, cls = '') => `<div class="hb-f${cls}"><span class="plbl">${label}</span>${inner}</div>`
function lookFields(d) {
  return fdiv('Colour', `<div class="hb-sw">${PALETTE.map((c) => `<button class="press" data-act="x_hab_set" data-v="color|${c}" style="--c:${c}" aria-label="Colour ${c}" aria-pressed="${d.color === c}"></button>`).join('')}</div>`, ' wide')
    + fdiv('Icon', `<div class="hb-icp">${Object.keys(ICONS).map((k) => `<button class="press" data-act="x_hab_set" data-v="icon|${k}" aria-label="Icon ${k}" aria-pressed="${d.icon === k}">${icHtml(k, 18)}</button>`).join('')}</div>`, ' wide')
}
function habitSheet(sh) {
  const d = sh.d, m = model(), h = sh.id ? m.habits.find((x) => x.id === sh.id) : null
  const drv = h ? m.driven.get(h.id) : null, locked = !!drv, quit = d.kind === 'break', meas = d.kind === 'measured', amountH = h && h.measure === 'amount'
  const kinds = [['build', 'Keep', 'Something you want to do'], ['break', 'Quit', 'Something you want to stop'], ['measured', 'Amount', 'A number to hit']]
  const parts = []
  if (locked) parts.push(`<p class="sub hb-warn">The ${esc(drv.title)} routine keeps this habit, so its name and frequency follow that routine. You can still change the part of the day, colour and icon.</p>`)
  parts.push(fdiv('Which kind is this?', `<div class="chips hb-kind">${kinds.map(([k, l, hint]) => `<button class="press" data-act="x_hab_set" data-v="kind|${k}" aria-pressed="${d.kind === k}" title="${hint}"${locked || amountH || (d.focusKept && k !== 'measured') ? ' disabled' : ''}>${l}</button>`).join('')}</div>`, ' wide'))
  parts.push(fld(quit ? 'What are you quitting?' : meas ? 'What are you measuring?' : 'What is the habit?', `<input class="hb-in" data-hbf="name" value="${esc(d.name)}" placeholder="${quit ? 'For example, scrolling in bed' : 'For example, 20 minutes of movement'}" maxlength="120"${locked ? ' disabled' : ''}>`, ' wide'))
  if (quit) {
    parts.push(fdiv('Not since', dateField('since', d.since)))
    parts.push(fdiv('Check in', lb('frequency', FREQ, d.frequency, locked)))
    if (d.frequency === 'times-per-week') parts.push(fld('Days a week', `<input class="hb-in" data-hbf="perWeek" inputmode="numeric" value="${esc(d.perWeek)}">`))
    parts.push(fld('Daily cost', `<input class="hb-in" data-hbf="cost" inputmode="decimal" value="${esc(d.cost)}" placeholder="What a day of it costs, for money saved">`))
  } else {
    parts.push(fdiv('When in the day?', lb('daypart', PARTS, d.daypart)))
    if (meas) parts.push(fdiv('Counting what?', lb('measure', h ? MEAS.filter((x) => x[0] !== 'amount' || amountH) : MEAS, d.measure, !!h && (amountH || d.focusKept))))
    else parts.push(fdiv('How often?', lb('frequency', FREQ, d.frequency, locked)))
    if (!meas && d.frequency === 'times-per-week') parts.push(fld('Days a week', `<input class="hb-in" data-hbf="perWeek" inputmode="numeric" value="${esc(d.perWeek)}"${locked ? ' disabled' : ''}>`))
    if (meas && d.measure === 'times' && !d.focusKept) { parts.push(fld('How many times?', `<input class="hb-in" data-hbf="count" inputmode="numeric" value="${esc(d.count)}">`)); parts.push(fdiv('In what stretch?', lb('per', PER, d.per))) }
    if ((meas && d.measure === 'minutes') || d.focusKept) parts.push(fld('Minutes a day', `<input class="hb-in" data-hbf="minutes" inputmode="numeric" value="${esc(d.minutes)}">`))
    if (meas && d.measure === 'amount') {
      parts.push(fld('Measured in', `<input class="hb-in" data-hbf="unit" value="${esc(d.unit)}" placeholder="ml, pages"${h ? ' disabled' : ''}>`))
      parts.push(fld('How much a day', `<input class="hb-in" data-hbf="target" inputmode="decimal" value="${esc(d.target)}"${h ? ' disabled' : ''}>`))
      parts.push(fld('Quick amounts', `<input class="hb-in" data-hbf="presets" value="${esc(d.presets)}" placeholder="250, 500">`, ' wide'))
    }
    parts.push(fdiv('Started on', dateField('started', d.started, locked)))
  }
  parts.push(lookFields(d))
  return { title: h ? (quit ? 'Edit this quit' : 'Edit this habit') : quit ? 'Add something to quit' : 'Add a habit', body: parts.join(''), ok: h ? 'Save changes' : quit ? 'Start quitting' : 'Add habit', can: !!d.name.trim() }
}
function routineSheet(sh) {
  const d = sh.d, m = model(), r = sh.id ? m.routines.find((x) => x.id === sh.id) : null, st = S()
  const parts = []
  parts.push(fld('Name', `<input class="hb-in" data-hbf="title" value="${esc(d.title)}" placeholder="For example, Morning routine" maxlength="120">`, ' wide'))
  parts.push(fdiv('How often', lb('cadence', CAD, d.cadence)))
  if (!r) parts.push(fdiv('When in the day?', lb('daypart', PARTS, d.daypart)))
  if (!r && d.cadence === 'daily') parts.push(fdiv('Run it', `<div class="chips"><button class="press" data-act="x_hab_set" data-v="repeatable|0" aria-pressed="${!d.repeatable}">Once a day</button><button class="press" data-act="x_hab_set" data-v="repeatable|1" aria-pressed="${d.repeatable}">Whenever I need it</button></div>`, ' wide'))
  parts.push(fld('Short description', `<input class="hb-in" data-hbf="blurb" value="${esc(d.blurb)}" placeholder="Optional" maxlength="300">`, ' wide'))
  const steps = r ? (r.steps || []).map((s) => ({ id: s.id, title: s.title })) : d.steps.map((t, i) => ({ id: String(i), title: t }))
  parts.push(fdiv(`Steps${steps.length ? `, ${steps.length}` : ''}`, `<div class="hb-steps">${steps.map((s, i) => {
    const armed = st.hb_arm === 'st:' + s.id
    return `<div class="hb-step"><span class="num sub">${i + 1}</span><span class="t">${esc(s.title)}</span><button class="ibs press" data-act="x_hab_stepup" data-v="${esc(s.id)}" aria-label="Move ${esc(s.title)} up" ${i ? '' : 'disabled'}>${I('up', 15)}</button><button class="ibs press" data-act="x_hab_stepdn" data-v="${esc(s.id)}" aria-label="Move ${esc(s.title)} down" ${i < steps.length - 1 ? '' : 'disabled'}>${I('down', 15)}</button><button class="${armed ? 'pill m hb-sm' : 'ibs'} press" data-act="x_hab_stepx" data-v="${esc(s.id)}" aria-label="Remove ${esc(s.title)}">${armed ? 'Remove' : I('x', 15)}</button></div>`
  }).join('') || '<p class="sub">No steps yet.</p>'}
  <div class="pin hb-pin"><input data-hbf="stepIn" value="${esc(d.stepIn)}" placeholder="Add a step" aria-label="New step" maxlength="120"><button class="go press" data-act="x_hab_stepadd" aria-label="Add step">${I('plus', 16)}</button></div>
  ${r ? '<p class="sub hb-nt2">Steps are added, moved and removed at once. A removed step keeps its habit.</p>' : ''}</div>`, ' wide'))
  parts.push(lookFields(d))
  return { title: r ? 'Edit routine' : 'New routine', body: parts.join(''), ok: r ? 'Save changes' : 'Add routine', can: !!d.title.trim() }
}
/* deleted habits keep their history; a routine's own streak habit comes back only with its routine */
function archived() {
  const b = core.blob(), own = new Set((b.routines || []).filter((r) => r && r.habitId).map((r) => r.habitId))
  return (b.habits || []).filter((h) => h && h.id && h.name && h.archivedAt && !own.has(h.id)).sort((a, c) => String(c.archivedAt).localeCompare(String(a.archivedAt)))
}
function menuHtml() {
  const st = S(), mn = st.hb_menu; if (!mn || !core.ready) return ''
  const m = model(), items = []
  const it = (a, v, l, cls = '') => items.push(`<button role="menuitem" class="${cls}" data-act="x_hab_${a}" data-v="${esc(v)}">${l}</button>`)
  if (mn.kind === 'new') { it('newh', 'habit', 'Habit'); it('newh', 'routine', 'Routine'); it('newh', 'quit', 'Something to quit'); if (archived().length) { items.push('<span class="hb-sep"></span>'); it('arch', '1', 'Bring back a deleted one') } }
  else if (mn.kind === 'arch') { items.push('<span class="hb-mlbl">Bring back</span>'); archived().slice(0, 12).forEach((h) => it('unarch', h.id, `${esc(h.name)}<small class="sub"> deleted ${fmtD(h.archivedAt)}</small>`)) }
  else if (mn.kind === 'h' || mn.kind === 'q') {
    const h = m.habits.find((x) => x.id === mn.id); if (!h) return ''
    it('edit', h.id, mn.kind === 'q' ? 'Edit this quit' : 'Edit this habit')
    it('pause', h.id, h.paused ? 'Resume it' : 'Pause it')
    if (mn.kind === 'h') { const gl = m.goalOn.get(h.id); it('goal', h.id, gl ? `Goal: ${esc(gl.name)}` : 'Set a goal on this') }
    if (mn.kind === 'h' && h.folderId) { it('runat', h.folderId, 'Run its routine') }
    items.push('<span class="hb-sep"></span>')
    if (m.own.has(h.id)) items.push('<span class="hb-mnote">Deleted with the routine</span>')
    else it('del', h.id, st.hb_arm === 'h:' + h.id ? 'Tap again to delete' : 'Delete', 'hb-danger')
  } else if (mn.kind === 'r') {
    const r = m.routines.find((x) => x.id === mn.id); if (!r) return ''
    const rr = rolled(m, r), complete = (r.steps || []).length && m.g.routineComplete(rr, m.g.periodKeyFor(rr.cadence, m.t))
    it('redit', r.id, 'Edit routine')
    if ((r.steps || []).length) it('rdone', `${r.id}|${complete ? 0 : 1}`, complete ? 'Reopen it' : 'Mark it finished')
    items.push('<span class="hb-mlbl">Plan for today</span>')
    for (const s of ['morning', 'noon', 'afternoon', 'evening']) it('plan', `${r.id}|${s}`, s[0].toUpperCase() + s.slice(1), r.planned && r.planned.day === m.t && r.planned.slot === s ? 'on' : '')
    if (r.planned && r.planned.day >= m.t) it('plan', `${r.id}|`, 'Clear the plan')
    items.push('<span class="hb-sep"></span>')
    it('rdel', r.id, st.hb_arm === 'r:' + r.id ? 'Tap again to delete' : 'Delete routine', 'hb-danger')
  }
  const w = 232, x = Math.min(innerWidth - w - 12, Math.max(12, mn.x - w)), below = mn.y + 8
  return `<div class="hb-pop" role="menu" style="left:${x}px;top:${below}px;width:${w}px">${items.join('')}</div>`
}
function draw(force) {
  if (!X) return
  if (!root) { root = document.createElement('div'); root.id = 'hbroot'; document.body.appendChild(root) }
  const st = S(), sh = st.hb_sheet
  let html = ''
  if (sh && core.ready) {
    const v = sh.type === 'habit' ? habitSheet(sh) : routineSheet(sh)
    html += `<div class="cmdk hb-modal" data-act="x_hab_shut" role="dialog" aria-modal="true" aria-label="${esc(v.title)}"><div class="box g hb-box"><div class="hb-bh"><h2>${esc(v.title)}</h2><button class="ibs press" data-act="x_hab_shut" aria-label="Close">${I('x', 17)}</button></div>
    <div class="hb-bb">${v.body}</div><div class="hb-bf"><button class="pill m press" data-act="x_hab_shut">Cancel</button><button class="pill w press" data-act="x_hab_save"${v.can ? '' : ' disabled'}>${v.ok}</button></div></div></div>`
  }
  html += menuHtml()
  const shell = document.querySelector('.shell')
  if (shell) root.dataset.wall = shell.dataset.wall || ''
  if (!force && root.__h === html) return
  /* keep the caret where it was when the sheet redraws under a focused field */
  const a = document.activeElement, f = a && root.contains(a) && a.dataset && a.dataset.hbf, ss = f ? [a.selectionStart, a.selectionEnd] : null
  const sc = root.querySelector('.hb-bb'), top = sc ? sc.scrollTop : 0
  root.__h = html; root.innerHTML = html
  const sc2 = root.querySelector('.hb-bb'); if (sc2) sc2.scrollTop = top
  if (f) { const n = root.querySelector(`[data-hbf="${f}"]`); if (n) { n.focus(); try { n.setSelectionRange(ss[0], ss[1]) } catch { } } }
}
function closeLayers() { const st = S(); let c = false; if (st.hb_lb) { st.hb_lb = null; c = true } if (st.hb_dp) { st.hb_dp = null; c = true } if (st.hb_menu) { st.hb_menu = null; c = true } return c }

async function save() {
  const st = S(), sh = st.hb_sheet; if (!sh) return
  const d = sh.d, m = model()
  const num = (v) => { const n = Number(String(v).replace(',', '.')); return Number.isFinite(n) ? n : NaN }
  if (sh.type === 'habit') {
    const name = d.name.trim(); if (!name) return
    const h = sh.id ? m.habits.find((x) => x.id === sh.id) : null
    const look = {}; if (d.color) look.color = d.color; if (d.icon) look.icon = d.icon
    const pw = Math.max(1, Math.min(7, Math.round(num(d.perWeek)) || 3))
    if (!h) {
      let a
      if (d.kind === 'break') {
        a = { name, breaking: true, quit_since: d.since, frequency: d.frequency, ...look }
        if (d.frequency === 'times-per-week') a.per_week = pw
        if (String(d.cost).trim() !== '') { const c = num(d.cost); if (!(c >= 0)) return X.toast('Daily cost has to be a number'); a.daily_cost = c }
      } else {
        a = { name, started_on: d.started, ...look }
        if (d.daypart) a.daypart = d.daypart
        if (d.kind === 'build') { a.frequency = d.frequency; if (d.frequency === 'times-per-week') a.per_week = pw }
        else if (d.measure === 'times') { a.track = 'count'; a.count_target = Math.max(1, Math.min(99, Math.round(num(d.count)) || 1)); a.count_per = d.per }
        else if (d.measure === 'minutes') { a.track = 'minutes'; a.minutes_target = Math.max(5, Math.min(600, Math.round(num(d.minutes)) || 60)) }
        else {
          a.track = 'amount'; a.unit = d.unit.trim(); a.target_amount = num(d.target)
          if (!a.unit) return X.toast('Say what one log is measured in, like ml')
          if (!(a.target_amount > 0)) return X.toast('How much a day has to be a number above 0')
          const ps = String(d.presets).split(/[,\s]+/).map(num).filter((x) => x > 0); if (ps.length) a.presets = ps.slice(0, 12)
        }
      }
      const r = await run('add_habit', a); if (r.ok) { st.hb_sheet = null; X.toast(d.kind === 'break' ? 'Now tracking it' : 'Habit added') }
    } else {
      const p = { id: h.id }, drv = m.driven.get(h.id)
      const was = h.kind === 'break' ? 'quit' : m.g.isCounted(h) ? 'count' : h.kind === 'measured' || (h.auto && h.auto.from === 'focus') ? 'minutes' : 'keep'
      const want = d.kind === 'break' ? 'quit' : d.kind === 'build' ? 'keep' : d.measure === 'times' ? 'count' : 'minutes'
      if (!drv) {
        if (h.measure !== 'amount' && want !== was) p.kind = want
        if (name !== h.name) p.new_name = name
        if (want === 'keep' || want === 'quit') { if (d.frequency !== (h.frequency || 'daily')) p.frequency = d.frequency; if (d.frequency === 'times-per-week' && pw !== h.targetPerWeek) p.per_week = pw }
        if (want === 'count') { const c = Math.max(1, Math.min(99, Math.round(num(d.count)) || 1)); if (c !== h.targetCount || p.kind) p.count_target = c; if (d.per !== (h.per || 'day') || p.kind) p.count_per = d.per }
        if (want === 'minutes' && h.measure !== 'amount') { const mm = Math.max(5, Math.min(600, Math.round(num(d.minutes)) || 60)); if (mm !== needMin(h) || p.kind) p.minutes_target = mm }
        if (want === 'quit') {
          if (d.since !== h.quitSince) p.quit_since = d.since
          const c = String(d.cost).trim() === '' ? null : num(d.cost)
          if (c !== null && !(c >= 0)) return X.toast('Daily cost has to be a number')
          if ((c ?? null) !== (h.dailyCost ?? null)) p.daily_cost = c
        } else if (d.started !== h.startedOn && d.started) p.started_on = d.started
        if (h.measure === 'amount') { const ps = String(d.presets).split(/[,\s]+/).map(num).filter((x) => x > 0); if (ps.join() !== (h.presets || []).join()) p.presets = ps.slice(0, 12) }
      }
      if (want !== 'quit' && (d.daypart || '') !== (h.daypart || '')) p.daypart = d.daypart || null
      if (d.color && d.color !== String(h.color || '').toUpperCase()) p.color = d.color
      if (d.icon && d.icon !== h.icon) p.icon = d.icon
      if (Object.keys(p).length === 1) { st.hb_sheet = null; X.render(); return draw() }
      const r = await run('edit_habit', p); if (r.ok) { st.hb_sheet = null; X.toast('Saved') }
    }
  } else {
    const title = d.title.trim(); if (!title) return
    const r0 = sh.id ? m.routines.find((x) => x.id === sh.id) : null
    if (!r0) {
      const a = { title, cadence: d.cadence }
      if (d.blurb.trim()) a.blurb = d.blurb.trim()
      if (d.daypart) a.daypart = d.daypart
      const steps = d.steps.concat(d.stepIn.trim() ? [d.stepIn.trim()] : []); if (steps.length) a.steps = steps
      if (d.repeatable && d.cadence === 'daily') a.repeatable = true
      if (d.color) a.color = d.color; if (d.icon) a.icon = d.icon
      const r = await run('add_routine', a); if (r.ok) { st.hb_sheet = null; st.hb_open = { ...(st.hb_open || {}) }; X.toast('Routine added') }
    } else {
      const p = { id: r0.id }
      if (title !== r0.title) p.new_title = title
      if (d.cadence !== r0.cadence) p.cadence = d.cadence
      if (d.blurb !== (r0.blurb || '')) p.blurb = d.blurb
      if (d.color && d.color !== String(r0.color || '').toUpperCase()) p.color = d.color
      if (d.icon && d.icon !== r0.icon) p.icon = d.icon
      if (d.stepIn.trim()) { const r = await run('add_routine_step', { id: r0.id, step: d.stepIn.trim() }); if (!r.ok) return; d.stepIn = '' }
      if (Object.keys(p).length === 1) { st.hb_sheet = null; X.render(); return draw() }
      const r = await run('edit_routine', p); if (r.ok) { st.hb_sheet = null; X.toast('Saved') }
    }
  }
  X.render(); draw()
}

/* ============================== the Yesterday review's writes (daily.js renders the buttons) ============================== */
const YD = () => globalThis.__mcYd || (globalThis.__mcYd = { fixed: {}, bumped: {}, rows: null, day: null })
const yday = () => G().addDays(core.today(), -1)

/* ============================== demo seed (signed out only) ============================== */
function seed(b) {
  if ((b.habits || []).some((h) => h.id === 'h-dm-walk')) return
  const t = core.today()
  const add = (d, n) => { const x = new Date(d + 'T12:00:00Z'); x.setUTCDate(x.getUTCDate() + n); return x.toISOString().slice(0, 10) }
  const wd = (d) => (new Date(d + 'T12:00:00Z').getUTCDay() + 6) % 7
  let s = 7; const rnd = () => { s = (s * 16807) % 2147483647; return s / 2147483647 }
  const blank = () => [false, false, false, false, false, false, false]
  const start = add(t, -120)
  const H = (o) => ({ space: 'personal', kind: 'build', frequency: 'daily', days: blank(), paused: false, startedOn: start, ...o })
  const R = (id, title, cadence, steps, extra = {}) => {
    const rs = steps.map((x, k) => ({ id: `${id}-s${k + 1}`, title: x, kind: 'do' }))
    const freq = cadence === 'weekly' ? 'weekly' : cadence === 'monthly' ? 'monthly' : cadence === 'prework' ? 'weekdays' : 'daily'
    b.habits.push(H({ id: `h-${id}`, name: title, frequency: freq }))
    rs.forEach((st, k) => b.habits.push(H({ id: `h-${id}-${st.id}`, name: st.title, frequency: freq, folderId: id, folderOrder: k, srcStepId: st.id, partSet: true, ...(extra.step && extra.step[k] || {}) })))
    b.routines.push({ id, space: 'personal', title, cadence, steps: rs, doneStepIds: [], habitId: `h-${id}`, periodKey: cadence === 'monthly' ? t.slice(0, 7) : t, stepData: {}, color: extra.color })
    return rs
  }
  const morning = R('r-dm-morning', 'Morning routine', 'daily', ['Glass of water', 'Stretch for ten minutes', 'Meditate', 'Plan the day'], { color: '#FACC15', step: [{ icon: 'cup' }, { icon: 'wave' }, { icon: 'eye', note: 'Ten quiet minutes, eyes closed.' }, { icon: 'checklist' }] })
  const evening = R('r-dm-evening', 'Evening wind down', 'daily', ['Tidy the desk', 'Read twenty pages', 'Journal', 'Phone on the charger'], { color: '#A78BFA', step: [{ icon: 'home' }, { icon: 'book' }, { icon: 'note' }, { icon: 'bolt', optional: true }] })
  R('r-dm-weekly', 'Weekly review', 'weekly', ['Clear the inbox', 'Review the budget', 'Plan next week'], { color: '#38BDF8' })
  b.habits = b.habits.filter((h) => h.id !== 'x_body_hw'); b.habitLog = b.habitLog.filter((l) => l.habitId !== 'x_body_hw') // body.js seeds its own workout card when it runs first
  b.habits.push(
    H({ id: 'h-dm-walk', name: 'Walk 8000 steps', icon: 'heart', color: '#4ADE80', daypart: 'afternoon' }),
    H({ id: 'h-dm-guitar', name: 'Practise guitar', frequency: 'times-per-week', targetPerWeek: 3, icon: 'wave', color: '#F472B6', daypart: 'evening' }),
    H({ id: 'h-dm-lang', name: 'Language practice', icon: 'book', color: '#22D3EE', alts: [{ id: 'a1', title: 'App lesson' }, { id: 'a2', title: 'Podcast episode' }] }),
    H({ id: 'h-dm-push', name: 'Push-up sets', kind: 'measured', measure: 'times', per: 'day', targetCount: 3, icon: 'bolt', color: '#FB923C' }),
    H({ id: 'h-dm-water', name: 'Water', measure: 'amount', unit: 'ml', targetAmount: 2000, presets: [250, 500], icon: 'cup', color: '#60A5FA' }),
    H({ id: 'h-dm-deep', name: 'Deep work', kind: 'measured', measure: 'minutes', source: 'focus', dailyTargetMin: 120, icon: 'focus', color: '#818CF8' }),
    H({ id: 'h-dm-gym', name: 'Workout / Gym / Fitness', frequency: 'times-per-week', targetPerWeek: 4, icon: 'heart', color: '#F87171' }),
    { id: 'h-dm-q1', space: 'personal', name: 'No phone in bed', kind: 'break', frequency: 'daily', quitSince: add(t, -64), days: blank(), paused: false, icon: 'eye', color: '#C084FC' },
    { id: 'h-dm-q2', space: 'personal', name: 'No sugary drinks', kind: 'break', frequency: 'daily', quitSince: add(t, -130), dailyCost: 40, days: blank(), paused: false, icon: 'cup', color: '#FB7185' },
    { id: 'h-dm-q3', space: 'personal', name: 'No takeaway on weekdays', kind: 'break', frequency: 'weekdays', quitSince: add(t, -19), days: blank(), paused: false, icon: 'home', color: '#FDBA74' },
  )
  b.slips.push({ habitId: 'h-dm-q1', day: add(t, -41) }, { habitId: 'h-dm-q1', day: add(t, -12) }, { habitId: 'h-dm-q2', day: add(t, -101) }, { habitId: 'h-dm-q2', day: add(t, -96) }, { habitId: 'h-dm-q2', day: add(t, -33) })
  const L = (habitId, day, o = {}) => b.habitLog.push({ habitId, day, ...o })
  for (let i = 90; i >= 1; i--) {
    const d = add(t, -i), w = wd(d)
    for (const [rid, steps, rate] of [['r-dm-morning', morning, 0.82], ['r-dm-evening', evening, 0.66]]) {
      let all = true
      steps.forEach((st, k) => { if (rnd() < rate + (i < 30 ? 0.08 : 0)) L(`h-${rid}-${st.id}`, d, { src: `${rid}:${st.id}#0` }); else if (!(rid === 'r-dm-evening' && k === 3)) all = false })
      if (all) { L(`h-${rid}`, d); b.routineLog.push({ routineId: rid, day: d, periodKey: d, run: 0 }) }
    }
    if (w === 6 && rnd() < 0.8) { for (const k of [1, 2, 3]) L(`h-r-dm-weekly-r-dm-weekly-s${k}`, d); L('h-r-dm-weekly', d) }
    if (rnd() < 0.7) L('h-dm-walk', d)
    if ([1, 3, 5].includes(w) && rnd() < 0.75) L('h-dm-guitar', d)
    if (rnd() < 0.6) L('h-dm-lang', d, { src: rnd() < 0.5 ? 'alt:a1' : 'alt:a2' })
    if ([0, 1, 3, 4].includes(w) && rnd() < 0.8) L('h-dm-gym', d)
    for (let k = 0; k < 3; k++) if (rnd() < 0.6) L('h-dm-push', d, { src: `count#${i}${k}` })
    let ml = 0; while (rnd() < 0.8 && ml < 2500) { ml += 500; L('h-dm-water', d, { src: `amt#${i}${ml}`, v: 500 }) }
    if (rnd() < 0.55) L('h-dm-deep', d, { src: 'auto:focus' })
  }
  L('h-r-dm-morning-r-dm-morning-s1', t, { src: 'r-dm-morning:r-dm-morning-s1#0', at: new Date().toISOString() })
  L('h-r-dm-morning-r-dm-morning-s2', t, { src: 'r-dm-morning:r-dm-morning-s2#0', at: new Date().toISOString() })
  L('h-dm-push', t, { src: 'count#t1' }); L('h-dm-water', t, { src: 'amt#t1', v: 500 })
  const rm = b.routines.find((r) => r.id === 'r-dm-morning'); rm.doneStepIds = ['r-dm-morning-s1', 'r-dm-morning-s2']; rm.startedAt = new Date().toISOString()
  const mon = add(t, -wd(t))
  for (const h of b.habits) if (h && String(h.id).startsWith('h-dm') || h && String(h.id).startsWith('h-r-dm')) h.days = Array.from({ length: 7 }, (_, i) => b.habitLog.some((x) => x.habitId === h.id && x.day === add(mon, i)))
}

/* ============================== module ============================== */
export function init(ctx) {
  X = ctx
  Object.assign(ctx.P, UI)
  document.head.insertAdjacentHTML('beforeend', '<link rel="stylesheet" href="hab.css?v=312029x">')
  core.seed((b) => { try { for (const k of ['habits', 'habitLog', 'routines', 'routineLog', 'slips']) if (!Array.isArray(b[k])) b[k] = []; seed(b) } catch (e) { console.error('hab seed', e) } })
  core.onReady(() => { X.render(); draw() })
  /* remember the element that was clicked, so a menu opens beside it; close layers on an outside click */
  document.addEventListener('click', (e) => {
    lastEl = e.target.closest && e.target.closest('[data-act]')
    const st = S(); if (!st) return
    if ((st.hb_lb || st.hb_dp || st.hb_menu) && !e.target.closest('.hb-lb,.hb-dp,.hb-pop,[data-act="x_hab_lb"],[data-act="x_hab_dp"],[data-act="x_hab_menu"],[data-act="x_hab_new"]')) { if (closeLayers()) draw() }
    if (st.hb_arm && !e.target.closest('[data-act="x_hab_del"],[data-act="x_hab_rdel"],[data-act="x_hab_stepx"]')) { st.hb_arm = null; draw() }
  }, true)
  document.addEventListener('keydown', (e) => {
    const st = S(); if (!st) return
    if (e.key === 'Escape') {
      if (closeLayers()) { e.stopImmediatePropagation(); e.preventDefault(); draw(); return }
      if (st.hb_sheet) { e.stopImmediatePropagation(); e.preventDefault(); st.hb_sheet = null; draw(); return }
      if (st.hb_run && !e.target.closest('input,textarea')) { e.stopImmediatePropagation(); st.hb_run = null; X.render(); return }
    }
    if (e.key === 'Enter' && e.target.dataset) {
      if (e.target.dataset.hbf === 'stepIn') { e.preventDefault(); act('stepadd') }
      else if (e.target.dataset.hbf && st.hb_sheet) { e.preventDefault(); save() }
      else if (e.target.dataset.hbn) { e.preventDefault(); act('num', e.target.dataset.hbn) }
    }
  }, true)
  document.addEventListener('input', (e) => {
    const f = e.target.dataset && e.target.dataset.hbf, st = S(); if (!f || !st.hb_sheet) return
    st.hb_sheet.d[f] = e.target.value
    const ok = root && root.querySelector('[data-act="x_hab_save"]')
    if (ok && (f === 'name' || f === 'title')) ok.disabled = !e.target.value.trim()
  })
  /* hold to log a slip */
  let holdT = 0
  document.addEventListener('pointerdown', (e) => {
    const c = e.target.closest && e.target.closest('[data-hb-hold]'); if (!c) return
    c.classList.add('holding'); const id = c.dataset.hbHold
    holdT = setTimeout(() => { c.classList.remove('holding'); run('log_slip', { id }, () => X.toast('Slip logged. The count starts again today.')) }, 1200)
  })
  const stop = () => { clearTimeout(holdT); document.querySelectorAll('[data-hb-hold].holding').forEach((x) => x.classList.remove('holding')) }
  addEventListener('pointerup', stop); addEventListener('pointercancel', stop)
  addEventListener('resize', () => { if (S() && S().hb_menu) { S().hb_menu = null; draw() } })
  document.addEventListener('scroll', () => { if (S() && S().hb_menu) { S().hb_menu = null; draw() } }, true)

  return {
    habTab(f) { const h = f === 'habits' ? habitsTab() : f === 'quit' ? quitTab() : null; if (h != null) queueMicrotask(() => draw()); return h },
    habNew(f) {
      if (f !== 'habits' && f !== 'quit') return null
      return `<button class="pill w press" style="height:calc(50px*var(--u));padding:0 calc(20px*var(--u))" data-act="x_hab_new" data-v="${f}" aria-haspopup="${f === 'habits' ? 'menu' : 'dialog'}">${I('plus', 16)}New</button>`
    },
    pane(id) { if (id !== 'habits') return null; queueMicrotask(() => draw()); return { title: 'Habits', body: paneBody() } },
    act,
  }
}

async function act(a, v) {
  const st = S(), m = core.ready ? model() : null
  const [p1, p2, p3] = String(v ?? '').split('|')
  const rect = () => { const r = lastEl && lastEl.getBoundingClientRect ? lastEl.getBoundingClientRect() : { right: innerWidth / 2, bottom: 100 }; return { x: r.right, y: r.bottom } }
  switch (a) {
    case 'win': st.hb_win = v; X.render(); return
    case 'fold': st.hb_open = { ...(st.hb_open || {}), [v]: !(st.hb_open && st.hb_open[v]) }; X.render(); return
    case 'run': {
      if (st.hb_run && st.hb_run.fid === v) { st.hb_run = null; X.render(); return }
      const f = m && folders(m).find((x) => x.r.id === v); if (!f) return
      const i = f.list.findIndex((h) => !doneNow(m, h))
      st.hb_run = { fid: v, i: i < 0 ? 0 : i }; X.render()
      requestAnimationFrame(() => { const el = document.querySelector('.hb-run'); if (el) el.scrollIntoView({ block: 'nearest', behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' }) })
      return
    }
    case 'runat': st.hb_menu = null; draw(); return act('run', v)
    case 'rnext': return runStep(v)
    case 'day': {
      const r = await run('tick_habit', { id: p1, day: p2, done: p3 === '1' })
      if (r.ok && p2 !== core.today()) X.toast(`${p3 === '1' ? 'Kept' : 'Cleared'} ${fmtD(p2)}`)
      return
    }
    case 'cnt': await run('habit_count', { id: p1, value: Number(p2) }); return
    case 'amt': await run('log_habit_amount', { id: p1, amount: Number(p2) }); return
    case 'amtx': await run('remove_habit_amount', { id: v }); return
    case 'alt': await run('tick_habit', { id: p1, alt: p2 }); return
    case 'num': {
      const inp = document.querySelector(`[data-hbn="${CSS.escape(v)}"]`), val = Math.round(Number(inp && inp.value))
      if (!(val > 0)) { X.toast('Type the number you hit'); return }
      const r = await run('habit_count', { id: v, value: val }); if (r.ok && inp) inp.value = ''
      if (r.text) X.toast(r.text.replace(/^Logged /, 'Logged '))
      return
    }
    case 'unslip': await run('undo_slip', { id: v }, () => X.toast('Slip taken back')); return
    case 'go': X.go(v); return
    case 'open': X.go(v); return
    case 'goal': {
      st.hb_menu = null; draw()
      if (typeof globalThis.mcGoalSheet === 'function' && !(m && m.goalOn.has(v))) { globalThis.mcGoalSheet({ habitId: v }); return }
      st.p = 'habits'; st.hf = 'goals'; X.render()
      if (!(m && m.goalOn.has(v))) X.toast('Add the goal with New and pick this habit')
      return
    }
    case 'new': {
      if (v === 'quit') return openSheet('quit')
      const r = rect(); st.hb_menu = { kind: 'new', x: r.x, y: r.y }; draw(); return
    }
    case 'arch': if (st.hb_menu) st.hb_menu = { ...st.hb_menu, kind: 'arch' }; draw(); return
    case 'unarch': st.hb_menu = null; await run('restore_habit', { id: v }, () => X.toast('It is back, with its history')); X.render(); return
    case 'stepup': case 'stepdn': {
      const sh = st.hb_sheet, d = a === 'stepup' ? -1 : 1; if (!sh) return
      if (!sh.id) { const i = Number(v), l = sh.d.steps; if (l[i + d] === undefined) return; [l[i], l[i + d]] = [l[i + d], l[i]]; draw(); return }
      await run('move_routine_step', { id: sh.id, step_id: v, by: d }); draw(); X.render(); return
    }
    case 'newh': st.hb_menu = null; return openSheet(v === 'routine' ? 'routine' : v === 'quit' ? 'quit' : 'habit')
    case 'menu': {
      if (st.hb_menu && st.hb_menu.id === p2 && st.hb_menu.kind === p1) { st.hb_menu = null; draw(); return }
      const r = rect(); st.hb_menu = { kind: p1, id: p2, x: r.x, y: r.y }; st.hb_arm = null; draw(); return
    }
    case 'edit': st.hb_menu = null; return openSheet('habit', v)
    case 'redit': st.hb_menu = null; return openSheet('routine', v)
    case 'pause': { st.hb_menu = null; const h = m.habits.find((x) => x.id === v); await run('pause_habit', { id: v, paused: !(h && h.paused) }, () => X.toast(h && h.paused ? 'Resumed' : 'Paused')); return }
    case 'del': {
      if (st.hb_arm !== 'h:' + v) { st.hb_arm = 'h:' + v; draw(); return }
      st.hb_arm = null; st.hb_menu = null
      const h = m.habits.find((x) => x.id === v)
      await run('archive_habit', { id: v }, () => { const l = `Deleted ${h ? h.name : 'it'}. Its history stays.`; if (globalThis.__mcUndo) globalThis.__mcUndo(l, () => run('restore_habit', { id: v }, () => X.toast('Put back')).then(() => X.render())); else X.toast(l) }); return
    }
    case 'rdel': {
      if (st.hb_arm !== 'r:' + v) { st.hb_arm = 'r:' + v; draw(); return }
      st.hb_arm = null; st.hb_menu = null; if (st.hb_run && st.hb_run.fid === v) st.hb_run = null
      await run('delete_routine', { id: v }, () => X.toast('Routine deleted. Its steps stay as habits.')); X.render(); return
    }
    case 'rdone': st.hb_menu = null; await run('routine_done', { id: p1, done: p2 === '1' }, () => X.toast(p2 === '1' ? 'Marked finished' : 'Reopened')); return
    case 'plan': st.hb_menu = null; await run('plan_routine', p2 ? { id: p1, slot: p2 } : { id: p1, clear: true }, () => X.toast(p2 ? `Planned for this ${p2 === 'noon' ? 'noon' : p2}` : 'Plan cleared')); return
    /* the sheet */
    case 'shut': st.hb_sheet = null; closeLayers(); draw(); return
    case 'save': return save()
    case 'lb': st.hb_lb = st.hb_lb === v ? null : v; st.hb_dp = null; draw(); return
    case 'pick': { if (st.hb_sheet) st.hb_sheet.d[p1] = p2 ?? ''; st.hb_lb = null; draw(); return }
    case 'set': {
      if (!st.hb_sheet) return
      const d = st.hb_sheet.d
      if (p1 === 'repeatable') d.repeatable = p2 === '1'
      else if (p1 === 'kind') { d.kind = p2; if (p2 === 'measured' && !d.measure) d.measure = 'times' }
      else d[p1] = d[p1] === p2 && (p1 === 'color' || p1 === 'icon') ? '' : p2
      draw(); return
    }
    case 'dp': { const cur = st.hb_sheet && st.hb_sheet.d[v]; st.hb_dp = st.hb_dp && st.hb_dp.f === v ? null : { f: v, ym: (cur || core.today()).slice(0, 7) }; st.hb_lb = null; draw(); return }
    case 'dnav': { const [y, mo] = st.hb_dp.ym.split('-').map(Number); const d = new Date(Date.UTC(y, mo - 1 + Number(v), 1)); st.hb_dp.ym = d.toISOString().slice(0, 7); draw(); return }
    case 'dpick': if (st.hb_sheet) st.hb_sheet.d[p1] = p2; st.hb_dp = null; draw(); return
    case 'stepadd': {
      const sh = st.hb_sheet; if (!sh || sh.type !== 'routine') return
      const t = String(sh.d.stepIn || '').trim(); if (!t) return
      if (sh.id) { const r = await run('add_routine_step', { id: sh.id, step: t }); if (!r.ok) return }
      else sh.d.steps.push(t)
      sh.d.stepIn = ''; draw(true); X.render()
      const i = root.querySelector('[data-hbf=stepIn]'); if (i) { i.value = ''; i.focus() }
      return
    }
    case 'stepx': {
      const sh = st.hb_sheet; if (!sh) return
      if (!sh.id) { sh.d.steps.splice(Number(v), 1); draw(); return }
      if (st.hb_arm !== 'st:' + v) { st.hb_arm = 'st:' + v; draw(); return }
      st.hb_arm = null
      await run('remove_routine_step', { id: sh.id, step_id: v }, () => X.toast('Step removed, its habit stays')); X.render(); return
    }
    /* the Yesterday review */
    case 'ydh': { const y = YD(); const r = await run('tick_habit', { id: v, day: yday() }); if (r.ok) y.fixed['h' + v] = 'marked'; X.render(); return }
    case 'ydr': { const y = YD(); const r = await run('routine_done', { id: v, day: yday() }); if (r.ok) y.fixed['r' + v] = 'marked'; X.render(); return }
    case 'ydc': { YD().fixed['c' + v] = 'clean'; X.render(); return }
    case 'yds': { const y = YD(); const r = await run('log_slip', { id: v, day: yday() }); if (r.ok) y.fixed['s' + v] = 'slipped'; X.render(); return }
    case 'ydg': { const y = YD(); const r = await run('set_goal_progress', { id: v, by: 1 }); if (r.ok) y.bumped[v] = (y.bumped[v] || 0) + 1; X.render(); return }
    case 'ydu': { const y = YD(); if (!(y.bumped[v] > 0)) return; const r = await run('set_goal_progress', { id: v, by: -1 }); if (r.ok) y.bumped[v]--; X.render(); return }
  }
}
