/* REMINDERS (V1: src/remindersPage.tsx, src/store/reminders.ts, src/reminderalerts.ts).

   Apple Reminders' shape: five smart lists (Today, Scheduled, All, Flagged, Completed), his own
   coloured lists, the chosen list on the right with round ticks. Tapping a reminder opens it in
   place: title, notes, when it reminds him, repeat, list, flag, delete.

   A reminder time is when it reminds him, not a deadline: nothing turns red when it passes, a
   passed one is just listed under "Earlier" (V1 rule, feedback_no_due_dates).

   Every change is a connector operation through core.op (ops-reminders.ts): add_reminder,
   edit_reminder, complete_reminder (a repeating one makes its next occurrence, as V1 does),
   reopen_reminder, delete_reminder, add/edit/delete_reminder_list.

   Also: the right rail Reminders pane, and the due-time browser notifications (V1 reminderalerts),
   which run on every page while the app is open. */
import { core } from './core.js?v=242327x'

const COLORS = { red: '#C4151D', orange: '#B35400', amber: '#8A6200', green: '#00733F', teal: '#0B7285', blue: '#2453E6', purple: '#6B3FC7', brown: '#7A5230' }
const colorOf = (c) => COLORS[c] || COLORS.blue
/* The V1 colours are dark (made for white). On glass they are lifted towards white so a ring or dot still reads. */
const lit = (c) => `color-mix(in srgb, ${colorOf(c)} 62%, #fff)`
const SMART = [['today', 'Today'], ['scheduled', 'Scheduled'], ['all', 'All'], ['flagged', 'Flagged'], ['completed', 'Completed']]
const isSmart = (s) => SMART.some((m) => m[0] === s)
const REPEATS = [['none', 'Never'], ['daily', 'Every day'], ['weekly', 'Every week'], ['monthly', 'Every month']]
const DEFAULT_LIST_ID = 'rl-reminders'

/* ---------- local stamps, exactly V1's (src/store/reminders.ts) ---------- */
const pad = (n) => String(n).padStart(2, '0')
const toStamp = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`
const fromStamp = (s) => { const [day, time = '09:00'] = s.split('T'); const [y, m, d] = day.split('-').map(Number); const [hh, mm] = time.split(':').map(Number); return new Date(y, m - 1, d, hh, mm) }
const dkey = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`
const dayStart = (d) => new Date(d.getFullYear(), d.getMonth(), d.getDate())
const addDays = (d, n) => { const x = new Date(d); x.setDate(x.getDate() + n); return x }
const at = (d, h, m = 0) => { const x = dayStart(d); x.setHours(h, m); return x }
const hm = (d) => `${d.getHours()}:${pad(d.getMinutes())}`
const dayDiff = (d, now) => Math.round((dayStart(d).getTime() - dayStart(now).getTime()) / 864e5)
function dayLabel(d, now) {
  const n = dayDiff(d, now)
  if (n === 0) return 'Today'
  if (n === 1) return 'Tomorrow'
  if (n === -1) return 'Yesterday'
  if (n > 1 && n < 7) return d.toLocaleDateString('en-GB', { weekday: 'long' })
  return d.toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric', month: 'short', ...(d.getFullYear() !== now.getFullYear() ? { year: 'numeric' } : {}) })
}
const whenText = (stamp, now) => { const d = fromStamp(stamp); return `${dayLabel(d, now)} ${hm(d)}` }
/** The quick times Apple offers, computed from now (V1 quickTimes). */
function quickTimes(now) {
  const out = []
  const evening = at(now, 19)
  if (evening.getTime() > now.getTime() + 15 * 60000) out.push(['This evening', toStamp(evening)])
  out.push(['Tomorrow', toStamp(at(addDays(now, 1), 9))])
  const toSat = (6 - now.getDay() + 7) % 7 || 7
  out.push(['This weekend', toStamp(at(addDays(now, now.getDay() === 6 ? 0 : toSat), 10))])
  const toMon = (8 - now.getDay()) % 7 || 7
  out.push(['Next week', toStamp(at(addDays(now, toMon), 9))])
  return out
}
/** The next whole hour, for a reminder added to Today or Scheduled with no time said. */
const nextHour = (now) => { const d = new Date(now); d.setMinutes(0, 0, 0); d.setHours(d.getHours() + 1); return toStamp(d) }

function inSmart(id, r, now) {
  if (id === 'completed') return !!r.doneAt
  if (r.doneAt) return false
  if (id === 'today') return !!r.remindAt && dayDiff(fromStamp(r.remindAt), now) <= 0
  if (id === 'scheduled') return !!r.remindAt
  if (id === 'flagged') return !!r.flagged
  return true
}
const byTime = (a, b) => String(a.remindAt || '9').localeCompare(String(b.remindAt || '9')) || (a.createdAt || 0) - (b.createdAt || 0)

/* ---------- icons ---------- */
const ICO = {
  rtoday: '<circle cx="12" cy="12" r="8"/><path d="M12 8v4l3 2"/>',
  rsched: '<rect x="3.5" y="5" width="17" height="15.5" rx="2.5"/><path d="M3.5 10h17M8 3v4M16 3v4"/>',
  rall: '<path d="M3 13l3-8h12l3 8v6H3zM3 13h5l1 2h6l1-2h5"/>',
  rflag: '<path d="M6 21V4M6 4h11l-2.5 4L17 12H6"/>',
  rdone: '<path d="M6.5 12.5l3.5 3.5 7.5-8"/>',
  rrep: '<path d="M17 3l3 3-3 3M4 12v-2a4 4 0 0 1 4-4h12M7 21l-3-3 3-3M20 12v2a4 4 0 0 1-4 4H4"/>',
  rclock: '<circle cx="12" cy="12" r="8"/><path d="M12 8v4l3 2"/>',
  rlist: '<path d="M9 7h11M9 12h11M9 17h11M4.5 7h.01M4.5 12h.01M4.5 17h.01"/>',
}
const SMART_ICON = { today: 'rtoday', scheduled: 'rsched', all: 'rall', flagged: 'rflag', completed: 'rdone' }

