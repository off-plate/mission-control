/* The focus timer (Zone pane), the Focus history page and the focus music player. Ported from V1:
   src/pomodoro.tsx, src/zone.tsx, src/focus.tsx, src/mundiplayer.tsx, src/zoneplayer.tsx, src/tunes.ts.

   The timer is NOT kept in this page. It is `activeFocus` in his synced row, the same field the Mac sidebar,
   V1 and the Claude connector read and write, so a block started here runs everywhere and survives a reload.
   Every change goes through the connector's own operations (start_focus, pause_focus, resume_focus,
   stop_focus, extend_focus, start_break): they write activeFocus and bank the minutes as focusSessions +
   ledger rows exactly as V1 does. 'await' (the block finished, his call what next) is stored as null on the
   server, as in V1, and kept on this device so the "Focus finished" popup survives a reload.

   For other pages: data-act="x_focus_start" data-v="<taskId>" starts a block on that task (its estimate is
   the length) and opens the Zone. A block already running is stopped first, its worked minutes banked. */
import { core } from './core.js?v=241950x'

let X = null
const esc = (s) => X.esc(String(s == null ? '' : s))
const FX = () => core.M.ops_focus
const PL = () => core.M.ops_planning
const fmt = (m) => (core.M ? PL().fmtDuration(Math.round(m)) : `${Math.round(m)}m`)
const mmss = (s) => `${String(Math.floor(s / 60)).padStart(2, '0')}:${String(Math.floor(s % 60)).padStart(2, '0')}`
const ms2 = (s) => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}`
const clampN = (v, lo, hi, d) => { const n = Number(v); return Number.isFinite(n) ? Math.min(hi, Math.max(lo, Math.round(n))) : d }
const pragueHM = (iso) => { const t = Date.parse(iso); return Number.isNaN(t) ? '' : new Date(t).toLocaleTimeString('en-GB', { timeZone: 'Europe/Prague', hour: '2-digit', minute: '2-digit' }) }

/* ---------- device settings (V1 kept these per device too: mc-pomodoro) ---------- */
const K = 'mc-glass-focus'
const st = (() => {
  let s = {}; try { s = JSON.parse(localStorage.getItem(K) || '{}') } catch {}
  return { focusMin: clampN(s.focusMin, 5, 90, 25), breakMin: clampN(s.breakMin, 5, 30, 5), await: s.await || null, banked: Array.isArray(s.banked) ? s.banked.slice(-30) : [] }
})()
const persist = () => { try { localStorage.setItem(K, JSON.stringify(st)) } catch {} }

/* ---------- page UI state ---------- */
const F = { sel: null, q: '', steps: {}, set: false, lib: false, libText: '', hf: 'all', edit: null, editMin: 0, editLabel: '', days: 21 }

/* ---------- icons ---------- */
const ICONS = {
  fxstop: '<rect x="7" y="7" width="10" height="10" rx="2" fill="currentColor" stroke="none"/>',
  fxprev: '<path d="M18 6v12L9.5 12z" fill="currentColor" stroke="none"/><path d="M7 6v12" stroke-width="2.4"/>',
  fxnext: '<path d="M6 6v12l8.5-6z" fill="currentColor" stroke="none"/><path d="M17 6v12" stroke-width="2.4"/>',
  fxrep: '<path d="M4 11V9a3 3 0 0 1 3-3h12M16 3l3 3-3 3M20 13v2a3 3 0 0 1-3 3H5M8 21l-3-3 3-3"/>',
  fxshuf: '<path d="M4 7h3c5 0 5 10 10 10h3M4 17h3c1.7 0 2.8-1.1 3.7-2.6M13.3 9.6C14.2 8.1 15.3 7 17 7h3M17 4l3 3-3 3M17 14l3 3-3 3"/>',
  fxcup: '<path d="M5 9h11v5a5 5 0 0 1-5 5h-1a5 5 0 0 1-5-5zM16 10h1.5a2.5 2.5 0 0 1 0 5H16M8 3.5v2.5M11 3.5v2.5"/>',
  fxeye: '<path d="M2.5 12S6 5.5 12 5.5 21.5 12 21.5 12 18 18.5 12 18.5 2.5 12 2.5 12z"/><circle cx="12" cy="12" r="3"/>',
  fxflag: '<path d="M5 21V4M5 4h11l-2 4 2 4H5"/>',
  fxedit: '<path d="M4 20h4L19 9l-4-4L4 16z"/><path d="M13.5 6.5l4 4"/>',
  fxchart: '<path d="M5 20V10M12 20V4M19 20v-7"/>',
  fxmusic: '<path d="M9 18V5l11-2v13"/><circle cx="6.5" cy="18" r="2.5"/><circle cx="17.5" cy="16" r="2.5"/>',
  fxwave: '<path d="M4 10v4M8 6v12M12 9v6M16 5v14M20 10v4"/>',
  fxbell: '<path d="M6 16V11a6 6 0 0 1 12 0v5l1.5 2h-15z"/><path d="M10 20.5a2 2 0 0 0 4 0"/>',
}

/* ---------- reading the timer ---------- */
const blob = () => { const b = core.blob(); return b && typeof b === 'object' ? b : null }
const T0 = () => core.today()
function timer() {
  const b = blob()
  if (!core.ready || !b) return { phase: st.await ? 'await' : 'idle', a: null, left: 0 }
  const a = FX().running(b)
  if (!a) return { phase: st.await ? 'await' : 'idle', a: null, left: 0 }
  const left = FX().secondsLeft(a, Date.now())
  return { phase: a.phase === 'break' ? (a.pausedLeft != null ? 'bpaused' : 'break') : a.pausedLeft != null ? 'paused' : 'running', a, left }
}
const tasks = () => (blob() && Array.isArray(blob().tasks) ? blob().tasks : [])
const taskMin = (t) => (core.M && PL().isEstimated(t) && PL().taskMinutes(t) > 0 ? Math.min(480, Math.round(PL().taskMinutes(t))) : 0)
const SLOT_I = (s) => { const L = (core.M && core.M.SLOTS) || ['morning', 'noon', 'afternoon', 'evening']; const i = L.findIndex((x) => (x && x.id ? x.id : x) === s); return i < 0 ? L.length : i }
function todayList() {
  const T = T0()
  return tasks().filter((t) => t && t.list === 'today' && (t.plannedOn || T) === T)
    .sort((a, b) => (Number(!!a.done) - Number(!!b.done)) || SLOT_I(a.slot) - SLOT_I(b.slot))
}
/* The hand pick, else the first open task on today's list (V1 useFirstMove). A pick clears itself once done or gone. */
function chosen() {
  if (F.sel) { const t = tasks().find((x) => x.id === F.sel && !x.done); if (t) return t; F.sel = null }
  return todayList().find((t) => !t.done) || null
}
function todaySessions() { const b = blob(), T = T0(); return ((b && b.focusSessions) || []).filter((f) => f.day === T) }

/* ---------- sound and notifications (pomodoro.tsx) ---------- */
let audioCtx = null
function chime() {
  try {
    audioCtx = audioCtx || new AudioContext()
    const c = audioCtx; if (c.state === 'suspended') c.resume()
    const t0 = c.currentTime
    for (const [freq, at, d] of [[660, 0, 0.18], [880, 0.22, 0.34]]) {
      const o = c.createOscillator(), g = c.createGain()
      o.type = 'sine'; o.frequency.value = freq
      g.gain.setValueAtTime(0.0001, t0 + at); g.gain.exponentialRampToValueAtTime(0.12, t0 + at + 0.02); g.gain.exponentialRampToValueAtTime(0.0001, t0 + at + d)
      o.connect(g).connect(c.destination); o.start(t0 + at); o.stop(t0 + at + d + 0.05)
    }
  } catch {}
}
const canNotify = () => 'Notification' in window
function askNotify() { try { if (canNotify() && Notification.permission === 'default') Notification.requestPermission().then(() => X.render()) } catch {} ; try { audioCtx = audioCtx || new AudioContext(); if (audioCtx.state === 'suspended') audioCtx.resume() } catch {} }
function notify(title, body) { try { if (canNotify() && Notification.permission === 'granted') new Notification(title, { body, tag: 'mc-pomodoro' }) } catch {} }

/* ---------- timer actions ---------- */
let busy = false
async function run(name, args) {
  if (!core.ready) { X.toast('Loading, one moment'); return { ok: false } }
  busy = true
  try { return await core.op(name, args || {}) } finally { busy = false }
}
/* Every timer action carries the moment it was pressed and the block it was meant for (tools/glass-tools.ts). */
const T = (what, args) => { const { a } = timer(); return run('timer', { do: what, at: Date.now(), ...(a && what !== 'start' && what !== 'break' ? { started_at: Number(a.startedAt) } : {}), ...(args || {}) }) }
async function startOn(taskId, openPane) {
  if (!core.ready || !blob()) { X.toast('Loading, one moment'); return }
  askNotify()
  if (openPane) { X.S.pane = 'zone'; X.S.open = null }
  const t = taskId ? tasks().find((x) => x.id === taskId) : null
  if (t && t.done) { X.toast(`"${t.title}" is already done`); return }
  const { a } = timer()
  if (a && a.phase === 'focus') { const r = await T('stop'); if (!r.ok) return }
  st.await = null; persist()
  const minutes = (t && taskMin(t)) || st.focusMin
  const r = await T('start', t ? { id: t.id, minutes } : { minutes, space: X.S.ws === 'biz' ? 'work' : 'personal' })
  if (r.ok && t) F.sel = t.id
  X.render()
}
const keyOf = (a) => `${a.phase}:${a.startedAt}:${a.blockMin}`
function finish(a) {
  const k = keyOf(a)
  if (st.banked.includes(k)) return
  st.banked.push(k); st.banked = st.banked.slice(-30)
  if (a.phase === 'focus') {
    st.await = { label: a.focusLabel || null, blockMin: Number(a.blockMin) || 0, taskId: a.taskId || null, space: a.space || null }
    chime(); notify('Focus done', 'Your call: break, or keep going.')
  } else { chime(); notify('Break over', 'Back to it when you are ready.') }
  persist()
  /* banks the whole block at the moment it ended, even when this page only opened the next morning; a failure is tried again in a minute, quietly */
  run('timer', { do: 'finish', at: Number(a.endsAt), started_at: Number(a.startedAt) }).then((r) => { if (!r.ok) setTimeout(() => { st.banked = st.banked.filter((x) => x !== k); persist() }, 60000); X.render() })
}
async function moreFocus(min) {
  const w = st.await; st.await = null; persist()
  const t = w && w.taskId ? tasks().find((x) => x.id === w.taskId && !x.done) : null
  const args = t ? { id: t.id, minutes: min } : { minutes: min, space: (w && w.space) || (X.S.ws === 'biz' ? 'work' : 'personal'), ...(w && w.label ? { label: w.label } : {}) }
  const { a } = timer()
  if (a && a.phase === 'focus') await T('extend', { minutes: min })
  else await T('start', args)
  X.render()
}

/* ---------- the tick: the clock comes from endsAt, never from counting ---------- */
let lastKey = '', baseTitle = ''
function tick() {
  if (!X) return
  const tm = timer()
  if (tm.a && tm.a.pausedLeft == null && tm.left === 0 && !busy && core.ready && (!core.live || core.pendingWrites() === 0)) { finish(tm.a); return }
  const key = `${tm.phase}|${tm.a ? keyOf(tm.a) : ''}|${!!st.await}`
  if (key !== lastKey) { lastKey = key; layer(); X.render() }
  paintClock(tm)
  musicTick()
}
function paintClock(tm) {
  const { phase, a, left } = tm
  const live = a != null
  const total = live ? Math.max(1, Number(a.blockMin) * 60) : 1
  const pct = phase === 'await' ? 1 : live ? 1 - left / total : 0
  const z = document.getElementById('fx-clock'); if (z && live) z.textContent = mmss(left)
  const r = document.getElementById('fx-ring'); if (r) { const C = 2 * Math.PI * 96; r.style.strokeDashoffset = String(C * (1 - Math.min(1, Math.max(0, pct)))) }
  const h = document.getElementById('fxh-left'); if (h && live) h.textContent = mmss(left)
  const he = document.getElementById('fxh-el'); if (he && live && a.phase === 'focus') he.textContent = `${fmt(Math.floor((total - left) / 60))} of ${fmt(Number(a.blockMin))}${a.pausedLeft != null ? ', paused' : ''}`
  if (!baseTitle) baseTitle = document.title.replace(/^\d\d:\d\d (Focus|Break), /, '') || 'Mission Control'
  const t = live ? `${mmss(left)} ${a.phase === 'break' ? 'Break' : 'Focus'}, ${baseTitle}` : baseTitle
  if (document.title !== t) document.title = t
}

/* ---------- the Zone pane ---------- */
function zonePane() {
  const I = X.I
  if (!core.ready || !blob()) return { title: 'Zone', body: '<p class="sub" style="padding:6px 4px">Loading</p>' }
  const tm = timer(), { phase, a, left } = tm
  const pick = chosen()
  const idleMin = (pick && taskMin(pick)) || st.focusMin
  const live = a != null
  const C = 2 * Math.PI * 96
  const pct = phase === 'await' ? 1 : live ? 1 - left / Math.max(1, Number(a.blockMin) * 60) : 0
  const title = phase === 'await' ? (st.await.label || 'Focus block') : live ? (a.phase === 'break' ? 'Short break' : (a.focusLabel || 'Focus block')) : pick ? pick.title : 'Nothing on today\u2019s list yet'
  const ic = phase === 'await' ? 'habits' : live ? (a.phase === 'break' ? 'fxcup' : 'fxeye') : 'fxflag'
  const said = { idle: 'Ready', running: 'Focusing', paused: 'Paused', break: 'Break', bpaused: 'Break, paused', await: 'Banked' }[phase]
  const n = todaySessions().length, dots = n % 4 === 0 && n > 0 ? 4 : n % 4
  let i = 0; const ix = () => `style="--i:${i++}"`
  const acts = phase === 'idle' ? `<button class="pill w press" data-act="x_focus_go">Start</button>`
    : phase === 'await' ? `<button class="pill w press" data-act="x_focus_brk">Take the ${st.breakMin}m break</button><button class="pill m press" data-act="x_focus_more">10 more</button>`
    : `<button class="pill w press" data-act="x_focus_${phase === 'paused' || phase === 'bpaused' ? 'resume' : 'pause'}">${phase === 'paused' || phase === 'bpaused' ? 'Resume' : 'Pause'}</button><button class="pill m press" data-act="x_focus_stop">${a.phase === 'break' ? 'End break' : 'Stop'}</button>`
  const queued = live && a.phase === 'focus' && F.sel && pick && pick.id !== a.taskId && pick.title !== a.focusLabel ? pick : null
  let b = `<div class="fxz-what" ${ix()}>${I(ic, 18)}<span data-len="${title.length > 90 ? 'l' : ''}">${esc(title)}</span></div>
  <div ${ix()}><div class="ring fxz-ring"><svg viewBox="0 0 210 210"><circle class="tr" cx="105" cy="105" r="96" fill="none" stroke-width="7"/><circle class="pr${phase === 'break' || phase === 'bpaused' ? ' fxbrk' : ''}" id="fx-ring" cx="105" cy="105" r="96" fill="none" stroke-width="7" stroke-linecap="round" stroke-dasharray="${C}" stroke-dashoffset="${C * (1 - Math.min(1, Math.max(0, pct)))}"/></svg><b class="cond num" id="fx-clock">${phase === 'await' ? 'done' : live ? mmss(left) : mmss(idleMin * 60)}</b><small>${said}</small></div>
  <div class="fxz-dots" title="${dots} of 4 blocks done today" aria-label="${dots} of 4 blocks done today">${[0, 1, 2, 3].map((k) => `<i class="${k < dots ? 'on' : ''}"></i>`).join('')}</div>
  <div class="acts">${acts}<button class="ibs press fxz-gear" data-act="x_focus_set" aria-expanded="${F.set}" aria-label="Timer settings">${I('gear', 17)}</button></div></div>`
  if (queued) b += `<p class="fxz-next" ${ix()}>Next up <b>${esc(queued.title)}</b><button class="pill press" data-act="x_focus_start" data-v="${esc(queued.id)}">Switch now</button></p>`
  if (F.set) b += settingsBox(ix)
  b += taskBox(ix, live && a.phase === 'focus' ? a.taskId : pick && pick.id)
  b += musicBox(ix)
  setTimeout(ensureMusic, 0)
  return { title: 'Zone', body: b, cls: ' fxz' }
}
function stepper(k, v, lo, hi, label) {
  return `<div class="fx-step" role="group" aria-label="${label}"><button class="ibs press" data-act="x_focus_${k}" data-v="-5" aria-label="5 minutes less" ${v <= lo ? 'disabled' : ''}>${X.I('minus', 16)}</button><b class="num">${v}<small>min</small></b><button class="ibs press" data-act="x_focus_${k}" data-v="5" aria-label="5 minutes more" ${v >= hi ? 'disabled' : ''}>${X.I('plus', 16)}</button></div>`
}
function settingsBox(ix) {
  const perm = canNotify() ? Notification.permission : 'unsupported'
  return `<div class="fx-set" ${ix()}>
  <div class="fx-srow"><span>Focus session<small>Used when the task has no estimate</small></span>${stepper('fm', st.focusMin, 5, 90, 'Focus session length')}</div>
  <div class="fx-srow"><span>Short break</span>${stepper('bm', st.breakMin, 5, 30, 'Break length')}</div>
  <div class="fx-srow"><span>Notifications<small>${perm === 'granted' ? 'On. A note shows when a block ends.' : perm === 'denied' ? 'Blocked in the browser settings.' : perm === 'unsupported' ? 'This browser has none.' : 'Off. The chime still plays.'}</small></span>${perm === 'default' ? '<button class="pill press" data-act="x_focus_notify">Allow</button>' : ''}</div></div>`
}
function taskRow(t, activeId, withSteps) {
  const steps = Array.isArray(t.subtasks) ? t.subtasks : []
  const open = steps.length > 0 && (F.steps[t.id] != null ? F.steps[t.id] : activeId === t.id)
  const m = taskMin(t)
  return `<div class="fx-tw${open ? ' open' : ''}"><div class="fx-tr${t.done ? ' on' : ''}${activeId === t.id ? ' act' : ''}">
   <button class="press fx-tk" data-act="x_focus_tick" data-v="${esc(t.id)}" role="checkbox" aria-checked="${!!t.done}" aria-label="${t.done ? 'Reopen' : 'Finish'} ${esc(t.title)}">${X.CK}</button>
   <button class="press fx-tp" data-act="x_focus_pick" data-v="${esc(t.id)}" ${t.done ? 'disabled' : ''} aria-pressed="${activeId === t.id}" title="${t.done ? '' : 'Point the timer at this'}"><span>${esc(t.title)}</span>${m ? `<small class="num">${m}m</small>` : ''}</button>
   ${withSteps && steps.length ? `<button class="press chip fx-sc" data-act="x_focus_steps" data-v="${esc(t.id)}" aria-expanded="${open}" aria-label="${open ? 'Hide' : 'Show'} the steps">${steps.filter((s) => s.done).length}/${steps.length}</button>` : ''}</div>
   ${open ? `<div class="fx-steps">${steps.map((s, k) => `<button class="prow press${s.done ? ' on' : ''}" data-act="x_focus_step" data-v="${esc(t.id)}|${k + 1}|${s.done ? 0 : 1}" role="checkbox" aria-checked="${!!s.done}">${X.CK}<span class="t"><span class="tl">${esc(s.title)}</span></span>${Number(s.estimateMin) > 0 ? `<small class="num">${s.estimateMin}m</small>` : ''}</button>`).join('')}</div>` : ''}</div>`
}
function taskBox(ix, activeId) {
  const q = F.q.trim().toLowerCase()
  const list = todayList(), left = list.filter((t) => !t.done).length
  let h = `<div class="plbl fx-lh" ${ix()}><span>Working on</span><span>${list.length ? (left ? `${left} left today` : 'All done today') : ''}</span></div>
  <div class="pin fx-q" ${ix()}>${X.I('search', 16)}<input id="fx-q" value="${esc(F.q)}" placeholder="Focus on any task, any day" autocomplete="off" aria-label="Search all open tasks">${F.q ? `<button class="ibs press" data-act="x_focus_qx" aria-label="Clear search">${X.I('x', 14)}</button>` : ''}</div>`
  if (q) {
    const res = tasks().filter((t) => t && !t.done && String(t.title || '').toLowerCase().includes(q)).slice(0, 20)
    h += `<div class="fx-tl" ${ix()}>${res.length ? res.map((t) => taskRow(t, activeId, false)).join('') : '<p class="sub fx-none">No open task matches.</p>'}</div>`
    return h
  }
  h += list.length ? `<div class="fx-tl" ${ix()}>${list.map((t) => taskRow(t, activeId, true)).join('')}</div>` : `<p class="sub fx-none" ${ix()}>Nothing on today's list. Search above, or start a plain ${st.focusMin} minute block.</p>`
  return h
}

