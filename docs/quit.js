/* Habits & Goals > Challenges and > Quitting. Built new on 2027-01-01, his request: challenges are a choice with a
   small reward, never a must, and a slip never throws the earlier clean days away.
   Challenges are the rows the phone app keeps too (profile settings, map by id; the shape and the one counting rule
   live in the connector's ops-challenges.ts, used here as core.M.ops_challenges). Slips and habit ticks stay where
   they were. hab.js owns the sheet layer and passes its helpers in as K. */
import { core } from './core.js?v=011912x'
import { moneyStore } from './money.js?v=011912x'

const REWARDS = ['Film night', 'Free evening', 'Day trip', 'Favourite food']
const STEPS = [1, 3, 7, 14, 30, 60, 90, 180, 365]
const WDL = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday']
const gap = (a, b) => Math.round((Date.parse(b + 'T12:00:00Z') - Date.parse(a + 'T12:00:00Z')) / 864e5)
const median = (l) => { const s = [...l].sort((a, b) => a - b); return s.length ? Math.round((s[(s.length - 1) >> 1] + s[s.length >> 1]) / 2) : 0 }

export function makeQuit(K) {
  const { I, esc, icHtml, icOf, colOf, model, run, draw, S, fmtD, fmtDY, plural, lb, dateField, fld, fdiv, ctx } = K
  const C = () => core.M.ops_challenges
  const rows = () => moneyStore.map('challenges')
  const put = (patch) => moneyStore.saveMap('challenges', Object.fromEntries(Object.entries(patch).map(([id, c]) => [id, { ...c, at: Date.now() }])))
  const edit = (id, patch) => moneyStore.changeRow('challenges', id, (c) => ({ ...c, ...(typeof patch === 'function' ? patch(c) : patch), at: Date.now() }))
  const days = (n) => plural(n, 'day')
  const undo = (text, back) => (globalThis.__mcUndo ? globalThis.__mcUndo(text, back) : ctx().toast(text))
  const loading = '<div class="in"><section class="card g" style="padding:22px"><p class="sub">Loading</p></section></div>'
  const wait = () => { const e = moneyStore.error(); return e ? `<div class="in"><section class="card g" style="padding:22px"><p class="sub">The challenges could not be read.</p><button class="pill m press" data-act="x_hab_cretry">Try again</button></section></div>` : loading }
  const habitOf = (m, c) => (c.h ? m.b.habits.find((h) => h && h.id === c.h) : null)
  const tint = (m, c) => { const h = habitOf(m, c); return h ? colOf(h) : '#FACC15' }
  const cicon = (m, c, s) => { const h = habitOf(m, c); return h ? icHtml(icOf(h), s) : icHtml(c.k === 'quit' ? 'hourglass' : 'flag', s) }

  /* ================= numbers of one thing he leaves out ================= */
  /** Clean runs, oldest first, the last one still running. A run ends the day before a slip. */
  function runsOf(m, h) {
    if (!h.quitSince) return []
    const sl = [...new Set(m.slips.filter((s) => s.habitId === h.id && s.day >= h.quitSince && s.day <= m.t).map((s) => s.day))].sort(), out = []
    let from = h.quitSince
    for (const d of sl) { const n = gap(from, d); if (n > 0) out.push({ from, to: m.g.addDays(d, -1), n }); from = m.g.addDays(d, 1) }
    out.push({ from, to: m.t, n: Math.max(0, gap(from, m.t)), now: true }); return out
  }
  function stats(m, h) {
    const R = runsOf(m, h), past = R.filter((r) => !r.now).map((r) => r.n), sl = [...new Set(m.slips.filter((s) => s.habitId === h.id).map((s) => s.day))].filter((d) => d <= m.t).sort()
    const end = sl[sl.length - 1] === m.t ? m.t : m.g.addDays(m.t, -1), span = h.quitSince ? Math.max(0, Math.min(30, gap(h.quitSince, end) + 1)) : 0, from = m.g.addDays(end, 1 - span) // today counts only once it is decided
    const clean = m.g.daysClean(h, m.slips, m.t) ?? 0, usual = past.length >= 3 ? median(past.slice(-12)) : 0, best = Math.max(0, ...past, clean)
    const week = sl.slice(-24).reduce((a, d) => { a[core.M.weekdayIndex(d)]++; return a }, [0, 0, 0, 0, 0, 0, 0])
    return { h, R, sl, clean, usual, best, span, kept: span - sl.filter((d) => d >= from).length, last: sl[sl.length - 1] || '', today: sl[sl.length - 1] === m.t, week }
  }
  /** The next thing to reach: the next step, or his usual run when that is closer. Never a number far away. */
  function nextOf(x) { if (!x.clean) return { to: 1, t: x.today ? 'Tomorrow is day 1' : 'Today is the first day' }; const n0 = STEPS.find((s) => s > x.clean) || 1e9; if (x.usual > x.clean && x.usual <= n0) return { to: x.usual, t: `${days(x.usual - x.clean)} to your usual run` }; const n = STEPS.find((s) => s > x.clean) || (Math.floor(x.clean / 365) + 1) * 365; return { to: n, t: n === x.best + 1 && x.best ? 'One more is your longest run' : `${n - x.clean} more ${n - x.clean === 1 ? 'day' : 'days'} to reach ${n}` } }

  /* ================= the lanterns ================= */
  /** One light for every day he has to keep. Kept ones are lit, a miss takes none away. */
  function lights(c, s, small) {
    const openToday = s.state === 'run' && s.days.length && s.days[s.days.length - 1][1] === 2
    return `<div class="ch-l${small ? ' sm' : ''}" role="img" aria-label="${s.kept} of ${c.n} days kept">${Array.from({ length: c.n }, (_, i) => `<i class="${i < s.kept ? 'f' : i === s.kept && openToday ? 'td' : ''}"></i>`).join('')}</div>`
  }
  const spare = (c, s) => { const l = c.j - s.missed; return !c.j ? 'No day to miss' : l <= 0 ? 'No miss left' : `${plural(l, 'miss', 'misses')} left` }

  /* ================= the scenes: the phone's own places (place.js, CityEngine), drawn flat. One subject, one picture:
     days done are the lit windows of a house on the water, days clean are lanterns on cords. ================= */
  const LIT = ['#ffd27a', '#ffc061', '#ffe0a0', '#f7b566'], LAMP = ['#ffa54a', '#ffbb63', '#ff935a'], DARK = '#1a3f49'
  const n1 = (v) => +v.toFixed(1)
  const box = (x, y, w, h, f, r = 0, more = '') => `<rect x="${n1(x)}" y="${n1(y)}" width="${n1(w)}" height="${n1(h)}" rx="${r}" fill="${f}"${more}/>`
  const glow = (x, y, r, f, o) => `<circle cx="${n1(x)}" cy="${n1(y)}" r="${r}" fill="${f}" opacity="${o}"/>`
  /* the canal town in true perspective, the same every time it is drawn: buildings on both banks running to the evening sky, farther ones in haze */
  const HZ = 262, F = 250, CAM = 4.2
  const pr = (X, Y, Z) => [180 + (F * X) / Z, HZ - (F * (Y - CAM)) / Z]
  const quad = (pts, f, more = '') => `<path d="M${pts.map(([x, y]) => `${n1(x)} ${n1(y)}`).join('L')}Z" fill="${f}"${more}/>`
  const blend = (a, b, t) => '#' + [1, 3, 5].map((i) => Math.round(parseInt(a.slice(i, i + 2), 16) * (1 - t) + parseInt(b.slice(i, i + 2), 16) * t).toString(16).padStart(2, '0')).join('')
  const HAZE = '#8a7a68'
  function building(side, z, i) {
    const h = 6 + ((i * 53) % 9) + (z > 34 ? 2 : 0), w = 5 + ((i * 31) % 4), d = z * 0.24, x = side * (6 + ((i * 17) % 3) * 0.5), far = Math.min(0.82, Math.max(0, (z - 14) / 120))
    const front = blend('#163036', HAZE, far), inner = blend('#0f242a', HAZE, far), lit = blend('#ffc873', HAZE, far * 0.7), dim = blend('#2a4a50', HAZE, far)
    let out = quad([pr(x, 0, z), pr(x, h, z), pr(x, h, z + d), pr(x, 0, z + d)], inner) + quad([pr(x, 0, z), pr(x, h, z), pr(x + side * w, h, z), pr(x + side * w, 0, z)], front)
      + quad([pr(x, h, z), pr(x, h + 0.35, z), pr(x + side * w, h + 0.35, z), pr(x + side * w, h, z)], blend('#2b4d52', HAZE, far))
    if (z < 70) for (let r = 1; r < h - 0.8; r += 1.25) {
      for (let q = 0; q < 3; q++) { const za = z + d * (q + 0.25) / 3.2, zb = za + d * 0.17, on = (i * 7 + Math.round(r) * 3 + q * 5) % 11 < 2; out += quad([pr(x, r, za), pr(x, r + 0.65, za), pr(x, r + 0.65, zb), pr(x, r, zb)], on ? lit : dim) }
      for (let q = 0; q < Math.floor(w / 1.4); q++) { const xa = x + side * (0.5 + q * 1.4), xb = xa + side * 0.7, on = (i * 5 + Math.round(r) * 7 + q * 3) % 13 < 2; out += quad([pr(xa, r, z), pr(xa, r + 0.65, z), pr(xb, r + 0.65, z), pr(xb, r, z)], on ? lit : dim) }
    }
    return out
  }
  const ZS = [96, 74, 58, 45, 35, 27, 20, 15]
  const TOWN = ZS.map((z, i) => building(-1, z, i * 2 + 1) + building(1, z, i * 2 + 6)
    + (i === 2 ? `<path d="M${n1(pr(-6, 6, z)[0])} ${n1(pr(0, 6, z)[1])}H${n1(pr(6, 6, z)[0])}" stroke="#203a3e" stroke-width="2"/>` + [-4, 4].map((X) => quad([pr(X, 0, z), pr(X, 6.6, z), pr(X + 0.4, 6.6, z), pr(X + 0.4, 0, z)], '#203a3e')).join('') + quad([pr(-5.4, 6.4, z), pr(-5.4, 7, z), pr(5.4, 7, z), pr(5.4, 6.4, z)], '#7c3b30') : '')).join('')
  const WATER = Array.from({ length: 34 }, (_, i) => box(100 - i * 12 - ((i * 13) % 9), HZ + 8 + i * i * 0.26 + i * 2, 160 + i * 24, 1 + i * 0.09, '#0a1d22', 1, ' opacity=".14"') + (i % 3 === 1 ? box(150 + ((i * 41) % 60), HZ + 12 + i * 8, 24 - i * 0.4, 1.4, '#d99a66', 1, ` opacity="${n1(Math.max(0.08, 0.4 - i * 0.012))}"`) : '')).join('')
  const WET = `<path d="M${n1(pr(-6, 0, 110)[0])} ${n1(pr(0, 0, 110)[1])}H${n1(pr(6, 0, 110)[0])}L520 540H-160Z" fill="#12333a"/>`
  const scene = (hero, reflect, label, cls = '') => `<svg class="sc${cls}" viewBox="0 0 360 540" preserveAspectRatio="xMidYMin slice" role="img" aria-label="${esc(label)}">
    ${glow(292, 96, 30, '#f2ecd8', 0.12)}${glow(292, 96, 10, '#f2ecd8', 0.9)}${glow(180, HZ, 92, '#e09a63', 0.16)}${glow(180, HZ, 48, '#ffc98f', 0.2)}${TOWN}${WET}
    <g opacity=".3" transform="translate(0 600) scale(1 -1)">${reflect}</g>${WATER}${hero}</svg>`
  /** cells, one for each turn from the first: 'l' kept, 'x' more than asked, 't' today still open (with its part), '' dark (missed or to come).
   *  Missed is never red: its window simply stays dark in its own place. */
  function tower(cells, o = {}) {
    const N = Math.max(o.of || 0, cells.length, 1), lit = cells.filter((c) => c[0] === 'l' || c[0] === 'x').length
    const pf = N <= 12 ? 4 : N <= 20 ? 5 : cells.length >= 100 ? 14 : 7, all = Math.ceil(N / pf), at = Math.max(0, cells.length - 1)
    const rows = Math.min(10, o.won ? all : Math.max(Math.min(5, all), Math.floor(at / pf) + 3), all), lo = Math.max(0, Math.min(all - rows, Math.floor(at / pf) + 3 - rows))
    const ch = Math.min(24, 180 / rows), cw = Math.min(ch * 0.85 + 3, 168 / pf), W = pf * cw + 18, x0 = 170 - W / 2, x1 = x0 + W, base = 300, door = 24, H = rows * ch + 10, top = base - door - H, D = 26
    let win = '', warm = '', side = '', burst = ''
    for (let r = 0; r < rows; r++) {
      for (let q = 0; q < pf; q++) {
        const i = (lo + r) * pf + q; if (i >= N) continue
        const [v, part] = cells[i] || [''], x = x0 + 9 + q * cw + cw * 0.16, y = base - door - (r + 1) * ch + ch * 0.17 - 1, w = cw * 0.68, h = ch * 0.66, today = o.pop && i === at
        if (today && (v === 'l' || v === 'x' || part)) burst = `<circle class="burst" cx="${n1(x + w / 2)}" cy="${n1(y + h / 2)}" r="${n1(h * 4.5)}" fill="#ffe2a0"/>`
        if (v === 'l' || v === 'x') warm += box(x, y, w, h, v === 'x' ? '#fff0c4' : LIT[i % 4], 1.4, today ? ' class="pop"' : '')
        else { win += box(x, y, w, h, DARK, 1.4, v === 't' ? ' stroke="#ffb95e" stroke-width="1.5"' : ''); if (v === 't' && part) warm += box(x, y + h * (1 - part), w, h * part, '#ffe6a8', 1.4, o.pop ? ' class="pop"' : '') }
      }
      for (let k = 0; k < 2; k++) side += box(x1 + 5 + k * 10, base - door - (r + 1) * ch + ch * 0.17 + 2 + k * 2, 6, ch * 0.6, (r * 5 + k * 3) % 7 === 0 && lo + r <= at / pf ? '#b98b4e' : '#14333b', 1)
    }
    const built = o.built || 0, end = !!o.won && !o.open
    const bulbs = (dir, from) => `<path d="M${n1(from)} ${n1(top + 2)}Q${n1(from + dir * 22)} ${n1(top + (base - top) * 0.75)} ${n1(from + dir * 66)} ${base - 4}" stroke="#3a4f52" fill="none" stroke-width=".8"/>` + Array.from({ length: 9 }, (_, i) => { const u = (i + 0.6) / 9.4, a = 1 - u, x = a * a * from + 2 * a * u * (from + dir * 22) + u * u * (from + dir * 66), y = a * a * (top + 2) + 2 * a * u * (top + (base - top) * 0.75) + u * u * (base - 4); return glow(x, y, 5.5, '#ffd27a', 0.22) + glow(x, y, 2.2, '#ffe2a0', 1) }).join('')
    const body = `${box(x0, top, W, H + door, '#47706f')}<path d="M${n1(x1)} ${n1(top)}L${n1(x1 + D)} ${n1(top + 10)}L${n1(x1 + D)} ${base}L${n1(x1)} ${base}Z" fill="#2c4f53"/>${box(x0, top, 4, H + door, '#547a78')}${side}${win}<g class="warm">${warm}</g>${burst}
      ${box(160, base - door + 4, 20, door - 4, built >= 1 ? '#ffc873' : DARK, 2, built >= 1 ? ' class="warm"' : '')}
      <path d="M${n1(x0 - 16)} ${n1(top + 3)}L${n1(x0 + 14)} ${n1(top - 17)}L${n1(x1 - 6)} ${n1(top - 17)}L${n1(x1 + D + 10)} ${n1(top + 12)}L${n1(x1 + 12)} ${n1(top + 3)}Z" fill="#2f766f"/>${box(x0 - 16, top + 1, W + 28, 3, '#245c57')}
      ${box(154, top - 33, 32, 17, '#47706f')}${box(160, top - 30, 20, 11, built >= 4 || end ? '#ffd27a' : DARK, 1, built >= 4 || end ? ' class="warm"' : '')}<path d="M145 ${n1(top - 31)}L170 ${n1(top - 47)}L195 ${n1(top - 31)}Z" fill="#2f766f"/>${box(169.3, top - 55, 1.4, 9, '#5d8c86')}
      ${box(x0 - 14, base, W + D + 24, 9, '#2c4a4b', 2)}`
    const lights = built >= 1 ? [x0 - 9, x1 + D + 5].map((x) => glow(x, base - 17, 18, '#ff9a5c', 0.2) + `<path d="M${n1(x - 6)} ${base - 25}h12q3 8 -2 16h-8q-5 -8 -2 -16Z" fill="#ff9a5c"/>` + box(x - 0.6, base - 30, 1.2, 5, '#5d8c86')).join('') : ''
    const sign = built >= 2 ? box(x1 - 3, top + 20, 18, 46, '#a63d2b', 2) + box(x1 + 1, top + 26, 10, 13, '#fff3d0', 1) + box(x1 + 1, top + 46, 10, 13, '#fff3d0', 1) : ''
    const strings = built >= 3 ? bulbs(1, x1 + D + 8) + bulbs(-1, x0 - 14) : ''
    const halo = end ? glow(170, top - 24, 74, '#ffd27a', 0.16) + glow(170, top - 24, 36, '#ffd27a', 0.2) : ''
    const shimmer = lit ? Array.from({ length: 7 }, (_, i) => box(170 - W / 2 + 12 + ((i * 29) % 26), 312 + i * 11, Math.max(10, W - 40 - i * 7), 1.8, '#ffc061', 1, ` opacity="${n1(0.5 - i * 0.06)}"`)).join('') : ''
    if (o.bare) return halo + body + lights + sign + strings
    return scene(halo + body + lights + sign + strings + shimmer, body, `${lit} of ${o.of ? days(o.of) : 'the days'} lit`, o.off ? ' sc-off' : '')
  }
  /** Lanterns for clean days: three cords of ten, the newest thirty. cells as for the tower. */
  function cords(cells, o = {}) {
    const N = Math.max(o.of || 0, cells.length, 1), per = N <= 10 ? 5 : 10, from = N > 30 ? Math.max(0, Math.min(N - 30, cells.length - 20)) : 0, n = Math.min(30, N - from), rows = Math.ceil(n / per), lit = cells.filter((c) => c[0] === 'l').length
    const one = (x, y, i, v, part, pop) => { const on = v === 'l', s = per === 5 ? 1.6 : rows === 1 ? 1.5 : 1.15, f = on ? LAMP[i % 3] : v === 't' ? '#8d8468' : '#22363a', shape = `M${n1(x - 8 * s)} ${n1(y)}h${n1(16 * s)}q${n1(4 * s)} ${n1(11 * s)} ${n1(-3 * s)} ${n1(22 * s)}h${n1(-10 * s)}q${n1(-7 * s)} ${n1(-11 * s)} ${n1(-3 * s)} ${n1(-22 * s)}Z`
      return (on ? glow(x, y + 12 * s, 19 * s, '#ff9f4a', 0.2) : '') + `<path d="${shape}" fill="${f}"${on ? ` class="warm${pop ? ' pop' : ''}"` : ' stroke="#8fa8a8" stroke-width="1"'}/>` + (on ? `<ellipse cx="${n1(x)}" cy="${n1(y + 15 * s)}" rx="${n1(3.5 * s)}" ry="${n1(5 * s)}" fill="#fff0c4" opacity=".85"/>` : '') + box(x - 5 * s, y - 2 * s, 10 * s, 2.4 * s, '#5d6f6c') + box(x - 4 * s, y + 22 * s, 8 * s, 2 * s, '#5d6f6c') }
    let out = '', low = ''
    for (let q = 0; q < rows; q++) {
      const m = Math.min(per, n - q * per), y0 = (rows === 1 ? 160 : rows === 2 ? 118 : 92) + q * (per === 5 ? 82 : 66), span = Math.min(320, m * (per === 5 ? 62 : rows === 1 ? 40 : 32)), x0 = 180 - span / 2, sag = (u) => y0 + Math.sin(u * Math.PI) * 14
      out += `<path d="M${n1(x0 - 26)} ${y0 - 4}Q180 ${y0 + 30} ${n1(x0 + span + 26)} ${y0 - 4}" stroke="#4a6266" fill="none" stroke-width="1.2"/>`
      for (let i = 0; i < m; i++) { const u = (i + 0.5) / m, k = from + q * per + i, [v, part] = cells[k] || [''], x = x0 + u * span, y = sag(u) + 2; const g = one(x, y, k, v, part, o.pop && k === cells.length - 1); out += g; if (q === rows - 1 && v === 'l') low += glow(x, 300 - (y - 250), 5, '#ff9f4a', 0.9) }
    }
    if (o.bare) return out
    return scene(out + (lit ? Array.from({ length: 6 }, (_, i) => box(110 + ((i * 47) % 60), 314 + i * 12, 130 - i * 14, 1.8, '#ff9f4a', 1, ` opacity="${n1(0.45 - i * 0.06)}"`)).join('') : ''), low, `${lit} clean ${lit === 1 ? 'day' : 'days'} lit`, o.off ? ' sc-off' : '')
  }
  /** How many of the house's parts he has earned: the marks in the order they are reached. */
  const partsFor = (N, kept) => [...new Set([7, 30, Math.ceil(N / 2), 100].filter((t) => t >= 3 && (!N || t < N)))].filter((t) => kept >= t).length
  const growCell = (g, r) => (r === g.now && r.v !== 1 && !g.off ? ['t', g.p.dir > 0 && r.aim > 0 ? Math.min(0.96, r.did / r.aim) : 0] : r.v === 1 ? [g.p.dir > 0 && r.did > r.aim + 1e-9 ? 'x' : 'l'] : [''])
  /** The picture of any challenge, running or finished. */
  function picture(c, s, o = {}) {
    if (c.k === 'grow') { const g = C().grown(c); return tower(g.days.filter((r) => r.v !== 3).map((r) => growCell(g, r)), { of: g.N, off: g.off, built: partsFor(g.N, g.done), ...o }) }
    const cells = (s.days || []).map(([, v]) => [v === 1 ? 'l' : v === 0 ? '' : 't', 0])
    return c.k === 'quit' ? cords(cells, { of: c.n, ...o }) : tower(cells, { of: c.n, built: partsFor(c.n, s.kept), ...o })
  }

  /** What is finished stands side by side in one canal, under one sky: his trophy shelf. Each building and its name are one button. */
  function skyline(over) {
    const town = (seed) => Array.from({ length: 66 }, (_, i) => { const k = i + seed * 7, w = 24 + ((k * 37) % 14), h = 40 + ((k * 53) % 66), x = i * 34 - 1000; return box(x, 300 - h, w, h, '#1d3b42') + ((k * 7) % 5 < 2 ? box(x + 6, 308 - h, 4, 5, '#d9a35c') + box(x + 14, 326 - h, 4, 5, '#d9a35c') : '') }).join('')
    const item = ([c, st], i) => {
      const house = `<g transform="translate(6 90) scale(.7)">${picture(c, st, { won: st.state === 'won', open: st.state !== 'won', bare: true })}</g>`
      return `<button class="ch-fin press" data-act="x_hab_menu" data-v="c|${esc(c.id)}" aria-haspopup="menu"><svg class="ch-sky" viewBox="0 0 250 360" preserveAspectRatio="xMidYMax meet" aria-hidden="true">${town(i)}${box(-1000, 300, 2250, 60, '#12333a')}<g opacity=".25" transform="translate(0 600) scale(1 -1)">${house}</g>${house}</svg><span><b>${esc(c.t)}</b><small>${st.state === 'won' ? `Won ${fmtD(st.on)}` : `${days(st.kept)} lit, ${st.state === 'out' ? 'ended' : 'stopped'} ${fmtD(st.on)}`}</small></span></button>`
    }
    return `<div class="ch-shelf g"><div class="ch-row">${over.map(item).join('')}</div></div>`
  }

  /* ================= one card: the picture is the page, one number, one line, two buttons. The rest is behind a tap. ================= */
  const popped = (id) => S().ch_pop === id
  function pop(id) { S().ch_pop = id; setTimeout(() => { if (S().ch_pop === id) S().ch_pop = null }, 1400) }
  function card(c, i, { art, n, unit, line, btns = '', facts = [], take = '', ok = false }) {
    const open = S().ch_open === c.id, size = String(n).length > 5 ? ' sm' : ''
    return `<section class="ch-sc g${open ? ' open' : ''}" data-k="ch-${esc(c.id)}" style="--i:${i}">${art}
   <button class="ch-tap" data-act="x_hab_gmore" data-v="${esc(c.id)}" aria-expanded="${open}" aria-label="${open ? 'Hide' : 'Show'} the numbers of ${esc(c.t)}"></button>
   <header><h3 title="${esc(c.t)}">${esc(c.t)}</h3>${take}<button class="ch-disc press" data-act="x_hab_menu" data-v="c|${esc(c.id)}" aria-label="Options for ${esc(c.t)}" aria-haspopup="menu">${I('dots', 18)}</button></header>
   ${open ? `<div class="ch-facts">${facts.filter(Boolean).map(([k, v]) => `<div><span>${k}</span><b class="num">${v}</b></div>`).join('')}</div>` : ''}
   <footer><div class="ch-num${size}">${ok ? `<i class="ch-ok" aria-label="Done today">${I('chk', 22)}</i>` : ''}<b class="cond num">${n}</b><span>${unit}</span></div><p>${line}</p><div class="ch-btns">${btns}</div></footer></section>`
  }
  const main = (a, v, label) => `<button class="ch-main press" data-act="${a}" data-v="${esc(v)}">${label}</button>`
  const second = (a, v, label) => `<button class="ch-second press" data-act="${a}" data-v="${esc(v)}">${label}</button>`

  /* ================= a challenge that grows: one more each day ================= */
  const R = () => C().RAMP
  const grewUnits = [['reps', 'Reps'], ['min', 'Minutes'], ['km', 'Kilometres'], ['pages', 'Pages'], ['count', 'Times']]
  const amt = (c, n) => R().rpAmt(c.p, n)
  const markName = (x) => (x.k === 'half' ? 'Half way' : x.k === 'end' ? 'The end' : `Day ${x.t}`)
  const wd = (k) => new Date(k + 'T12:00:00Z').toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric', month: 'short', timeZone: 'UTC' }).replace(',', '')
  /** Between midnight and seven it is not obvious which day a set belongs to (the day here turns at 3:00), so the date is written beside it. */
  const early = () => Number(new Date().toLocaleString('en-GB', { hour: '2-digit', hourCycle: 'h23', timeZone: 'Europe/Prague' })) < 7
  const forDay = () => (early() ? ` for ${wd(C().rampDay())}` : '')
  function growCard(m, c, i) {
    const day = C().rampDay(), g = C().grown(c, day), t = g.now, down = c.p.dir < 0, due9 = !!t && t.v !== 3, target = due9 ? t.aim : 0, did = (t && t.did) || 0, soon = c.from > day
    const marks = R().rpMarks(c, g), mine = (k) => (k === 'end' ? c.r : (c.rw || {})[k])
    const next = marks.find((x) => !x.on), auto = !!c.p.src
    const hand = Object.entries(c.log || {}).some(([id, r]) => !r.x && r.d === day && !/^(hv:|st:|up:)/.test(id))
    const prev = g.days[g.days.length - (t ? 2 : 1)], dark = !soon && !g.off && prev && prev.v === 0 && !did
    const mins = !down && g.left > 0 ? Math.max(1, Math.ceil(R().rpPlanSec(g.p, g.left) / 60)) : 0
    const word = (v) => { const a = amt(c, v), x = R().rpThing(c.p, v); return x.startsWith(a) ? [a.replace(/ (min|km|pages?)$/, ''), (/ (min|km|pages?)$/.exec(a) ? a.split(' ').pop() + ' ' : '') + x.slice(a.length).trim()] : [a, c.p.w] }
    const [n, w] = word(soon ? c.p.a : g.off ? g.total : !due9 ? 0 : down ? target : g.left > 0 ? g.left : did)
    const limit = down && due9 && !soon && !g.off && c.p.u !== 'clock', [nl, wl] = limit ? word(Math.abs(target - did)) : [n, w]
    const unit = limit ? `${wl} ${did > target ? 'over' : 'left'} today` : soon ? `${w}, from ${gap(day, c.from) === 1 ? 'tomorrow' : fmtD(c.from)}` : g.off ? `${w} so far` : down ? `${w} at most today` : g.left > 0 || !due9 ? `${w} left today` : `${w} today`
    const goal = next ? `${mine(next.k) ? esc(mine(next.k)) : next.k === 'end' ? 'The whole house' : next.k === 'half' ? 'Half way' : 'A new mark'} at ${next.t} lit ${next.t === 1 ? 'day' : 'days'}, ${Math.max(0, next.t - g.done)} to go.` : 'Every window to the last one is yours to light.'
    const line = g.off ? 'Paused. Nothing is lost.' : down && due9 ? (did > target ? 'Tomorrow is a new day.' : `${amt(c, did)} of ${amt(c, target)} so far.`) : dark ? `Yesterday stayed dark. ${days(g.done)} still lit.` : due9 && g.left <= 0 && !down ? 'Done. The window is lit.' : goal
    const btns = soon ? '' : g.off ? main('x_hab_gmove', `${c.id}|go`, 'Continue') : auto ? '<span class="ch-auto">Counted by itself</span>'
      : down ? second('x_hab_glog', `${c.id}|1`, `I had one${forDay()}`) + second('x_hab_gsome', c.id, 'Another amount')
      : `${due9 && g.left > 0 ? main('x_hab_glog', `${c.id}|${g.left}`, `I did ${word(g.left)[0]}${forDay()}`) : ''}${second('x_hab_gsome', c.id, 'Another amount')}`
    return card(c, i, {
      art: picture(c, null, { pop: popped(c.id) }), n: nl, unit, line, btns, ok: due9 && !soon && !g.off && !down && g.left <= 0,
      take: hand && !soon ? `<button class="ch-disc press" data-act="x_hab_gtake" data-v="${esc(c.id)}" aria-label="Take back the last amount" title="Take back">${I('hb_undo', 16)}</button>` : '',
      facts: [['Day', g.N ? `${g.k} of ${g.N}` : g.k], due9 && ['Today', down ? `${amt(c, did)} of at most ${amt(c, target)}` : `${amt(c, did)} of ${amt(c, target)}`], mins && ['Takes about', `${mins} min`], ['Lit windows', g.done], g.missed && ['Dark windows', g.missed], ['In all', R().rpThing(c.p, g.total)], c.r && ['At the end', esc(c.r)]],
    })
  }
  /** One change to a growing challenge, made on the newest copy, with the connector's own rules. */
  async function grow(id, make) {
    let said = '', no = ''
    const ok = await moneyStore.changeRow('challenges', id, (c) => { try { const r = make(c); said = r.text.replace(/ on \d{4}-\d\d-\d\d(?=[:.]| in )/, early() ? ` for ${wd(C().rampDay())}` : '').replace(/:? ?(in )?"[^"]*"\.?/, '.').trim(); no = ''; return { ...c, ...r.row, at: Date.now() } } catch (e) { no = e.message; return c } })
    if (no) ctx().toast(no)
    return ok && !no ? said : ''
  }

  function runCard(m, c, s, i) {
    if (c.k === 'grow') return growCard(m, c, i)
    const h = habitOf(m, c), soon = c.from > m.t, done = c.k === 'hand' ? (c.d || []).includes(m.t) : h && m.kept(h.id, m.t), tick = c.k === 'keep' && h && K.canTick(m, h)
    const fell = c.k === 'quit' && h && m.slips.some((x) => x.habitId === h.id && x.day === m.t), left = Math.max(0, c.n - s.kept)
    const btns = soon ? '' : fell ? second('x_hab_unslip', h.id, 'Take back today’s slip') : c.k === 'quit' ? main('jar_giveup', '', 'I’m tempted') + (h ? second('x_hab_slip', h.id, 'It happened') : '')
      : c.k === 'hand' ? (done ? second : main)('x_hab_cday', c.id, done ? 'Take today back' : 'I did it')
      : tick ? (done ? second : main)('x_hab_day', `${h.id}|${m.t}|${done ? 0 : 1}`, done ? 'Take today back' : 'I did it') : second('hf', 'habits', 'Open Habits')
    const line = soon ? `Starts ${gap(m.t, c.from) === 1 ? 'tomorrow' : fmtD(c.from)}.` : fell ? 'It happened today. The lit ones stay lit.' : c.r ? `${esc(c.r)} at the end, ${days(left)} to go.` : `${days(left)} to go.`
    return card(c, i, { art: picture(c, s, { pop: done && popped(c.id) }), n: s.kept, ok: done && c.k !== 'quit', unit: c.k === 'quit' ? (s.kept === 1 ? 'clean day' : 'clean days') : s.kept === 1 ? 'day kept' : 'days kept', line, btns,
      facts: [['Kept', `${s.kept} of ${c.n}`], s.missed && ['Missed', s.missed], ['May still miss', Math.max(0, c.j - s.missed)], ['Started', fmtD(c.from)], c.r && ['At the end', esc(c.r)]] })
  }

  /* ================= what would be worth trying, from his own days ================= */
  function ideas(m, run) {
    const busy = (k, id) => run.some((c) => c.k === k && c.h === id), quit = [], keep = []
    for (const h of m.habits.filter((h) => h.kind === 'break' && !h.paused && !busy('quit', h.id))) {
      const x = stats(m, h); if (!h.quitSince || (x.clean > 30 && x.kept === x.span)) continue
      const on = x.clean >= 3 && x.clean >= x.usual, n = on ? (x.clean < 14 ? 7 : 14) : x.usual ? C().LENGTHS.find((l) => l > x.usual) || 30 : 7
      quit.push({ k: 'quit', h, n, j: n >= 7 ? 1 : 0, w: x.span - x.kept, t: C().nameFor('quit', h.name, n), s: on ? `You are ${days(x.clean)} clean now. Keep it going.` : x.usual ? `Your usual run is ${days(x.usual)}. This is one step more.` : 'A first short run.' })
    }
    const idx = core.M.weekdayIndex
    for (const h of m.habits.filter((h) => h.kind !== 'break' && !h.paused && K.canTick(m, h) && ['daily', 'weekdays', undefined].includes(h.frequency) && !busy('keep', h.id))) {
      const L = Array.from({ length: 14 }, (_, i) => m.g.addDays(m.t, -i - 1)).filter((d) => !(h.startedOn && d < h.startedOn) && !(h.frequency === 'weekdays' && idx(d) >= 5)), n = L.filter((d) => m.kept(h.id, d)).length
      if (L.length < 7 || !n || n / L.length >= .7) continue
      const d = n / L.length < .3 ? 3 : 5; keep.push({ k: 'keep', h, n: d, j: 2, w: n / L.length, t: C().nameFor('keep', h.name, d, 2), s: `Kept on ${n} of the last ${L.length} days.` })
    }
    quit.sort((a, b) => b.w - a.w); keep.sort((a, b) => b.w - a.w)
    return [quit[0], keep[0], quit[1], keep[1], quit[2], keep[2]].filter(Boolean).slice(0, 4)
  }

  function challengeTab() {
    if (!core.ready) return loading
    const map = rows(); if (!map) return wait()
    const m = model(), all = C().listOf(map).map((c) => [c, C().standing(c, m.b, m.t)]), on = all.filter(([, s]) => s.state === 'run'), gifts = all.filter(([c, s]) => s.state === 'won' && c.r && !c.got)
    const over = all.filter(([, s]) => s.state !== 'run').sort((a, b) => (a[1].on < b[1].on ? 1 : -1)), won = over.filter(([, s]) => s.state === 'won').length, full = on.length >= C().MAX, tips = full ? [] : ideas(m, on.map(([c]) => c))
    let i = 1
    const head = (t, r = '') => `<div class="hsec-h"><h2>${t}</h2>${r ? `<span class="r"><span class="cnt num">${r}</span></span>` : ''}</div>`
    const claim = gifts.map(([c]) => `<div class="ch-claim g" data-k="cg-${esc(c.id)}">${I('gift', 24)}<span><b>${esc(c.r)}</b> is yours</span><button class="ch-main press" data-act="x_hab_cgot" data-v="${esc(c.id)}">I had it</button></div>`).join('') + on.filter(([c]) => c.k === 'grow').flatMap(([c]) => R().rpMarks(c, C().grown(c, C().rampDay())).filter((x) => x.on && x.k !== 'end' && (c.rw || {})[x.k] && !(c.rg || {})[x.k]).map((x) => `<div class="ch-claim g" data-k="cg-${esc(c.id)}-${x.k}">${I('gift', 24)}<span><b>${esc(c.rw[x.k])}</b> is yours</span><button class="ch-main press" data-act="x_hab_gmark" data-v="${esc(c.id)}|${x.k}">I had it</button></div>`)).join('')
    const shelf = skyline(over.slice(0, 16))
    return `<div class="in hb-page hb-two hb-chal">
 ${claim ? `<div class="ch-claims">${claim}</div>` : ''}
 ${on.length ? `<div class="ch-grid">${on.map(([c, s]) => runCard(m, c, s, i++)).join('')}</div>`
      : `<div class="ch-grid"><section class="ch-sc g" style="--i:${i++}">${tower([], { of: 30 })}<footer><div class="ch-num sm"><b class="cond">A dark house</b></div><p>Every day you keep something small lights one window.</p><div class="ch-btns">${main('x_hab_cnew', '|', 'Start one')}</div></footer></section></div>`}
 ${over.length ? `<section class="hsec ch-done${over.length > 1 ? ' more' : ''}">${head('Finished')}${shelf}</section>` : ''}
 ${tips.length ? `<section class="hsec">${head('Worth trying')}<div class="hcards hb-qs">${tips.map((x) => `<section class="qt g ch-i" data-k="ci-${esc(x.h.id)}" style="--i:${i++};--h:${colOf(x.h)}"><div class="ch hb-qh">${icHtml(icOf(x.h), 24)}<h3 title="${esc(x.t)}">${esc(x.t)}</h3></div><p class="sub">${esc(x.s)}</p><div class="hb-qa"><button class="pill m press" data-act="x_hab_cnew" data-v="${x.k}|${esc(x.h.id)}|${x.n}~${x.j}">Try it</button></div></section>`).join('')}</div></section>` : ''}</div>`
  }

  /* ================= Quitting ================= */
  const SPAN = 84
  function lanes(m, L) {
    const from = m.g.addDays(m.t, 1 - SPAN), x = (d) => Math.max(0, gap(from, d)) / SPAN * 100, marks = []
    for (let i = 0; i < SPAN; i++) { const d = m.g.addDays(from, i); if (d.endsWith('-01') && i < SPAN - 6 && i > 3) marks.push(`<span style="left:${x(d)}%">${new Date(d + 'T12:00:00Z').toLocaleDateString('en-GB', { month: 'short', timeZone: 'UTC' })}</span>`) }
    return `<section class="card g q-l" style="--i:1"><div class="q-lh"><span></span><div class="q-ax sub"><span style="left:0">${fmtD(from)}</span>${marks.join('')}</div><span></span></div>
  ${L.map((s) => `<button class="q-row press${s.h.paused ? ' hb-paused' : ''}" data-act="x_hab_qto" data-v="${esc(s.h.id)}" style="--h:${colOf(s.h)}"><span class="q-nm">${icHtml(icOf(s.h), 20)}<span>${esc(s.h.name)}</span></span><span class="q-tr">${s.R.filter((r) => r.to >= from && (r.n > 0 || r.now)).map((r) => { const a = x(r.from), z = Math.min(100, a < 0 ? 0 : x(m.g.addDays(r.to, 1))), w = Math.max(.9, z - a); return `<i class="${r.now ? 'q-now' : ''}" style="left:${Math.min(a, 99)}%;width:${w}%" title="${fmtD(r.from)} to ${r.now ? 'today' : fmtD(r.to)}, ${days(r.n)} clean">${w > 7 && !r.now ? `<u class="num">${r.n}</u>` : ''}</i>` }).join('')}</span><span class="q-v"><b class="num">${s.clean}</b><small class="sub">${s.clean === 1 ? 'day' : 'days'}</small></span></button>`).join('')}</section>`
  }
  function quitCard(m, x, i, run) {
    const h = x.h, nx = nextOf(x), pct = Math.min(100, Math.round(x.clean / nx.to * 100)), top = Math.max(...x.week), c = run && run.find(([r]) => r.k === 'quit' && r.h === h.id), total = x.week.reduce((a, b) => a + b, 0)
    const many = total >= 4 && top / total >= .3 ? WDL.filter((_, d) => x.week[d] === top) : [], saved = h.dailyCost && h.quitSince ? Math.max(0, gap(h.quitSince, m.t) - m.g.slipCount(h, m.slips)) * h.dailyCost : 0
    return `<section class="qt g hb-q q-c${h.paused ? ' hb-paused' : ''}" id="q-${esc(h.id)}" data-k="q-${esc(h.id)}" style="--i:${i};--h:${colOf(h)}">
   <div class="ch hb-qh">${icHtml(icOf(h), 26)}<h3 title="${esc(h.name)}">${esc(h.name)}</h3><button class="ibs press" data-act="x_hab_menu" data-v="q|${esc(h.id)}" aria-label="Options for ${esc(h.name)}" aria-haspopup="menu">${I('dots', 18)}</button></div>
   <div class="ch-n q-n"><b class="cond num">${x.clean}</b><span class="sub">${x.clean === 1 ? 'clean day' : 'clean days'}</span>${x.best > x.clean ? `<span class="sub ch-r">Longest ${x.best}</span>` : x.clean > 1 ? '<span class="sub ch-r">Your longest run</span>' : ''}</div>
   <div class="hb-mile"><i class="hb-bar"><u style="width:${pct}%"></u></i><span class="sub">${nx.t}</span></div>
   ${x.span ? `<div class="q-k"><b class="num">${x.kept}</b><span class="sub">of the last ${days(x.span)} were clean</span></div>` : h.quitSince ? '' : '<p class="sub">No start date. Edit it to begin counting.</p>'}
   ${total ? `<div class="q-w"><div class="q-wb" role="img" aria-label="Slips by weekday: ${WDL.map((w, d) => `${w} ${x.week[d]}`).join(', ')}">${x.week.map((n, d) => `<span><i style="--p:${top ? Math.round(n / top * 100) : 0}%"${n === top && many.length ? ' class="hi"' : ''}></i><small class="sub">${WDL[d][0]}</small></span>`).join('')}</div><span class="sub">${many.length === 1 ? `Mostly on a ${many[0]}` : many.length === 2 ? `Mostly on ${many[0]} and ${many[1]}` : 'Slips by weekday'}</span></div>` : ''}
   ${saved ? `<p class="sub q-s">${saved.toLocaleString('cs-CZ')} Kč saved since ${fmtD(h.quitSince)}</p>` : ''}
   ${c ? `<button class="q-ch press" data-act="hf" data-v="chal">${lights(c[0], c[1], 1)}<span class="sub">Challenge, ${c[1].kept} of ${days(c[0].n)}</span></button>` : ''}
   <div class="hb-qa">${x.today ? `<button class="pill m press" data-act="x_hab_unslip" data-v="${esc(h.id)}">${I('hb_undo', 14)}Take back today’s slip</button>` : `<button class="pill m press" data-act="x_hab_slip" data-v="${esc(h.id)}">Log a slip</button>`}
   ${h.paused ? `<button class="pill m press" data-act="x_hab_pause" data-v="${esc(h.id)}">Resume</button>` : '<button class="pill m press" data-act="jar_giveup">I’m tempted</button>'}</div></section>`
  }
  function quitTab() {
    if (!core.ready) return loading
    const m = model(), L = m.habits.filter((h) => h.kind === 'break').map((h) => stats(m, h)).sort((a, b) => Number(!!a.h.paused) - Number(!!b.h.paused) || a.clean - b.clean)
    if (!L.length) return '<div class="in"><section class="card g hb-empty" style="--i:1"><p class="sub">Nothing you are quitting yet. Add one with New.</p></section></div>'
    const map = rows(), run = map ? C().listOf(map).map((c) => [c, C().standing(c, m.b, m.t)]).filter(([, s]) => s.state === 'run') : []
    return `<div class="in hb-page hb-two"><section class="hsec"><div class="hsec-h"><h2>Clean runs</h2></div>${lanes(m, L)}</section>
 <section class="hsec"><div class="hsec-h"><h2>One by one</h2></div><div class="hcards hb-qs">${L.map((x, i) => quitCard(m, x, i + 2, run)).join('')}</div></section></div>`
  }

  /* ================= sheets ================= */
  const quits = (m) => m.habits.filter((h) => h.kind === 'break' && !h.paused), keeps = (m) => m.habits.filter((h) => h.kind !== 'break' && !h.paused && K.canTick(m, h))
  const chips = (f, L, v) => `<div class="chips hb-kind">${L.map(([k, l]) => `<button class="press" data-act="x_hab_set" data-v="${f}|${esc(k)}" aria-pressed="${String(v) === String(k)}">${esc(l)}</button>`).join('')}</div>`
  function openChallenge(k, h, nj) {
    const m = model(), [n, j] = String(nj || '7~1').split('~'), st = S(), map = rows(); if (!map) return ctx().toast('Still loading, one moment')
    if (C().running(map, m.b, m.t).length >= C().MAX) return ctx().toast(`${C().MAX} are running. Finish or stop one first.`)
    st.hb_sheet = { type: 'chal', id: null, d: { k: k || (quits(m).length ? 'quit' : 'hand'), qh: k === 'quit' ? h : (quits(m)[0] || {}).id || '', kh: k === 'keep' ? h : (keeps(m)[0] || {}).id || '', name: '', n, j, r: REWARDS[0], rt: '', u: 'reps', a: '1', b: '1', len: 365, miss: 'on', dir: 1, e: 1 } }
    st.hb_menu = st.hb_lb = st.hb_dp = null; draw(true)
  }
  const num9 = (v) => Number(String(v).replace(',', '.'))
  function sheet(sh) {
    const d = sh.d, m = model(), p = []
    if (sh.type === 'amt') {
      const c = (rows() || {})[sh.id]
      const step = (v, l) => `<button class="ch-disc press" data-act="x_hab_gstep" data-v="${v}" aria-label="${v > 0 ? 'More' : 'Less'}">${l}</button>`
      p.push(fdiv(`How many ${esc(R().rpThing(c.p, 2).replace(/^[\d.,]+\s*/, ''))} did you do?`, `<div class="ch-step">${step(-d.step, '−')}<input class="hb-in cond num" data-hbf="n" type="text" inputmode="decimal" value="${esc(d.n)}" maxlength="7" aria-label="Amount">${step(d.step, '+')}</div>`, ' wide'))
      return { title: c ? `${c.t}${forDay()}` : 'Log it', body: p.join(''), ok: 'Log it', can: num9(d.n) > 0 }
    }
    if (sh.type === 'slip') {
      const h = m.habits.find((x) => x.id === sh.id), y = m.g.addDays(m.t, -1), L = [...new Set(m.slips.filter((s) => s.habitId === sh.id).map((s) => s.day))].sort().reverse().slice(0, 6)
      p.push(fdiv('When did it happen?', `<div class="chips hb-kind">${[[m.t, 'Today'], [y, 'Yesterday']].map(([k, l]) => `<button class="press" data-act="x_hab_set" data-v="day|${k}" aria-pressed="${d.day === k}">${l}</button>`).join('')}</div>`, ' wide'), fdiv('Another day', dateField('day', d.day), ' wide'))
      if (L.length) p.push(fdiv('Logged before', `<div class="hb-steps">${L.map((k) => `<div class="hb-step"><span class="t">${fmtDY(k)}</span><button class="pill m press hb-sm" data-act="x_hab_unslip" data-v="${esc(sh.id)}|${k}">Take back</button></div>`).join('')}</div>`, ' wide'))
      return { title: h ? h.name : 'Log a slip', body: p.join(''), ok: 'Log it', can: !!h && !L.includes(d.day) }
    }
    p.push(fdiv('What kind?', chips('k', [['quit', 'Leave something out'], ['keep', 'Keep a habit'], ['grow', 'Grow it day by day'], ['hand', 'Something else']], d.k), ' wide'))
    if (d.k === 'grow') {
      const num = (f, label, v) => fld(label, `<input class="hb-in" data-hbf="${f}" type="text" inputmode="decimal" value="${esc(v)}" maxlength="6">`)
      p.push(fld('What will you do?', `<input class="hb-in" data-hbf="name" value="${esc(d.name)}" placeholder="push-ups" maxlength="40">`, ' wide'), fdiv('Counted in', chips('u', grewUnits, d.u), ' wide'),
        fdiv('Which way?', chips('dir', [[1, 'More'], [-1, 'Less']], d.dir), ' wide'), num('a', d.dir < 0 ? 'Today it is' : 'First day', d.a), num('b', d.dir < 0 ? 'Less by' : 'More by', d.b), fdiv('Every', chips('e', [[1, 'Day'], [7, 'Week']], d.e), ' wide'), fdiv('For how many days?', chips('len', [30, 60, 90, 180, 365].map((n) => [n, n]), d.len), ' wide'),
        fdiv('After a missed day', chips('miss', [['on', 'Go on'], ['repeat', 'Same target again'], ['catch', 'Catch up a bit']], d.miss), ' wide'),
        fdiv('What do you get at the end?', chips('r', [...REWARDS.map((r) => [r, r]), ['own', 'Something else'], ['none', 'Nothing']], d.r), ' wide'))
      if (d.r === 'own') p.push(fld('Your reward', `<input class="hb-in" data-hbf="rt" value="${esc(d.rt)}" maxlength="60">`, ' wide'))
      return { title: 'New challenge', body: p.join(''), ok: 'Start it', can: !!d.name.trim() && num9(d.a) > 0 && num9(d.b) >= 0 }
    }
    const own = d.k === 'quit' ? quits(m) : keeps(m), f = d.k === 'quit' ? 'qh' : 'kh'
    if (d.k === 'hand') p.push(fld('What will you do each day?', `<input class="hb-in" data-hbf="name" value="${esc(d.name)}" placeholder="Walk outside for 20 minutes" maxlength="80">`, ' wide'))
    else p.push(own.length ? fdiv(d.k === 'quit' ? 'What do you leave out?' : 'Which habit?', lb(f, own.map((h) => [h.id, h.name]), d[f]), ' wide') : `<p class="sub hb-warn">${d.k === 'quit' ? 'Add something to quit first.' : 'There is no habit you tick by hand.'}</p>`)
    p.push(fdiv('How many days do you want to keep?', chips('n', C().LENGTHS.map((n) => [n, n]), d.n), ' wide'), fdiv('How many misses are allowed?', chips('j', [[0, 'None'], [1, '1 day'], [2, '2 days'], [3, '3 days']], d.j), ' wide'),
      fdiv('What do you get at the end?', chips('r', [...REWARDS.map((r) => [r, r]), ['own', 'Something else'], ['none', 'Nothing']], d.r), ' wide'))
    if (d.r === 'own') p.push(fld('Your reward', `<input class="hb-in" data-hbf="rt" value="${esc(d.rt)}" placeholder="A book, a long bath, a morning off" maxlength="60">`, ' wide'))
    return { title: 'New challenge', body: p.join(''), ok: 'Start it', can: d.k === 'hand' ? !!d.name.trim() : own.length > 0 }
  }
  async function save(sh) {
    const d = sh.d, m = model(), st = S()
    if (sh.type === 'slip') {
      const r = await run('log_slip', { id: sh.id, day: d.day }); if (!r.ok) return
      st.hb_sheet = null; draw(); const h = model().habits.find((x) => x.id === sh.id), x = h && stats(model(), h)
      return undo(x && x.kept > 0 ? `Logged. ${x.kept} of the last ${days(x.span)} stay clean.` : 'Logged.', () => run('undo_slip', { id: sh.id, day: d.day }, () => ctx().toast('Slip taken back')))
    }
    if (sh.type === 'amt') {
      st.hb_sheet = null; draw()
      pop(sh.id); await grow(sh.id, (c) => C().growLog(c, num9(d.n)))
      return
    }
    if (d.k === 'grow') {
      if (C().running(rows() || {}, m.b, m.t).length >= C().MAX) return ctx().toast(`${C().MAX} are running. Finish or stop one first.`)
      if (d.r === 'own' && !d.rt.trim()) return ctx().toast('Write your reward, or pick Nothing')
      const down = +d.dir < 0, P = { w: d.name.trim().toLowerCase(), u: d.u, dir: down ? -1 : 1, f: 'add', a: num9(d.a), b: down ? -num9(d.b) : num9(d.b), e: +d.e, cad: 'day', len: +d.len, miss: d.miss, ...(down && { m: 0 }) }
      if (!R().rpOk(P)) return ctx().toast('Check the numbers')
      const id = `c${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`, now = Date.now()
      st.hb_sheet = null; st.hf = 'chal'; draw()
      const ok = await put({ [id]: { t: R().rpName(P).slice(0, 120), k: 'grow', h: '', q: '', n: R().rpTurns(P), j: 0, from: C().rampDay(), r: d.r === 'none' ? '' : d.r === 'own' ? d.rt.trim() : d.r, st: '', on: '', got: 0, c: now, p: P, pat: now, log: {}, adj: {}, rw: {}, rg: {} } })
      if (ok) ctx().toast('Started. Today is day 1.')
      return
    }
    const h = d.k === 'hand' ? null : m.habits.find((x) => x.id === (d.k === 'quit' ? d.qh : d.kh)), n = +d.n, j = +d.j, map = rows() || {}, on = C().running(map, m.b, m.t)
    if (d.k !== 'hand' && !h) return
    if (on.length >= C().MAX) return ctx().toast(`${C().MAX} are running. Finish or stop one first.`)
    if (on.some((c) => (h ? c.h === h.id : c.t === d.name.trim()))) return ctx().toast('This one is running already')
    if (d.r === 'own' && !d.rt.trim()) return ctx().toast('Write your reward, or pick Nothing')
    const from = h && d.k === 'quit' && m.slips.some((s) => s.habitId === h.id && s.day === m.t) ? m.g.addDays(m.t, 1) : m.t, id = `c${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`
    st.hb_sheet = null; st.hf = 'chal'; draw()
    const ok = await put({ [id]: { t: C().nameFor(d.k, h ? h.name : d.name.trim(), n, j).slice(0, 120), k: d.k, h: h ? h.id : '', q: '', n, j, from, r: d.r === 'none' ? '' : d.r === 'own' ? d.rt.trim() : d.r, st: '', on: '', got: 0, d: [], x: [], c: Date.now() } })
    if (ok) ctx().toast(from === m.t ? 'Started. Today is day 1.' : 'It starts tomorrow.')
  }
  function menu(id, it, sep) {
    const c = (rows() || {})[id]; if (!c) return
    const m = model(), s = C().standing(c, m.b, m.t)
    if (s.state === 'run' && c.k === 'grow') {
      const g = C().grown(c)
      if (g.off) it('gmove', `${id}|go`, 'Continue')
      else { it('gmove', `${id}|pause`, 'Pause'); it('gmove', `${id}|hold`, 'Hold this target for a few days'); it('gmove', `${id}|back`, 'One step back'); it('gmove', `${id}|faster`, c.p.dir < 0 ? 'Cut down faster' : 'Grow faster'); if (g.v !== 1) it('gmove', `${id}|normal`, 'Back to the normal pace') }
      sep()
    }
    if (s.state === 'run') it('cstop', id, 'Stop, keep the days')
    else if (c.k === 'hand' || habitOf(m, c)) it('cagain', id, 'Try it again')
    sep(); it('cdel', id, S().hb_arm === 'c:' + id ? 'Tap again to delete' : 'Delete with its days', 'hb-danger')
  }
  async function act(a, v) {
    const [p1, p2, p3] = String(v ?? '').split('|'), st = S(), map = rows() || {}, c = map[p1], shut = () => { st.hb_menu = null; st.hb_arm = null; draw() }
    switch (a) {
      case 'cretry': moneyStore.retry(); return true
      case 'cnew': openChallenge(p1, p2, p3); return true
      case 'slip': st.hb_sheet = { type: 'slip', id: p1, d: { day: core.today() } }; st.hb_menu = null; draw(true); return true
      case 'qto': { const el = document.getElementById('q-' + p1); if (el) el.scrollIntoView({ block: 'center', behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' }); return true }
      case 'glog': { pop(p1); await grow(p1, (x) => C().growLog(x, +p2)); return true }
      case 'gsome': { const c9 = rows()[p1], g = C().grown(c9), t = g.now; st.hb_sheet = { type: 'amt', id: p1, d: { n: String(c9.p.dir > 0 && g.left > 0 ? g.left : 1), step: c9.p.u === 'km' ? 0.5 : c9.p.u === 'min' || ((t && t.aim) || 0) >= 40 ? 5 : 1 } }; st.hb_menu = null; draw(true); return true }
      case 'gstep': { const d9 = st.hb_sheet?.d; if (d9) { d9.n = String(Math.max(0, Math.round(((num9(d9.n) || 0) + +p1) * 10) / 10)); draw() } return true }
      case 'gmore': st.ch_open = st.ch_open === p1 ? null : p1; ctx().render(); return true
      case 'cday': { if (!c) return true; pop(p1); const t = core.today(), has = (c.d || []).includes(t); await edit(p1, (x) => ({ d: [...(x.d || []).filter((y) => y !== t), ...(has ? [] : [t])].sort() })); return true }
      case 'gtake': { await grow(p1, (x) => C().growTake(x)); return true }
      case 'gmove': { shut(); const said = await grow(p1, (x) => C().growAdjust(x, { move: p2 })); if (said) ctx().toast(said); return true }
      case 'gmark': { await edit(p1, (x) => ({ rg: { ...(x.rg || {}), [p2]: 1 } })); undo('Enjoy it.', () => edit(p1, (x) => { const rg = { ...(x.rg || {}) }; delete rg[p2]; return { rg } })); return true }
      case 'cgot': { if (!c) return true; const s = C().standing(c, model().b, core.today()); if (await edit(p1, { st: 'won', on: s.on, got: 1 })) undo('Enjoy it.', () => edit(p1, { st: c.st || '', on: c.on || '', got: 0 })); return true }
      case 'cstop': { shut(); if (c && (await edit(p1, { st: 'stop', on: core.today() }))) undo('Stopped. The days you kept stay.', () => edit(p1, { st: c.st || '', on: c.on || '' })); return true }
      case 'cagain': { shut(); if (!c) return true; if (c.k === 'hand') { openChallenge('hand', '', `${c.n}~${c.j}`); if (st.hb_sheet) { st.hb_sheet.d.name = c.t; draw(true) } } else openChallenge(c.k, c.h, `${c.n}~${c.j}`); return true }
      case 'cdel': { if (st.hb_arm !== 'c:' + p1) { st.hb_arm = 'c:' + p1; draw(); return true } shut(); if (c && (await edit(p1, { gone: 1 }))) undo('Challenge deleted', () => edit(p1, { gone: 0 })); return true }
    }
    return false
  }
  /** Challenges he ticks himself, for the Habits side pane. */
  const byHand = () => { const map = core.ready && rows(); if (!map) return []; const m = model(); return C().running(map, m.b, m.t).filter((c) => c.k === 'hand' && c.from <= m.t).map((c) => ({ id: c.id, t: c.t, on: (c.d || []).includes(m.t) })) }
  /* invented rows, only for a browser that is not signed in */
  function demo() {
    const go = () => {
      if (core.live || core.pending) return
      if (!moneyStore.ready || !core.ready) return setTimeout(go, 100)
      const t = core.today(), at = (n) => core.M.ops_growth.addDays(t, n), R = (id, x) => [id, { q: '', j: 1, r: '', st: '', on: '', got: 0, d: [], x: [], c: id.charCodeAt(1), at: 1, ...x }]
      const P = { w: 'push-ups', u: 'reps', dir: 1, f: 'add', a: 1, b: 1, e: 1, cad: 'day', len: 365, miss: 'on' }, gday = C().rampDay(), back = (n) => at(-n)
      moneyStore.saveMap('challenges', Object.fromEntries([
        ['c0', { t: 'Push-ups, 1 more every day', k: 'grow', h: '', q: '', n: 365, j: 0, from: back(11), r: 'Day trip', st: '', on: '', got: 0, c: 1, at: 1, p: P, pat: 1, rw: { d7: 'Film night', d30: 'Favourite food' }, rg: {},
          log: { ...Object.fromEntries(Array.from({ length: 11 }, (_, i) => ['p' + i, { d: back(11 - i), n: i + 1, at: i }]).filter((_, i) => i !== 8)), p11: { d: gday, n: 5, at: 20 } }, adj: {} }],
        ['c5', { t: '20 min of reading, 1 more every day', k: 'grow', h: '', q: '', n: 30, j: 0, from: back(9), r: 'Free evening', st: '', on: '', got: 0, c: 2, at: 2, p: { w: 'reading', u: 'min', dir: 1, f: 'add', a: 20, b: 1, e: 1, cad: 'day', len: 30, miss: 'on' }, pat: 1, rw: {}, rg: {}, log: Object.fromEntries(Array.from({ length: 6 }, (_, i) => ['q' + i, { d: back(9 - i), n: 20 + i, at: i }])), adj: { z: { d: back(2), t: 'pause', at: 9 } } }],
        ['c6', { t: 'Push-ups, 1 more every day', k: 'grow', h: '', q: '', n: 30, j: 0, from: back(40), r: 'Day trip', st: '', on: '', got: 0, c: 3, at: 3, p: { ...P, len: 30 }, pat: 1, rw: {}, rg: {}, log: Object.fromEntries(Array.from({ length: 30 }, (_, i) => ['w' + i, { d: back(40 - i), n: i + 1, at: i }])), adj: {} }],
        R('c1', { t: '10 days clean: No phone in bed', k: 'quit', h: 'h-dm-q1', n: 10, from: at(-6), r: 'Film night' }), R('c3', { t: '7 days clean: No sugary drinks', k: 'quit', h: 'h-dm-q2', n: 7, from: at(-9), r: 'Favourite food' }), R('c4', { t: 'Cold shower', k: 'hand', h: '', n: 5, j: 0, from: at(-20), d: [at(-20), at(-19), at(-18)], st: 'out', on: at(-17) })]))
    }
    setTimeout(go, 0)
  }
  return { challengeTab, quitTab, sheet, save, menu, act, openChallenge, byHand, demo }
}