export function init(ctx) {
  const { esc, I } = ctx
  Object.assign(ctx.P, ICO)
  document.head.insertAdjacentHTML('beforeend', '<link rel="stylesheet" href="rem.css?v=242327x">')

  /* Transient UI state (not saved): ticked rows still fading out, the open time picker, armed deletes. */
  const fading = {}
  let pick = null // { id, y, m, day, time, err }
  let armDel = null, armList = null

  /* ---------- demo rows (signed out only) ---------- */
  core.seed((b) => {
    if ((b.reminders || []).length) return
    const now = new Date(), st = (n, h, m = 0) => toStamp(at(addDays(now, n), h, m)), t0 = Date.now()
    b.reminderLists = [
      { id: DEFAULT_LIST_ID, name: 'Reminders', color: 'blue', createdAt: 0, updatedAt: 0 },
      { id: 'rl-demo-home', name: 'Home', color: 'green', createdAt: 1, updatedAt: 1 },
      { id: 'rl-demo-errands', name: 'Errands', color: 'orange', createdAt: 2, updatedAt: 2 },
    ]
    const R = (id, title, listId, o = {}) => ({ id, title, notes: '', listId, flagged: false, createdAt: t0, updatedAt: t0, ...o })
    b.reminders = [
      R('rem-d1', 'Renew the parking permit', DEFAULT_LIST_ID, { remindAt: st(0, 18), flagged: true }),
      R('rem-d2', 'Water the plants', 'rl-demo-home', { remindAt: st(0, 9), repeat: 'weekly' }),
      R('rem-d3', 'Return the parcel', 'rl-demo-errands', { remindAt: st(1, 10), notes: 'Post office closes at 18:00' }),
      R('rem-d4', 'Book a dentist check-up', DEFAULT_LIST_ID, { remindAt: st(3, 9) }),
      R('rem-d5', 'Buy batteries for the scale', 'rl-demo-errands'),
      R('rem-d6', 'Pay the internet bill', 'rl-demo-home', { remindAt: st(-2, 9), flagged: true }),
      R('rem-d7', 'Change the water filter', 'rl-demo-home', { remindAt: st(-5, 9), doneAt: t0 - 3 * 864e5 }),
    ]
  })

  const blob = () => core.blob()
  const reminders = () => (blob().reminders || []).filter((r) => r && r.id && r.title)
  const lists = () => { const l = (blob().reminderLists || []).filter((x) => x && x.id); return l.length ? l : [{ id: DEFAULT_LIST_ID, name: 'Reminders', color: 'blue' }] }
  const S = () => ctx.S
  const sel = () => { const s = S().rem_sel || 'today'; return isSmart(s) || lists().some((l) => l.id === s) ? s : 'today' }
  const listById = () => new Map(lists().map((l) => [l.id, l]))

  async function op(name, args) {
    const r = await core.op(name, args)
    return r
  }

  /* ---------- browser notifications (V1 reminderalerts.ts, same storage key so V1 and V2 never both alert) ---------- */
  const SEEN = 'mc-rem-notified', FRESH_MS = 15 * 60 * 1000
  const alertsSupported = () => typeof window !== 'undefined' && 'Notification' in window
  const perm = () => (alertsSupported() ? Notification.permission : 'denied')
  /* a hidden tab does not refresh by itself, and the reminder may be done, moved or new on another device: read the row first */
  let reading = false, readAt = Date.now()
  const dueNow = () => { const now = Date.now(); let d = {}; try { d = JSON.parse(localStorage.getItem(SEEN) || '{}') } catch {} return reminders().some((r) => !r.doneAt && r.remindAt && !d[`${r.id}|${r.remindAt}`] && fromStamp(r.remindAt).getTime() <= now) }
  async function checkAlerts() {
    if (!alertsSupported() || Notification.permission !== 'granted' || reading) return
    if (typeof document !== 'undefined' && document.visibilityState === 'hidden' && ctx.refresh && (dueNow() || Date.now() - readAt > 300000)) { readAt = Date.now(); reading = true; try { await ctx.refresh() } catch {} finally { reading = false } }
    let done = {}
    try { done = JSON.parse(localStorage.getItem(SEEN) || '{}') } catch { done = {} }
    const now = Date.now()
    let changed = false
    for (const r of reminders()) {
      if (r.doneAt || !r.remindAt) continue
      const key = `${r.id}|${r.remindAt}`
      if (done[key]) continue
      const t = fromStamp(r.remindAt).getTime()
      if (t > now) continue
      done[key] = now; changed = true
      if (now - t > FRESH_MS) continue
      try { new Notification(r.title, { body: r.notes || 'Reminder', tag: key }) } catch { /* some browsers only allow it from a service worker */ }
    }
    if (changed) {
      for (const k of Object.keys(done)) if (now - done[k] > 7 * 864e5) delete done[k]
      try { localStorage.setItem(SEEN, JSON.stringify(done)) } catch { /* storage full or blocked */ }
    }
  }
  setInterval(checkAlerts, 20000)
  setTimeout(checkAlerts, 3000)

  /* ---------- pieces ---------- */
  const ck = (r, color) => `<button class="rmck press${r.doneAt ? ' on' : ''}" style="--c:${lit(color)}" data-act="x_rem_tick" data-v="${r.id}" aria-label="${r.doneAt ? 'Mark ' + esc(r.title) + ' not done' : 'Mark ' + esc(r.title) + ' done'}">${ctx.CK}</button>`
  const flagBtn = (r) => `<button class="rmflag press${r.flagged ? ' on' : ''}" data-act="x_rem_flag" data-v="${r.id}" aria-pressed="${!!r.flagged}" aria-label="${r.flagged ? 'Remove flag' : 'Flag'}">${I('rflag', 17)}</button>`

  function meta(r, now, listName, color) {
    const bits = []
    if (r.remindAt) bits.push(`<span class="rmm">${I('rclock', 13)}${whenText(r.remindAt, now)}</span>`)
    if (r.repeat) bits.push(`<span class="rmm">${I('rrep', 13)}${(REPEATS.find((x) => x[0] === r.repeat) || [0, ''])[1]}</span>`)
    if (listName) bits.push(`<span class="rmm"><i class="rmdot" style="background:${lit(color)}"></i>${esc(listName)}</span>`)
    return bits.length ? `<span class="rmmeta">${bits.join('')}</span>` : ''
  }

  function picker(r) {
    const p = pick, first = new Date(p.y, p.m, 1), lead = (first.getDay() + 6) % 7, today = dkey(new Date())
    const cells = []
    for (let i = 0; i < 42; i++) {
      const d = new Date(p.y, p.m, 1 - lead + i), k = dkey(d)
      cells.push(`<button class="press${d.getMonth() !== p.m ? ' out' : ''}${k === today ? ' td' : ''}" data-act="x_rem_pd" data-v="${k}" aria-pressed="${p.day === k}" aria-label="${d.toLocaleDateString('en-GB', { weekday: 'long', day: 'numeric', month: 'long' })}">${d.getDate()}</button>`)
    }
    const times = ['08:00', '09:00', '12:00', '15:00', '18:00', '20:00']
    return `<div class="rmpick" data-rem-pick="1">
      <div class="rmph"><b>${first.toLocaleDateString('en-GB', { month: 'long', year: 'numeric' })}</b><button class="ibs press" data-act="x_rem_pm" data-v="-1" aria-label="Previous month">${I('prev', 16)}</button><button class="ibs press" data-act="x_rem_pm" data-v="1" aria-label="Next month">${I('next', 16)}</button></div>
      <div class="rmdays">${['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'].map((w) => `<span>${w}</span>`).join('')}${cells.join('')}</div>
      <div class="rmpt"><label class="rmtime"><span>Time</span><input id="remPT" value="${esc(p.time)}" inputmode="numeric" maxlength="5" autocomplete="off" aria-label="Time, hours and minutes"></label>${times.map((t) => `<button class="pill m press${p.time === t ? ' on' : ''}" data-act="x_rem_pt" data-v="${t}">${t}</button>`).join('')}</div>
      ${p.err ? `<p class="rmerr">${esc(p.err)}</p>` : ''}
      <div class="rmacts"><button class="pill m press" data-act="x_rem_pclose">Cancel</button><button class="pill w press" data-act="x_rem_pset" data-v="${r.id}">Set ${p.day ? dayLabel(fromStamp(p.day + 'T12:00'), new Date()) : ''}</button></div>
    </div>`
  }

  function detail(r, now, ls) {
    const qt = quickTimes(now)
    const chip = (on, act, v, label, extra = '') => `<button class="press" data-act="${act}" data-v="${v}" aria-pressed="${on}">${extra}${label}</button>`
    return `<div class="rmdet">
      <textarea id="remN-${r.id}" class="rmnotes" rows="2" placeholder="Notes" aria-label="Notes">${esc(r.notes || '')}</textarea>
      <div class="plbl">Remind me</div>
      <div class="chips rmchips">${qt.map(([l, s]) => chip(r.remindAt === s, 'x_rem_when', r.id + '|' + s, l)).join('')}${chip((!!pick && pick.id === r.id) || (!!r.remindAt && !qt.some((q) => q[1] === r.remindAt)), 'x_rem_pick', r.id, r.remindAt && !qt.some((q) => q[1] === r.remindAt) ? whenText(r.remindAt, now) : 'Pick a day')}${r.remindAt ? chip(false, 'x_rem_notime', r.id, 'No time') : ''}</div>
      ${pick && pick.id === r.id ? picker(r) : ''}
      ${r.remindAt ? `<div class="plbl">Repeat</div><div class="chips rmchips">${REPEATS.map(([k, l]) => chip((r.repeat || 'none') === k, 'x_rem_rep', r.id + '|' + k, l)).join('')}</div>` : ''}
      ${ls.length > 1 ? `<div class="plbl">List</div><div class="chips rmchips">${ls.map((l) => chip(r.listId === l.id, 'x_rem_mv', r.id + '|' + l.id, esc(l.name), `<i class="rmdot" style="background:${lit(l.color)}"></i>`)).join('')}</div>` : ''}
      <div class="rmacts"><button class="pill m press del${armDel === r.id ? ' arm' : ''}" data-act="x_rem_del" data-v="${r.id}">${I('trash', 15)}${armDel === r.id ? 'Delete for good' : 'Delete'}</button><button class="pill w press" data-act="x_rem_open" data-v="${r.id}">Done</button></div>
    </div>`
  }

  function row(r, now, o) {
    const open = S().rem_open === r.id, done = !!r.doneAt
    return `<div class="rmr${open ? ' open' : ''}${fading[r.id] ? ' fade' : ''}${done ? ' done' : ''}" data-k="rm-${r.id}">
      ${ck(r, o.color)}
      <div class="rmb">${open
        ? `<input id="remT-${r.id}" class="rmtitle-in" value="${esc(r.title)}" aria-label="Title" autocomplete="off">`
        : `<button class="rmopen press" data-act="x_rem_open" data-v="${r.id}" aria-expanded="false"><span class="rmt">${esc(r.title)}</span>${r.notes ? `<span class="rmn">${esc(r.notes)}</span>` : ''}${meta(r, now, o.listName, o.color)}</button>`}
        ${open ? detail(r, now, o.lists) : ''}
      </div>
      ${flagBtn(r)}
    </div>`
  }

  /* ---------- the page ---------- */
  function tPage() {
    const now = new Date(), s = sel(), smart = isSmart(s) ? s : null, ls = lists(), lmap = listById(), all = reminders()
    const list = smart ? null : lmap.get(s)
    const showDone = !!S().rem_done
    const open_ = all.filter((r) => !r.doneAt)
    const shown = all.filter((r) => {
      if (smart) {
        if (smart === 'completed') return !!r.doneAt
        if (fading[r.id]) return true
        if (r.doneAt && showDone && smart === 'all') return true
        return inSmart(smart, r, now)
      }
      return r.listId === s && (!r.doneAt || showDone || !!fading[r.id])
    })
    const groups = []
    if (smart === 'scheduled') {
      const m = new Map()
      for (const r of [...shown].sort(byTime)) { const d = fromStamp(r.remindAt); const k = dayDiff(d, now) < 0 ? 'Earlier' : dayLabel(d, now); m.set(k, [...(m.get(k) || []), r]) }
      m.forEach((rows, k) => groups.push({ key: k, label: k, rows }))
    } else if (smart === 'all' || smart === 'completed') {
      for (const l of ls) {
        const rows = shown.filter((r) => r.listId === l.id).sort(smart === 'completed' ? (a, b) => (b.doneAt || 0) - (a.doneAt || 0) : byTime)
        if (rows.length) groups.push({ key: l.id, label: l.name, color: l.color, rows })
      }
      const orphan = shown.filter((r) => !lmap.has(r.listId))
      if (orphan.length) groups.push({ key: 'orphan', label: 'No list', rows: orphan })
    } else groups.push({ key: 'one', rows: [...shown].sort(byTime) })
    const count = smart === 'completed' ? shown.length : shown.filter((r) => !r.doneAt).length
    const doneHere = smart ? (smart === 'all' ? all.filter((r) => r.doneAt).length : 0) : all.filter((r) => r.listId === s && r.doneAt).length
    const title = smart ? SMART.find((m) => m[0] === smart)[1] : list.name
    const showList = smart && smart !== 'all' && smart !== 'completed'

    const tiles = SMART.map(([id, name]) => {
      const n = id === 'completed' ? all.filter((r) => r.doneAt).length : open_.filter((r) => inSmart(id, r, now)).length
      return `<button class="rmtile press${id === 'completed' ? ' wide' : ''}" data-act="x_rem_sel" data-v="${id}" aria-pressed="${s === id}"><span class="rmtr">${I(SMART_ICON[id], 18)}<b class="num">${n}</b></span><span>${name}</span></button>`
    }).join('')
    const nl = S().rem_newl
    const listRows = ls.map((l) => `<button class="rmlrow press" data-act="x_rem_sel" data-v="${l.id}" aria-pressed="${s === l.id}"><i class="rmldot" style="background:${lit(l.color)}">${I('rlist', 13)}</i><span>${esc(l.name)}</span><small class="num">${open_.filter((r) => r.listId === l.id).length}</small></button>`).join('')
    const swatches = (cur, act) => `<div class="rmsw" role="group" aria-label="List colour">${Object.keys(COLORS).map((k) => `<button class="press" style="--c:${lit(k)}" data-act="${act}" data-v="${k}" aria-pressed="${cur === k}" aria-label="${k}"></button>`).join('')}</div>`
    const newList = nl
      ? `<form class="rmnl" data-rem-form="newlist"><input id="remNL" class="rmin" placeholder="List name" aria-label="List name" autocomplete="off" value="${esc(nl.name || '')}">${swatches(nl.color, 'x_rem_nlc')}<div class="rmacts"><button type="button" class="pill m press" data-act="x_rem_newl" data-v="0">Cancel</button><button class="pill w press" type="submit">Add list</button></div></form>`
      : `<button class="opt press rmaddl" data-act="x_rem_newl" data-v="1">${I('plus', 16)}<span>Add list</span></button>`

    const edl = !!S().rem_edl && list
    const head = `<div class="rmph2">${edl
      ? `<input id="remLN-${list.id}" class="rmlname-in" value="${esc(list.name)}" aria-label="List name" autocomplete="off">`
      : `<h2>${list ? `<i class="rmldot big" style="background:${lit(list.color)}">${I('rlist', 15)}</i>` : I(SMART_ICON[smart], 22)}${esc(title)}</h2>`}<span class="cnt num">${count}</span>
      ${list ? `<button class="pill m press rmedl" data-act="x_rem_edl">${edl ? 'Done' : 'Edit list'}</button>` : ''}</div>
      ${edl ? `<div class="rmltools">${swatches(list.color, 'x_rem_lc')}${ls.length > 1 ? `<button class="pill m press del${armList === list.id ? ' arm' : ''}" data-act="x_rem_ldel" data-v="${list.id}">${I('trash', 15)}${armList === list.id ? `Delete list and its ${all.filter((r) => r.listId === list.id).length} reminders` : 'Delete list'}</button>` : ''}</div>` : ''}`

    const body = groups.map((g) => `<div class="rmg">${g.label ? `<h4>${g.color ? `<i class="rmdot" style="background:${lit(g.color)}"></i>` : ''}${esc(g.label)}</h4>` : ''}${g.rows.map((r) => { const l = lmap.get(r.listId); return row(r, now, { color: l ? l.color : 'blue', listName: showList && l ? l.name : '', lists: ls }) }).join('')}</div>`).join('')
    const empty = !shown.length ? `<p class="sub rmempty">${smart === 'completed' ? 'Nothing completed yet.' : 'No reminders.'}</p>` : ''
    const add = smart === 'completed' ? '' : `<form class="pin rmadd" data-rem-form="add">${I('plus', 17)}<input id="remAdd" placeholder="New reminder" aria-label="New reminder" autocomplete="off"></form>`
    const foot = (doneHere > 0 || showDone) && smart !== 'completed' ? `<button class="pill m press rmshow" data-act="x_rem_showdone">${showDone ? 'Hide completed' : `Show completed (${doneHere})`}</button>` : ''

    /* ultrawide only (CSS): what comes after today, beside today */
    let soon = ''
    if (smart === 'today') {
      const today_ = new Set(shown.map((r) => r.id)), m = new Map()
      for (const r of open_.filter((r) => !today_.has(r.id)).sort(byTime)) { const k = r.remindAt ? dayLabel(fromStamp(r.remindAt), now) : 'No time'; m.set(k, [...(m.get(k) || []), r]) }
      soon = `<section class="card g rmpane rmnext" style="--i:3"><div class="rmph2"><h2>Coming up</h2><span class="cnt num">${[...m.values()].flat().length}</span></div><div class="rmsc">${[...m].map(([k, rows]) => `<div class="rmg"><h4>${esc(k)}</h4>${rows.map((r) => { const l = lmap.get(r.listId); return row(r, now, { color: l ? l.color : 'blue', listName: l ? l.name : '', lists: ls }) }).join('')}</div>`).join('') || '<p class="sub rmempty">Nothing after today.</p>'}</div></section>`
    }

    return `<div class="in"><div class="rmx">
      <section class="card g rmside" style="--i:1"><div class="rmtiles">${tiles}</div><div class="plbl">My lists</div><div class="rmlists">${listRows}${newList}</div></section>
      <section class="card g rmpane" style="--i:2">${head}${add}<div class="rmsc" id="remSc">${body}${empty}</div>${foot ? `<div class="rmfoot">${foot}</div>` : ''}</section>${soon}
    </div></div>`
  }

  function slot() {
    if (!alertsSupported()) return ''
    const p = perm()
    if (p === 'granted') return ''
    return `<button class="g calbtn press" data-act="x_rem_alerts" ${p === 'denied' ? 'title="Notifications are blocked for this site in the browser settings"' : ''}>${I('bell', 18)}<span>${p === 'denied' ? 'Alerts blocked' : 'Turn on alerts'}</span></button>`
  }

  /* ---------- the right rail pane ---------- */
  function paneBody() {
    const now = new Date(), lmap = listById(), all = reminders()
    let n = 0
    const ix = () => `style="--i:${n++}"`
    const rows = all.filter((r) => !r.doneAt || fading[r.id]).sort(byTime)
    const today = rows.filter((r) => r.remindAt && dayDiff(fromStamp(r.remindAt), now) <= 0)
    const later = rows.filter((r) => r.remindAt && dayDiff(fromStamp(r.remindAt), now) > 0)
    const none = rows.filter((r) => !r.remindAt)
    const prow = (r) => {
      const l = lmap.get(r.listId), c = l ? l.color : 'blue'
      return `<div class="prow rmp${r.doneAt ? ' on' : ''}${fading[r.id] ? ' fade' : ''}" ${ix()} data-k="rmp-${r.id}">${ck(r, c)}<button class="t press" data-act="x_rem_go" data-v="${r.id}"><span class="tl">${esc(r.title)}</span>${r.remindAt || r.repeat ? `<span class="m">${r.remindAt ? whenText(r.remindAt, now) : ''}${r.repeat ? ', ' + (REPEATS.find((x) => x[0] === r.repeat) || [0, ''])[1].toLowerCase() : ''}</span>` : ''}</button>${r.flagged ? `<span class="rmpf">${I('rflag', 14)}</span>` : ''}</div>`
    }
    const sec = (label, list) => (list.length ? `<div class="plbl" ${ix()}>${label}</div>${list.map(prow).join('')}` : '')
    return `<form class="pin" ${ix()} data-rem-form="padd"><input id="remPIn" placeholder="New reminder" autocomplete="off" aria-label="New reminder"><button class="go press" aria-label="Add">${I('plus', 16)}</button></form>
      ${rows.length ? sec('Today', today) + sec('Later', later) + sec('No time', none) : `<p class="sub" ${ix()}>No open reminders.</p>`}
      <button class="opt press" ${ix()} data-act="x_rem_page">${I('rem', 16)}<span>Open Reminders</span><small>${all.filter((r) => r.doneAt).length} completed</small></button>`
  }

  /* ---------- actions ---------- */
  const find = (id) => reminders().find((r) => r.id === id)
  async function tick(id) {
    const r = find(id); if (!r) return
    if (r.doneAt) { await op('reopen_reminder', { id }); return }
    fading[id] = 1
    ctx.render()
    await op('complete_reminder', { id })
    setTimeout(() => { delete fading[id]; ctx.render() }, 900)
  }
  function commitTitle(el) {
    const id = el.id.slice(5), r = find(id), v = el.value.trim()
    if (r && v && v !== r.title) op('edit_reminder', { id, new_title: v })
  }
  function commitNotes(el) {
    const id = el.id.slice(5), r = find(id), v = el.value.trim()
    if (r && v !== (r.notes || '')) op('edit_reminder', { id, notes: v })
  }
  function commitListName(el) {
    const id = el.id.slice(6), l = lists().find((x) => x.id === id), v = el.value.trim()
    if (l && v && v !== l.name) op('edit_reminder_list', { list: id, new_name: v })
  }
  function setPickTime(v) {
    const m = /^(\d{1,2})[:.]?(\d{2})$/.exec(String(v).trim())
    if (!m || +m[1] > 23 || +m[2] > 59) return null
    return `${pad(+m[1])}:${m[2]}`
  }

  async function act(a, v) {
    const s = S()
    /* Done with a day picked but not set: that day is what he meant */
    if (a === 'open' && s.rem_open === v && pick && pick.id === v && pick.touched && pick.day) { await act('pset'); if (!pick) { s.rem_open = null; ctx.render() } return }
    if (a === 'sel') { s.rem_sel = v; s.rem_open = null; s.rem_edl = false; armList = null; pick = null; if (!isSmart(v)) s.rem_last = v; ctx.save() }
    else if (a === 'page') { ctx.go('reminders'); return }
    else if (a === 'go') { const r = find(v); if (r) { s.rem_sel = r.doneAt ? 'completed' : r.listId; s.rem_open = v; s.rem_last = r.listId } ctx.go('reminders'); return }
    else if (a === 'open') { s.rem_open = s.rem_open === v ? null : v; pick = null; armDel = null }
    else if (a === 'tick') { await tick(v); return }
    else if (a === 'flag') { const r = find(v); if (r) await op('edit_reminder', { id: v, flagged: !r.flagged }); return }
    else if (a === 'del') {
      if (armDel !== v) { armDel = v; ctx.render(); setTimeout(() => { if (armDel === v) { armDel = null; ctx.render() } }, 3000); return }
      armDel = null; s.rem_open = null; await op('delete_reminder', { id: v }); return
    }
    else if (a === 'when') { const [id, st] = v.split('|'); pick = null; await op('edit_reminder', { id, remind_at: st }); return }
    else if (a === 'notime') { pick = null; await op('edit_reminder', { id: v, remind_at: null }); return }
    else if (a === 'rep') { const [id, k] = v.split('|'); await op('edit_reminder', { id, repeat: k }); return }
    else if (a === 'mv') { const [id, l] = v.split('|'); s.rem_last = l; await op('edit_reminder', { id, list: l }); return }
    else if (a === 'pick') {
      if (pick && pick.id === v) pick = null
      else { const r = find(v), d = r && r.remindAt ? fromStamp(r.remindAt) : at(addDays(new Date(), 1), 9); pick = { id: v, y: d.getFullYear(), m: d.getMonth(), day: dkey(d), time: `${pad(d.getHours())}:${pad(d.getMinutes())}`, err: '' } }
    }
    else if (a === 'pm' || a === 'pd') { const i = document.getElementById('remPT'); if (pick && i && i.value.trim()) pick.time = i.value.trim() }
    if (a === 'pm') { if (pick) { const d = new Date(pick.y, pick.m + Number(v), 1); pick.y = d.getFullYear(); pick.m = d.getMonth() } }
    else if (a === 'pd') { if (pick) { pick.day = v; pick.err = ''; pick.touched = true } }
    else if (a === 'pt') { if (pick) { pick.time = v; pick.err = ''; pick.touched = true; const i = document.getElementById('remPT'); if (i) i.value = v } }
    else if (a === 'pclose') { pick = null }
    else if (a === 'pset') {
      if (!pick) return
      const i = document.getElementById('remPT'), t = setPickTime(i ? i.value : pick.time)
      if (!t) { pick.err = 'Write the time like 09:30.'; ctx.render(); return }
      if (!pick.day) { pick.err = 'Pick a day.'; ctx.render(); return }
      const id = pick.id, st = `${pick.day}T${t}`
      pick = null
      await op('edit_reminder', { id, remind_at: st }); return
    }
    else if (a === 'showdone') { s.rem_done = !s.rem_done }
    else if (a === 'newl') { s.rem_newl = v === '1' ? { name: '', color: 'purple' } : null; if (v === '1') setTimeout(() => document.getElementById('remNL')?.focus(), 30) }
    else if (a === 'nlc') { if (s.rem_newl) { const i = document.getElementById('remNL'); s.rem_newl = { name: i ? i.value : s.rem_newl.name, color: v } } }
    else if (a === 'edl') { s.rem_edl = !s.rem_edl; armList = null }
    else if (a === 'lc') { const l = sel(); if (!isSmart(l)) await op('edit_reminder_list', { list: l, color: v }); return }
    else if (a === 'ldel') {
      if (armList !== v) { armList = v; ctx.render(); setTimeout(() => { if (armList === v) { armList = null; ctx.render() } }, 3500); return }
      armList = null; s.rem_edl = false; s.rem_sel = 'today'
      await op('delete_reminder_list', { list: v }); return
    }
    else if (a === 'alerts') { if (alertsSupported()) { try { await Notification.requestPermission() } catch { /* old Safari */ } } }
    ctx.render()
  }

  /* "Call the bank tomorrow at 14:30", "dentist 24 Dec 10:00", "zubař v pátek 9:00": the day and time he typed set the
     reminder and leave the title. A date it cannot read is never guessed: { ask } opens the picker instead. */
  const MON = 'jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec', MONL = `(${MON})(?:uary|ruary|ch|il|e|y|ust|t|tember|ober|ember)?`
  const MCZ = ['led', 'uno', 'brez', 'dub', 'kvet', 'cervn', 'cervenc', 'srp', 'zar', 'rij', 'listopad', 'prosin']
  const MCZR = '(ledna|unora|brezna|dubna|kvetna|cervna|cervence|srpna|zari|rijna|listopadu|prosince)'
  const DAYS_W = [['sunday', 'nedeli', 'nedele'], ['monday', 'pondeli'], ['tuesday', 'utery'], ['wednesday', 'stredu', 'streda'], ['thursday', 'ctvrtek'], ['friday', 'patek'], ['saturday', 'sobotu', 'sobota']]
  function readWhen(raw, now) {
    const text = raw.normalize('NFC'), plain = [...text].map((c) => { const f = c.normalize('NFD').replace(/[\u0300-\u036f]/g, ''); return f.length === c.length ? f : c }).join('').toLowerCase()
    let left = plain
    const cuts = []
    const take = (re) => { const m = left.match(re); if (m) { cuts.push([m.index, m[0].length]); left = left.slice(0, m.index) + '\u0001'.repeat(m[0].length) + left.slice(m.index + m[0].length) } return m }
    const done = (d) => {
      let t = text; for (const [i, n] of cuts.sort((a, b) => b[0] - a[0])) t = t.slice(0, i) + ' ' + t.slice(i + n)
      t = t.replace(/\s{2,}/g, ' ').replace(/[\s,]+$/, '').trim()
      return t ? { title: t, at: `${dkey(d)}T${pad(d.getHours())}:${pad(d.getMinutes())}`, d } : null
    }
    let day = null, h = null, mi = 0, bad = false
    const inn = take(/\b(?:in|za) (\d{1,3}) ?(minut[a-z]*|mins?|hodin[a-z]*|hours?|hrs?|h|days?|dny|dni|den|weeks?|tydn[a-z]*|tyden)\b/)
    if (inn) {
      const n = +inn[1], u = inn[2], d = new Date(now)
      if (u[0] === 'm') { d.setMinutes(d.getMinutes() + n); return done(d) }
      if (u[0] === 'h') { d.setHours(d.getHours() + n); return done(d) }
      d.setDate(d.getDate() + n * (/^[wt]/.test(u) ? 7 : 1)); day = d
    }
    /* dates first, so 28.12. is never read as a time */
    const setDate = (dd, mm, yy) => {
      const y = yy ? (+yy < 100 ? 2000 + +yy : +yy) : now.getFullYear(), d = new Date(y, mm, +dd)
      if (mm < 0 || mm > 11 || d.getMonth() !== mm || d.getDate() !== +dd) { bad = true; return }
      if (!yy && dkey(d) < dkey(now)) d.setFullYear(y + 1)
      day = d
    }
    if (!day) {
      let m
      if ((m = take(new RegExp(`\\b(?:on )?(\\d{1,2})(?:st|nd|rd|th)?\\.? (?:of )?${MONL}\\b\\.?(?: (20\\d\\d)\\b)?`)))) setDate(m[1], MON.split('|').indexOf(m[2]), m[3])
      else if ((m = take(new RegExp(`\\b(?:on )?${MONL}\\.? (\\d{1,2})(?:st|nd|rd|th)?\\b(?![:.]\\d)(?:,? (20\\d\\d)\\b)?`)))) setDate(m[2], MON.split('|').indexOf(m[1]), m[3])
      else if ((m = take(new RegExp(`\\b(\\d{1,2})\\.? ${MCZR}\\b(?: (20\\d\\d)\\b)?`)))) setDate(m[1], MCZ.findIndex((x) => m[2].startsWith(x)), m[3])
      else if ((m = take(/\b(?:on )?(20\d\d)-(\d\d)-(\d\d)\b/))) setDate(m[3], +m[2] - 1, m[1])
      else if ((m = take(/\b(?:on )?(\d{1,2})\. ?(\d{1,2})\.(?: ?(20\d\d)\b)?/))) setDate(m[1], +m[2] - 1, m[3])
      else if ((/\bon \d{1,2}\/|\d:\d\d\b|\d ?[ap]m\b/.test(plain)) && (m = take(/\b(?:on )?(\d{1,2})\/(\d{1,2})(?:\/(20\d\d|\d\d))?\b/))) setDate(m[1], +m[2] - 1, m[3]) // only beside a time or "on": 24/7 and 1/2 are not dates
    }
    if (!day && !bad) {
      /* a weekday in the middle of a title is part of the name ("Watch Friday Night Lights"): it counts at the start or the end, after "on" or "v", or beside a time */
      const WD = '(monday|tuesday|wednesday|thursday|friday|saturday|sunday|pondeli|utery|stredu|ctvrtek|patek|sobotu|nedeli)', T = '(?:(?:at|v|ve) )?\\d{1,2}(?:[:.]\\d\\d| ?[ap]m\\b|\\b)'
      const st = left.match(new RegExp(`^\\s*${WD}\\b`)), named = st && /^\s*\p{Lu}\p{L}*\s+\p{Lu}/u.test(text) && !new RegExp(`^\\s*${WD},? +${T}`).test(left)
      const m = take(/\b(today|tomorrow|dnes|zitra|pozitri)\b/) || take(new RegExp(`\\b(?:on |next |this |v |ve )${WD}\\b`)) || (st && !named ? take(new RegExp(`^\\s*${WD}\\b`)) : null)
        || take(new RegExp(`(?<!\\b(?:black|good|velky) )\\b${WD}\\b(?=[\\s,.!]*$|,? +${T}| +(?:morning|noon|afternoon|evening|rano|dopoledne|odpoledne|vecer)\\b[\\s,.!]*(?:$|${T}))`))
        || take(new RegExp(`(?<=\\d:\\d\\d |\\d ?[ap]m )${WD}\\b`))
      if (m) { const k = m[1], i = DAYS_W.findIndex((w) => w.includes(k)); day = addDays(now, /^(today|dnes)$/.test(k) ? 0 : /^(tomorrow|zitra)$/.test(k) ? 1 : k === 'pozitri' ? 2 : ((i - now.getDay() + 7) % 7 || 7)) }
    }
    if (!day && !bad && /\d:\d\d\b|\d ?[ap]m\b/.test(plain)) { const m = take(/\b(?:on )?(mon|tues?|wed|thu(?:rs)?|fri|sat|sun)\b/); if (m) day = addDays(now, (['sun', 'mon', 'tue', 'wed', 'thu', 'fri', 'sat'].indexOf(m[1].slice(0, 3)) - now.getDay() + 7) % 7 || 7) }
    const tm = take(/\b(?:at |v |ve )?([01]?\d|2[0-3]):([0-5]\d)\b/) || take(/\b(?:at )?(1[0-2]|[1-9]) ?(am|pm)\b/) || (day ? take(/\b(?:at|v|ve) ([01]?\d|2[0-3])\b(?! ?[a-z]{3})/) : null)
    if (tm) { h = +tm[1]; if (/^[ap]m$/.test(tm[2] || '')) h = (h % 12) + (tm[2] === 'pm' ? 12 : 0); else mi = +(tm[2] || 0); if (tm[2] === undefined && h >= 1 && h <= 6) h += 12 }
    /* a day but no time, and something like "v 15", "9.30" or "15 hod" is left: ask, never fall back to 9:00 */
    if (day && h === null && !bad) {
      const m = left.match(/\b(?:at|v|ve|od|from) ([01]?\d|2[0-3])(?:[.]([0-5]\d))?\b/) || left.match(/\b([01]?\d|2[0-3])[.]([0-5]\d)\b/) || left.match(/\b([01]?\d|2[0-3]) ?(?:h|hod|hodin[a-z]*|o'?clock)\b/)
      if (m) return { ask: true, title: raw, time: `${pad(+m[1])}:${m[2] || '00'}` }
    }
    /* something that still looks like a day is left over: ask, never guess */
    if (bad || (!day && (h !== null) && (new RegExp(`\\b(?:next (?:week|month)|weekend|pristi|mon|tues?|wed|thu(?:rs)?|fri|sat|sun|vikend)\\b|\\d(?:st|nd|rd|th)\\b|\\b(?:${MON})\\b|\\b${MCZR}\\b|\\b\\d{1,2}[./]\\d{1,2}`).test(left)))) return { ask: true, title: raw, time: h === null ? '09:00' : `${pad(h)}:${pad(mi)}` }
    if (!day && h === null) return null
    const d = new Date(day || now)
    if (h === null) { if (dkey(d) === dkey(now)) return null; d.setHours(9, 0, 0, 0) } else d.setHours(h, mi, 0, 0)
    if (!day && d <= now) d.setDate(d.getDate() + 1)
    return done(d)
  }
  async function addFrom(input, where) {
    const t = input.value.trim(); if (!t) return
    const s = S(), now = new Date(), ls = lists(), sv = sel(), smart = where === 'page' && isSmart(sv) ? sv : null
    const listId = where === 'page' && !smart ? sv : (ls.some((l) => l.id === s.rem_last) ? s.rem_last : (ls.find((l) => l.id === DEFAULT_LIST_ID) || ls[0]).id)
    const args = { title: t, list: listId }
    if (smart === 'today' || smart === 'scheduled') args.remind_at = nextHour(now)
    if (smart === 'flagged') args.flagged = true
    const w = readWhen(t, now); if (w && w.ask) delete args.remind_at; else if (w) { args.title = w.title; args.remind_at = w.at }
    const had = new Set(reminders().map((r) => r.id))
    input.value = ''
    const r = await op('add_reminder', args)
    if (r.ok && w && w.ask) {
      const made = reminders().find((x) => !had.has(x.id)), d = addDays(now, 1)
      if (made) { if (where === 'page') s.rem_sel = listId; s.rem_open = made.id; pick = { id: made.id, y: d.getFullYear(), m: d.getMonth(), day: dkey(d), time: w.time, err: '' }; ctx.render() }
      ctx.toast('I could not read that date. Tomorrow is picked, change it if it is another day.'); return
    }
    if (r.ok && w) ctx.toast(`Reminder set for ${w.d.toLocaleDateString('en-GB', { weekday: 'long', day: 'numeric', month: 'long', ...(w.d.getFullYear() !== now.getFullYear() ? { year: 'numeric' } : {}) })} at ${w.at.slice(11)}`)
    if (!r.ok) input.value = t
    const again = document.getElementById(input.id); if (again) again.focus()
  }

  document.addEventListener('submit', (e) => {
    const f = e.target.closest && e.target.closest('[data-rem-form]'); if (!f) return
    e.preventDefault()
    const k = f.dataset.remForm
    if (k === 'add') addFrom(f.querySelector('input'), 'page')
    else if (k === 'padd') addFrom(f.querySelector('input'), 'pane')
    else if (k === 'newlist') {
      const i = f.querySelector('input'), name = i.value.trim(), s = S()
      if (!name) return
      const color = (s.rem_newl && s.rem_newl.color) || 'purple'
      s.rem_newl = null
      op('add_reminder_list', { name, color }).then((r) => {
        if (!r.ok) return
        const l = lists().filter((x) => x.name === name).pop()
        if (l) { s.rem_sel = l.id; s.rem_last = l.id; ctx.save() }
        ctx.render()
      })
    }
  })
  document.addEventListener('keydown', (e) => {
    const t = e.target
    if (e.key === 'Escape') {
      if (pick) { e.stopPropagation(); e.preventDefault(); pick = null; ctx.render(); return }
      if (t && t.id && t.id.startsWith('remT-')) { e.stopPropagation(); const r = find(t.id.slice(5)); if (r) t.value = r.title; t.blur(); S().rem_open = null; ctx.render(); return }
      if (t && t.id === 'remNL') { e.stopPropagation(); S().rem_newl = null; ctx.render(); return }
      if (ctx.S.p === 'reminders' && S().rem_open && !(t && t.closest && t.closest('input,textarea'))) { e.stopPropagation(); S().rem_open = null; ctx.render(); return }
      return
    }
    if (e.key === 'Enter' && t && t.id && (t.id.startsWith('remT-') || t.id.startsWith('remLN-'))) { e.preventDefault(); t.blur() }
    if (e.key === 'Enter' && t && t.id === 'remPT') { e.preventDefault(); act('pset') }
  }, true)
  document.addEventListener('focusout', (e) => {
    const t = e.target; if (!t || !t.id) return
    if (t.id.startsWith('remT-')) commitTitle(t)
    else if (t.id.startsWith('remN-')) commitNotes(t)
    else if (t.id.startsWith('remLN-')) commitListName(t)
    else if (t.id === 'remNL' && S().rem_newl) S().rem_newl.name = t.value
  })
  /* Outside click closes the day picker. */
  document.addEventListener('pointerdown', (e) => {
    if (!pick) return
    if (e.target.closest && (e.target.closest('[data-rem-pick]') || e.target.closest('[data-act="x_rem_pick"]') || e.target.closest(`.rmacts [data-act="x_rem_open"][data-v="${pick.id}"]`))) return // Done saves the picked day in act()
    const i = document.getElementById('remPT')
    if (pick.touched && pick.day && setPickTime(i ? i.value : pick.time)) { act('pset'); return } // a day he picked is kept, wherever he clicks next
    pick = null; ctx.render()
  })

  return {
    pages: { reminders: { title: 'Reminders', render: tPage, slot, side: { ws: 'life', label: 'Reminders', icon: 'rem', at: 7, hide: true } } },
    pane: (id) => (id === 'reminders' ? { title: 'Reminders', body: paneBody() } : null),
    act,
  }
}