/* ---------- the music player (mundiplayer.tsx + zoneplayer.tsx + tunes.ts) ---------- */
const PLAYLIST = 'PLSa9TphRQqJ4'
const RES = 'mc-mundi-opus-resume', TITLES = 'mc-tune-titles'
const resume = (() => { try { const r = JSON.parse(localStorage.getItem(RES) || '{}'); return { index: r.index >= 0 ? r.index : 0, pos: r.pos >= 0 ? r.pos : 0, loop: r.loop === true, shuffle: r.shuffle === true } } catch { return { index: 0, pos: 0, loop: false, shuffle: false } } })()
const MO = { wanted: false, ready: false, started: false, track: resume.index, playing: false, pos: 0, dur: 0, loop: resume.loop, shuffle: resume.shuffle, live: [], p: null, autoplay: false, auto: false, lastId: null }
let titles = {}; try { titles = JSON.parse(localStorage.getItem(TITLES) || '{}') } catch {}
const asked = new Set()
export function tuneId(input) {
  const s = String(input || '').trim(); if (!s) return null
  if (/^[\w-]{11}$/.test(s)) return s
  try {
    const u = new URL(s.startsWith('http') ? s : `https://${s}`)
    if (u.hostname.endsWith('youtu.be')) return u.pathname.slice(1, 12) || null
    if (!/(^|\.)youtube\.com$/.test(u.hostname)) return null
    const v = u.searchParams.get('v'); if (v) return v.slice(0, 11)
    const m = u.pathname.match(/\/(shorts|embed|live|v)\/([\w-]{11})/); return m ? m[2] : null
  } catch { return null }
}
function parseTunes(text) { const out = [], seen = new Set(); for (const w of String(text).split(/[\s,]+/)) { const id = tuneId(w); if (!id || seen.has(id)) continue; seen.add(id); out.push(`https://www.youtube.com/watch?v=${id}`) } return out }
const mineTunes = () => { const b = blob(); return (b && Array.isArray(b.tunes) ? b.tunes : []) }
function queue() { const mine = mineTunes().map(tuneId).filter(Boolean); return mine.length ? mine.map((id) => ({ id })) : MO.live }
const titleOf = (id) => titles[id] || id
function wantTitles(ids) {
  const todo = ids.filter((id) => !titles[id] && !asked.has(id)); if (!todo.length) return
  todo.forEach((id) => asked.add(id))
  Promise.all(todo.map(async (id) => { try { const r = await fetch(`https://www.youtube.com/oembed?url=${encodeURIComponent('https://www.youtube.com/watch?v=' + id)}&format=json`); if (!r.ok) return; const j = await r.json(); if (j.title) titles[id] = j.title } catch {} }))
    .then(() => { try { localStorage.setItem(TITLES, JSON.stringify(titles)) } catch {} ; X && X.render(); layer(true) })
}
const thumb = (id) => `https://i.ytimg.com/vi/${id}/mqdefault.jpg`
export function loadYT() {
  if (window.YT && window.YT.Player) return Promise.resolve(window.YT)
  if (globalThis.__ytP) return globalThis.__ytP
  return (globalThis.__ytP = new Promise((res) => {
    const prior = window.onYouTubeIframeAPIReady
    window.onYouTubeIframeAPIReady = () => { try { prior && prior() } catch {} res(window.YT) }
    if (!document.querySelector('script[src="https://www.youtube.com/iframe_api"]')) { const s = document.createElement('script'); s.src = 'https://www.youtube.com/iframe_api'; document.head.appendChild(s) }
  }))
}
function nextIndex(cur, len) { if (MO.shuffle && len > 1) { let i = cur; while (i === cur) i = Math.floor(Math.random() * len); return i } return (cur + 1) % Math.max(1, len) }
function ensureMusic() {
  if (MO.wanted || !X || X.S.pane !== 'zone') return
  MO.wanted = true
  let host = document.getElementById('fx-mo')
  if (!host) { host = document.createElement('div'); host.id = 'fx-mo'; host.setAttribute('aria-hidden', 'true'); host.innerHTML = '<div></div>'; document.body.appendChild(host) }
  loadYT().then((YT) => {
    const q = queue(), first = q[0] && q[0].id
    MO.p = new YT.Player(host.firstChild, {
      width: 320, height: 180, ...(first ? { videoId: (q[MO.track] || q[0]).id } : {}),
      playerVars: { rel: 0, modestbranding: 1, iv_load_policy: 3, playsinline: 1 },
      events: {
        onReady: () => {
          if (!first) MO.p.cuePlaylist({ listType: 'playlist', list: PLAYLIST, index: resume.index, startSeconds: resume.pos })
          else if (resume.pos > 3) MO.p.cueVideoById({ videoId: (q[MO.track] || q[0]).id, startSeconds: resume.pos })
          MO.ready = true
          if (MO.autoplay) { MO.autoplay = false; MO.started = true; MO.p.playVideo() }
          X.render()
        },
        onStateChange: (e) => {
          const was = MO.playing; MO.playing = e.data === 1
          if (!MO.live.length) { const ids = (MO.p.getPlaylist && MO.p.getPlaylist()) || []; if (ids.length) { MO.live = ids.map((id) => ({ id })); wantTitles(ids) } }
          if (e.data === 0) {
            if (MO.loop) { MO.p.seekTo(0, true); MO.p.playVideo() } else jump(nextIndex(MO.track, queue().length), true)
          }
          if (was !== MO.playing) X.render()
        },
      },
    })
  })
}
function jump(i, play) {
  const q = queue(); if (!q.length) return
  MO.track = ((i % q.length) + q.length) % q.length
  const id = q[MO.track].id
  if (MO.ready && MO.p) {
    const cur = MO.p.getVideoData && MO.p.getVideoData() && MO.p.getVideoData().video_id
    if (cur !== id) { if (play || MO.playing) { MO.started = true; MO.p.loadVideoById(id) } else MO.p.cueVideoById(id) }
    else if (play) MO.p.playVideo()
  } else { MO.wanted = false; ensureMusic() }
  saveResume(); X.render()
}
function saveResume() { try { localStorage.setItem(RES, JSON.stringify({ index: MO.track, pos: MO.pos, loop: MO.loop, shuffle: MO.shuffle })) } catch {} }
function toggleMusic() {
  if (!MO.p) { MO.autoplay = true; MO.started = true; MO.wanted = false; ensureMusic(); return }
  if (!MO.ready) { MO.autoplay = true; return }
  if (MO.playing) MO.p.pauseVideo(); else { MO.started = true; MO.p.playVideo() }
}
function seekTo(s) { if (!MO.p || !MO.ready || !MO.dur) return; const t = Math.min(MO.dur, Math.max(0, s)); MO.p.seekTo(t, true); MO.pos = t; paintMusic() }
let mt = 0
function musicTick() {
  if (!MO.ready || !MO.p || !MO.p.getCurrentTime) return
  MO.pos = MO.p.getCurrentTime() || 0; MO.dur = MO.p.getDuration() || 0
  const q = queue(), vid = MO.p.getVideoData && MO.p.getVideoData() && MO.p.getVideoData().video_id
  if (vid && vid !== MO.lastId) { MO.lastId = vid; const k = q.findIndex((x) => x.id === vid); if (k >= 0 && k !== MO.track) { MO.track = k; X.render() } }
  paintMusic()
  if (++mt % 4 === 0) saveResume()
}
function paintMusic() {
  const pct = MO.dur > 0 ? Math.min(100, (MO.pos / MO.dur) * 100) : 0
  const s = document.getElementById('fx-scrub'); if (s) { s.firstChild.style.width = pct + '%'; s.lastChild.style.left = pct + '%'; s.setAttribute('aria-valuenow', String(Math.round(MO.pos))); s.setAttribute('aria-valuemax', String(Math.round(MO.dur))) }
  const a = document.getElementById('fx-mpos'); if (a) a.textContent = ms2(MO.pos)
  const r = document.getElementById('fx-mrem'); if (r) r.textContent = MO.dur > 0 ? '-' + ms2(Math.max(0, MO.dur - MO.pos)) : '-0:00'
}
function musicBox(ix) {
  const I = X.I, q = queue(), mine = mineTunes().length > 0
  if (q.length) wantTitles(q.map((x) => x.id))
  const cur = q[MO.track] || q[0]
  const pct = MO.dur > 0 ? Math.min(100, (MO.pos / MO.dur) * 100) : 0
  const tog = (k, on, ic, l) => `<button class="ibs press fx-tg${on ? ' on' : ''}" data-act="x_focus_${k}" aria-pressed="${on}" aria-label="${l}: ${on ? 'on' : 'off'}">${I(ic, 17)}</button>`
  return `<div class="plbl fx-lh" ${ix()}><span>Focus music</span><button class="pill press fx-lib" data-act="x_focus_mlib">${I(mine ? 'fxedit' : 'plus', 14)}${mine ? 'Edit links' : 'Add your own'}</button></div>
  <div class="fx-pl" ${ix()}>
   <div class="fx-now">${cur ? `<img src="${thumb(cur.id)}" alt="" onerror="this.style.visibility='hidden'">` : `<span class="fx-art0">${I('fxmusic', 20)}</span>`}<span class="fx-meta"><small>${mine ? `Your queue, ${q.length}` : 'Mundi Opus'}</small><b title="${esc(cur ? titleOf(cur.id) : '')}">${esc(cur ? titleOf(cur.id) : MO.wanted ? 'Loading the playlist' : 'Press play')}</b></span></div>
   <div class="fx-scrub" id="fx-scrub" role="slider" aria-label="Seek" aria-valuemin="0" aria-valuemax="${Math.round(MO.dur)}" aria-valuenow="${Math.round(MO.pos)}" tabindex="${MO.ready && MO.dur ? 0 : -1}"><i style="width:${pct}%"></i><b style="left:${pct}%"></b></div>
   <div class="fx-tm num"><span id="fx-mpos">${ms2(MO.pos)}</span><span id="fx-mrem">${MO.dur > 0 ? '-' + ms2(Math.max(0, MO.dur - MO.pos)) : '-0:00'}</span></div>
   <div class="fx-ctl">${tog('mloop', MO.loop, 'fxrep', 'Repeat this track')}<button class="ibs press" data-act="x_focus_mprev" aria-label="Previous track" ${MO.ready ? '' : 'disabled'}>${I('fxprev', 17)}</button><button class="fx-play press" data-act="x_focus_mplay" aria-label="${MO.playing ? 'Pause' : 'Play'}">${I(MO.playing ? 'pause' : 'play', 20)}</button><button class="ibs press" data-act="x_focus_mnext" aria-label="Next track" ${MO.ready ? '' : 'disabled'}>${I('fxnext', 17)}</button>${tog('mshuf', MO.shuffle, 'fxshuf', 'Shuffle')}</div>
  </div>
  ${q.length ? `<div class="fx-qu" ${ix()}>${q.map((r, k) => `<button class="press fx-qr${k === MO.track ? ' on' : ''}" data-act="x_focus_mjump" data-v="${k}" title="${esc(titleOf(r.id))}"><img src="${thumb(r.id)}" alt="" loading="lazy" onerror="this.style.visibility='hidden'"><span>${esc(titleOf(r.id))}</span>${k === MO.track && MO.playing ? I('fxwave', 14) : ''}</button>`).join('')}</div>` : ''}`
}

/* ---------- body layer: the Focus finished popup and the music library (outside the page morph) ---------- */
let layerKey = ''
function layer(force) {
  let el = document.getElementById('fx-layer')
  const want = st.await ? 'await' : F.lib ? 'lib' : ''
  const key = want === 'await' ? `a|${st.await.label}|${st.await.blockMin}|${st.breakMin}` : want === 'lib' ? `l|${mineTunes().join(' ')}|${Object.keys(titles).length}` : ''
  if (!force && key === layerKey) return
  layerKey = key
  if (!want) { if (el) el.remove(); return }
  if (!el) { el = document.createElement('div'); el.id = 'fx-layer'; document.body.appendChild(el) }
  if (want === 'await') {
    const w = st.await
    el.innerHTML = `<div class="cmdk fx-veil" role="dialog" aria-modal="true" aria-label="Focus finished"><div class="box g fx-done"><h2 class="cond">Focus finished</h2><p>${w.label ? esc(w.label) + ', ' : ''}${w.blockMin} minutes, banked. What now?</p><div class="fx-da"><button class="pill w press" data-act="x_focus_brk">Take the ${st.breakMin}m break</button><button class="pill m press" data-act="x_focus_more">10 more minutes</button><button class="pill m press" data-act="x_focus_dismiss">Done for now</button></div></div></div>`
    setTimeout(() => { const b = el.querySelector('.pill.w'); if (b) b.focus() }, 30)
    return
  }
  const mine = mineTunes()
  const had = el.querySelector('#fx-libt'), text = had ? had.value : F.libText
  el.innerHTML = `<div class="cmdk fx-veil" data-act="x_focus_mlibx"><div class="box g fx-libb" role="dialog" aria-modal="true" aria-label="Focus music">
   <div class="fx-lbh"><h2 class="cond">Focus music</h2><button class="ibs press" data-act="x_focus_mlibx" aria-label="Close">${X.I('x', 16)}</button></div>
   ${mine.length ? `<div class="fx-cur">${mine.map((u) => { const id = tuneId(u); return id ? `<div class="fx-cr"><img src="${thumb(id)}" alt=""><span>${esc(titleOf(id))}</span><button class="ibs press" data-act="x_focus_mrm" data-v="${esc(u)}" aria-label="Remove ${esc(titleOf(id))}">${X.I('x', 14)}</button></div>` : '' }).join('')}</div>` : ''}
   <p class="sub">${mine.length ? 'Paste more links to add to the list above. Nothing already there is removed.' : 'Paste YouTube links, one per line. While this is empty, Mundi Opus plays.'}</p>
   <textarea id="fx-libt" spellcheck="false" placeholder="https://www.youtube.com/watch?v=..." aria-label="Add YouTube links">${esc(text)}</textarea>
   <div class="fx-lf"><span class="sub" id="fx-libn"></span><button class="pill w press" data-act="x_focus_madd" id="fx-libadd">Add</button></div></div></div>`
  libCount()
  setTimeout(() => { const t = el.querySelector('#fx-libt'); if (t && document.activeElement !== t) t.focus() }, 30)
}
function libCount() {
  const t = document.getElementById('fx-libt'); if (!t) return
  F.libText = t.value
  const parsed = parseTunes(t.value), have = new Set(mineTunes().map(tuneId)), fresh = parsed.filter((u) => !have.has(tuneId(u)))
  const bad = t.value.split('\n').filter((l) => l.trim() && !parseTunes(l).length).length
  const parts = []
  if (fresh.length) parts.push(`${fresh.length} new ${fresh.length === 1 ? 'track' : 'tracks'}`)
  if (parsed.length > fresh.length) parts.push(`${parsed.length - fresh.length} already in your list`)
  if (bad) parts.push(`${bad} ${bad === 1 ? 'line is' : 'lines are'} not a YouTube link`)
  const n = document.getElementById('fx-libn'); if (n) n.textContent = parts.join(', ')
  const b = document.getElementById('fx-libadd'); if (b) { b.disabled = !fresh.length; b.textContent = fresh.length ? `Add ${fresh.length}` : 'Add' }
  return fresh
}

/* ---------- the Focus history page (focus.tsx) ---------- */
const DOW = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'], MON = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec']
function dayName(d) {
  const T = T0(), y = new Date(`${T}T12:00:00Z`); y.setUTCDate(y.getUTCDate() - 1)
  if (d === T) return 'Today'
  if (d === y.toISOString().slice(0, 10)) return 'Yesterday'
  const x = new Date(`${d}T12:00:00Z`); return `${DOW[x.getUTCDay()]} ${x.getUTCDate()} ${MON[x.getUTCMonth()]}${d.slice(0, 4) !== T.slice(0, 4) ? ' ' + d.slice(0, 4) : ''}`
}
const back = (n) => { const x = new Date(`${T0()}T12:00:00Z`); x.setUTCDate(x.getUTCDate() - n); return x.toISOString().slice(0, 10) }
function historyPage() {
  const I = X.I
  if (!core.ready || !blob()) return '<div class="in"><section class="card g" style="padding:22px"><p class="sub">Loading</p></section></div>'
  const b = blob(), sp = F.hf === 'all' ? undefined : F.hf
  const all = (b.focusSessions || []).filter((f) => f && f.day && (!sp || f.space === sp))
  const tm = timer(), { a, left } = tm
  const elapsed = a && a.phase === 'focus' && a.pausedLeft == null ? Math.max(0, Math.floor((Number(a.blockMin) * 60 - left) / 60)) : 0
  const T = T0()
  const todayMin = all.filter((f) => f.day === T).reduce((s, f) => s + (Number(f.minutes) || 0), 0) + elapsed
  const s7 = PL().focusStats(b, { from: back(6), to: T, ...(sp ? { space: sp } : {}) })
  const s28 = PL().focusStats(b, { from: back(27), to: T, ...(sp ? { space: sp } : {}) })
  const bars = []; const byDay = new Map(s28.buckets.map((x) => [x.day, x.minutes]))
  for (let k = 13; k >= 0; k--) { const d = back(k); bars.push({ d, m: byDay.get(d) || 0 }) }
  const peak = Math.max(60, ...bars.map((x) => x.m))
  const from = back(F.days - 1)
  const days = [...new Set(all.map((f) => f.day))].filter((d) => d >= from).sort((x, y) => y.localeCompare(x))
  const older = all.some((f) => f.day < from)
  let n = 0; const ix = () => `style="--i:${n++}"`
  const tile = (l, v, s) => `<div class="fxs-t"><small>${l}</small><b class="num">${v}</b>${s ? `<span>${s}</span>` : ''}</div>`
  const live = a ? `<section class="card g fxs-live${a.pausedLeft != null ? ' paused' : ''}" ${ix()}><span class="fxs-lw"><b>${esc(a.phase === 'break' ? 'Break' : (a.focusLabel || 'Focus'))}</b><small id="fxh-el">${a.phase === 'focus' ? `${fmt(Math.floor((Number(a.blockMin) * 60 - left) / 60))} of ${fmt(Number(a.blockMin))}${a.pausedLeft != null ? ', paused' : ''}` : `${fmt(Number(a.blockMin))} break${a.pausedLeft != null ? ', paused' : ''}`}</small></span><b class="num fxs-left" id="fxh-left">${mmss(left)}</b>
   <div class="fxs-la"><button class="pill w press" data-act="x_focus_${a.pausedLeft != null ? 'resume' : 'pause'}">${a.pausedLeft != null ? 'Resume' : 'Pause'}</button><button class="pill m press" data-act="x_focus_skip">${a.phase === 'focus' ? 'Skip to break' : 'End break'}</button>${a.phase === 'focus' ? '<button class="pill m press" data-act="x_focus_stop">Stop</button>' : ''}</div></section>` : ''
  const side = `<div class="fxs-side">
   <section class="card g fxs-sum" ${ix()}><div class="fxs-tiles">${tile('Today', fmt(todayMin), elapsed ? 'with the running block' : '')}${tile('Last 7 days', fmt(s7.totalMin), `${s7.blocks} ${s7.blocks === 1 ? 'block' : 'blocks'}`)}${tile('Daily average', fmt(Math.round(s7.totalMin / 7)), 'last 7 days')}${tile('Last 4 weeks', fmt(s28.totalMin), `${s28.blocks} ${s28.blocks === 1 ? 'block' : 'blocks'}`)}</div>
    <div class="fxs-bars" aria-label="Minutes per day, last 14 days">${bars.map((x) => `<i style="--h:${(x.m / peak * 100).toFixed(1)}%" class="${x.d === T ? 'td' : ''}" title="${dayName(x.d)}: ${fmt(x.m)}"></i>`).join('')}</div><div class="fxs-be"><span>${dayName(bars[0].d)}</span><span>Today</span></div></section>
   ${live}
   ${s28.topLabels.length ? `<section class="card g fxs-top" ${ix()}><p class="drl">Most time, last 4 weeks</p>${s28.topLabels.slice(0, 5).map((t) => `<div class="fxs-tl"><span>${esc(t.label)}</span><small class="num">${fmt(t.minutes)}</small><i style="--w:${(t.minutes / s28.topLabels[0].minutes * 100).toFixed(1)}%"></i></div>`).join('')}</section>` : ''}
   <section class="card g fxs-set" ${ix()}><p class="drl">Timer</p><div class="fx-srow"><span>Focus length<small>When the task has no estimate</small></span>${stepper('fm', st.focusMin, 5, 90, 'Focus length')}</div><div class="fx-srow"><span>Break after each block</span>${stepper('bm', st.breakMin, 5, 30, 'Break length')}</div></section></div>`
  const row = (f) => {
    if (F.edit === f.id) return `<div class="fxs-r ed"><input id="fx-el" value="${esc(F.editLabel)}" placeholder="What was it for" autocomplete="off" aria-label="What this block was for">${stepper('em', F.editMin, 1, 480, 'Minutes')}<button class="pill w press" data-act="x_focus_esave">Save</button><button class="ibs press" data-act="x_focus_editx" aria-label="Cancel">${I('x', 15)}</button></div>`
    return `<div class="fxs-r"><span class="fxs-n">${esc(f.label || 'Focus block')}</span>${f.space === 'work' && F.hf === 'all' ? '<small class="fxs-sp">Work</small>' : ''}${pragueHM(f.at) ? `<small class="num">${pragueHM(f.at)}</small>` : ''}<span class="chip num">${fmt(Number(f.minutes) || 0)}</span><span class="fxs-tools"><button class="ibs press" data-act="x_focus_edit" data-v="${esc(f.id)}" aria-label="Edit this ${f.minutes} minute block">${I('fxedit', 15)}</button><button class="ibs press" data-act="x_focus_del" data-v="${esc(f.id)}" aria-label="Remove this ${f.minutes} minute block">${I('trash', 15)}</button></span></div>`
  }
  const list = days.length ? days.map((d) => {
    const L = all.filter((f) => f.day === d).sort((x, y) => String(y.at || '').localeCompare(String(x.at || '')))
    return `<section class="card g fxs-day" ${ix()}><div class="fxs-dh"><b>${dayName(d)}</b><span class="num">${fmt(L.reduce((s, f) => s + (Number(f.minutes) || 0), 0))}</span></div>${L.map(row).join('')}</section>`
  }).join('') + (older ? `<button class="pill press fxs-older" data-act="x_focus_older">Show older days</button>` : '') : `<section class="card g" ${ix()} style="padding:22px"><p class="sub">No focus blocks${older ? ` in the last ${F.days} days` : ' yet'}. Start one from a task and it lands here.</p>${older ? '<button class="pill press" data-act="x_focus_older" style="margin-top:12px">Show older days</button>' : ''}</section>`
  return `<div class="in"><div class="fxs">${side}<div class="fxs-list">${list}</div></div></div>`
}
function historySlot() {
  return `<div class="seg g" data-seg role="tablist" aria-label="Space">${[['all', 'All'], ['personal', 'Personal'], ['work', 'Work']].map(([k, l]) => `<button class="press" role="tab" data-act="x_focus_hf" data-v="${k}" aria-pressed="${F.hf === k}">${l}</button>`).join('')}<i class="lens g"></i></div><button class="pill w press fxs-go" data-act="x_focus_zone">${X.I('zone', 16)}Open the timer</button>`
}

/* ---------- actions ---------- */
async function act(a, v) {
  const S = X.S
  if (a === 'start') return startOn(v, true)
  if (a === 'go') { const t = chosen(); return startOn(t ? t.id : null, false) }
  if (a === 'pick') { F.sel = F.sel === v ? null : v; F.q = ''; const i = document.getElementById('fx-q'); if (i) i.value = ''; return X.render() }
  if (a === 'pause') { await T('pause'); return X.render() }
  if (a === 'resume') { await T('resume'); return X.render() }
  if (a === 'stop') { const r = await T('stop'); if (r.ok && /logged/.test(r.text)) X.toast(r.text); return X.render() }
  if (a === 'skip') {
    const { a: cur } = timer()
    if (!cur) return
    const r = await T('stop'); if (!r.ok) return
    if (cur.phase === 'focus') await T('break', { minutes: st.breakMin })
    return X.render()
  }
  if (a === 'brk') { st.await = null; persist(); layer(); await T('break', { minutes: st.breakMin }); return X.render() }
  if (a === 'more') { layer(); return moreFocus(10) }
  if (a === 'dismiss') { st.await = null; persist(); layer(); return X.render() }
  if (a === 'set') { F.set = !F.set; return X.render() }
  if (a === 'fm') { st.focusMin = clampN(st.focusMin + Number(v), 5, 90, 25); persist(); return X.render() }
  if (a === 'bm') { st.breakMin = clampN(st.breakMin + Number(v), 5, 30, 5); persist(); return X.render() }
  if (a === 'notify') { askNotify(); return }
  if (a === 'qx') { F.q = ''; const i = document.getElementById('fx-q'); if (i) i.value = ''; return X.render() }
  if (a === 'steps') { const t = tasks().find((x) => x.id === v); const tm = timer(); const act0 = tm.a && tm.a.phase === 'focus' ? tm.a.taskId : chosen() && chosen().id; const open = F.steps[v] != null ? F.steps[v] : act0 === v; F.steps[v] = !open; if (!t) delete F.steps[v]; return X.render() }
  if (a === 'tick') { const t = tasks().find((x) => x.id === v); if (!t) return; await core.op(t.done ? 'reopen_task' : 'complete_task', { id: t.id }); return }
  if (a === 'step') { const [id, k, d] = String(v).split('|'); await core.op('tick_step', { id, step: Number(k), done: d === '1' }); return }
  /* music */
  if (a === 'mplay') return toggleMusic()
  if (a === 'mprev') return jump(MO.track - 1, MO.playing)
  if (a === 'mnext') return jump(MO.shuffle ? nextIndex(MO.track, queue().length) : MO.track + 1, MO.playing)
  if (a === 'mjump') return jump(Number(v), true)
  if (a === 'mloop') { MO.loop = !MO.loop; saveResume(); return X.render() }
  if (a === 'mshuf') { MO.shuffle = !MO.shuffle; saveResume(); return X.render() }
  if (a === 'mlib') { F.lib = true; layer(true); return }
  if (a === 'mlibx') { F.lib = false; layer(); return }
  if (a === 'madd') {
    const fresh = libCount() || []; if (!fresh.length) return
    const r = await core.op('change_links', { field: 'tunes', add: fresh })
    if (r.ok) { F.libText = ''; F.lib = false; wantTitles(fresh.map(tuneId)); layer(); X.toast(`Added ${fresh.length} ${fresh.length === 1 ? 'track' : 'tracks'}`) }
    return
  }
  if (a === 'mrm') { const r = await core.op('change_links', { field: 'tunes', remove: [v] }); if (r.ok) layer(true); return }
  /* history */
  if (a === 'hf') { F.hf = v; return X.render() }
  if (a === 'zone') { S.pane = 'zone'; return X.render() }
  if (a === 'older') { F.days += 30; return X.render() }
  if (a === 'edit') { const f = ((blob() && blob().focusSessions) || []).find((x) => x.id === v); if (!f) return; F.edit = v; F.editMin = Number(f.minutes) || 1; F.editLabel = f.label || ''; X.render(); setTimeout(() => { const i = document.getElementById('fx-el'); if (i) { i.value = F.editLabel; i.focus() } }, 0); return }
  if (a === 'editx') { F.edit = null; return X.render() }
  if (a === 'em') { F.editMin = clampN(F.editMin + Number(v), 1, 480, F.editMin); return X.render() }
  if (a === 'esave') {
    const i = document.getElementById('fx-el'); if (i) F.editLabel = i.value
    const id = F.edit; F.edit = null
    const r = await core.op('edit_focus_block', { id, minutes: F.editMin, label: F.editLabel })
    if (!r.ok) F.edit = id
    return X.render()
  }
  if (a === 'del') { const r = await core.op('delete_focus_block', { id: v }); if (r.ok) X.toast(r.text.replace(/ A habit.*$/, '')); return }
}

/* ---------- DOM listeners for the inputs this module owns ---------- */
function listen() {
  document.addEventListener('input', (e) => {
    const t = e.target; if (!t || !t.id) return
    if (t.id === 'fx-q') { F.q = t.value; const p = t.selectionStart; X.render(); const n = document.getElementById('fx-q'); if (n) { n.value = F.q; n.focus(); try { n.setSelectionRange(p, p) } catch {} } }
    else if (t.id === 'fx-el') F.editLabel = t.value
    else if (t.id === 'fx-libt') libCount()
  })
  document.addEventListener('keydown', (e) => {
    const t = e.target
    if (F.lib && e.key === 'Escape') { e.stopPropagation(); e.preventDefault(); F.lib = false; layer(); return }
    if (!t || !t.id) return
    if (t.id === 'fx-q') {
      if (e.key === 'Escape') { e.stopPropagation(); act('qx') }
      if (e.key === 'Enter') { e.preventDefault(); const q = F.q.trim().toLowerCase(); const hit = q && tasks().find((x) => x && !x.done && String(x.title || '').toLowerCase().includes(q)); if (hit) act('pick', hit.id) }
    }
    if (t.id === 'fx-el') { if (e.key === 'Enter') { e.preventDefault(); act('esave') } if (e.key === 'Escape') { e.stopPropagation(); act('editx') } }
    if (t.id === 'fx-scrub' && MO.ready && MO.dur) { if (e.key === 'ArrowRight') { e.preventDefault(); seekTo(MO.pos + 5) } if (e.key === 'ArrowLeft') { e.preventDefault(); seekTo(MO.pos - 5) } }
  }, true)
  const seekAt = (x) => { const el = document.getElementById('fx-scrub'); if (!el || !MO.ready || !MO.dur) return; const r = el.getBoundingClientRect(); seekTo(Math.min(1, Math.max(0, (x - r.left) / r.width)) * MO.dur) }
  let drag = false
  document.addEventListener('pointerdown', (e) => { if (e.target.closest && e.target.closest('#fx-scrub')) { drag = true; seekAt(e.clientX) } })
  document.addEventListener('pointermove', (e) => { if (drag && e.buttons === 1) seekAt(e.clientX) })
  document.addEventListener('pointerup', () => { drag = false })
  addEventListener('beforeunload', saveResume)
  document.addEventListener('visibilitychange', () => { if (!document.hidden) tick() })
}

/* ---------- demo rows (signed out only; invented) ---------- */
function seed(b) {
  const T = core.today(), d = (n) => { const x = new Date(`${T}T12:00:00Z`); x.setUTCDate(x.getUTCDate() - n); return x.toISOString().slice(0, 10) }
  const labels = ['Write the project brief', 'Plan the week', 'Study for the course', 'Clear the inbox', 'Read the report']
  let s = 11; const rnd = () => { s = (s * 16807) % 2147483647; return s / 2147483647 }
  for (let k = 13; k >= 1; k--) {
    const n = Math.floor(rnd() * 3.2)
    for (let j = 0; j < n; j++) { const m = [25, 30, 45, 50, 15][Math.floor(rnd() * 5)]; b.focusSessions.push({ id: `fxd-${k}-${j}`, day: d(k), minutes: m, label: labels[Math.floor(rnd() * labels.length)], space: rnd() < 0.3 ? 'work' : 'personal', at: `${d(k)}T${String(8 + j * 3).padStart(2, '0')}:20:00.000Z` }) }
  }
  b.focusSessions.push({ id: 'fxd-0-0', day: T, minutes: 25, label: 'Plan the week', space: 'personal', at: new Date(Date.now() - 2 * 3600000).toISOString() })
  b.focusSessions.sort((x, y) => (y.day + (y.at || '')).localeCompare(x.day + (x.at || '')))
  if (!b.tasks.some((t) => t.list === 'today')) {
    b.tasks.push(
      { id: 'fxt-1', title: 'Write the project brief', done: false, space: 'personal', list: 'today', plannedOn: T, slot: 'morning', estimateMin: 45, estimated: true, addedAt: 1 },
      { id: 'fxt-2', title: 'Plan the week', done: false, space: 'personal', list: 'today', plannedOn: T, slot: 'noon', estimateMin: 30, estimated: true, addedAt: 2, subtasks: [{ id: 'fxs-1', title: 'Look at the calendar', done: true, estimateMin: 10 }, { id: 'fxs-2', title: 'Pick three priorities', done: false, estimateMin: 10 }, { id: 'fxs-3', title: 'Block the time', done: false, estimateMin: 10 }] },
      { id: 'fxt-3', title: 'Clear the inbox', done: false, space: 'work', list: 'today', plannedOn: T, slot: 'afternoon', estimateMin: 20, estimated: true, addedAt: 3 },
      { id: 'fxt-4', title: 'Renew the library card', done: false, space: 'personal', list: 'backlog', addedAt: 4 },
    )
  }
  if (!Array.isArray(b.ledger)) b.ledger = []
}

export function init(ctx) {
  X = ctx
  Object.assign(ctx.P, ICONS)
  if (!document.querySelector('link[href^="focus.css"]')) document.head.insertAdjacentHTML('beforeend', '<link rel="stylesheet" href="focus.css?v=241950x">')
  core.seed(seed)
  core.onReady(() => { lastKey = ''; tick() })
  listen()
  setInterval(tick, 500)
  layer()
  return {
    pages: { focus: { title: 'Focus', render: historyPage, slot: historySlot, side: { ws: 'life', label: 'Focus', icon: 'zone', at: 7, hide: true } } },
    pane: (id) => (id === 'zone' ? zonePane() : null),
    act,
    /* For the shell: is a focus or break block live right now (the rail's dot). */
    live: () => { const p = timer().phase; return p !== 'idle' && p !== 'await' },
  }
}
