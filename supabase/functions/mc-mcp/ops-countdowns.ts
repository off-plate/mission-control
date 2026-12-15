/* Countdowns on Habits & Goals: things he counts down to ("I'll buy AMG GT", 75 days).
   Pure functions on the state blob: NO Deno, NO network. Ports of src/store/countdowns.ts; the maths
   (percent, days left) is src/countdowns/calc.ts copied here, because an edge function cannot import
   from src/. tools/mcp-countdowns-test.mjs fails if the two drift.

   Deliberate refusals (the app has none of these checks, a server must):
   - a title that is empty or an exact twin of an existing countdown, so a retried call cannot make a duplicate
   - a target that is not after the start, so the bar always has a stretch to fill
   - a colour that is not #RRGGBB */

import { McError, arr, ensure, bury, rowKey, pick, fold, newId, dateKey, type Blob, type Row, type Ref } from './ops.ts'

type Out = { id: string; text: string }

const DAY = 86400000
const at = (k: string): number => Date.parse(`${k}T12:00:00Z`)
/** A real calendar day: round-trips, so 2026-02-30 is refused (ops.ts isDate lets it through). */
const isDay = (s: unknown): s is string => typeof s === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(s) && !Number.isNaN(at(s)) && new Date(at(s)).toISOString().slice(0, 10) === s
export const daysBetween = (a: string, b: string): number => Math.round((at(b) - at(a)) / DAY)
export const daysLeft = (target: string, today: string): number => Math.max(0, daysBetween(today, target))
export function percent(start: string, target: string, today: string): number {
  const total = daysBetween(start, target)
  if (total <= 0) return today >= target ? 100 : 0
  return Math.max(0, Math.min(100, Math.round((daysBetween(start, today) / total) * 100)))
}

const cdOf = (b: Blob, ref: Ref) => pick(arr(b, 'countdowns'), ref, 'countdown', (c) => String(c.title ?? ''))
const checkColor = (c: string): string => { if (!/^#[0-9a-fA-F]{6}$/.test(c)) throw new McError('color must be a hex colour like #5BF26A.'); return c.toUpperCase() }
const checkSpace = (s: string): string => { if (s !== 'personal' && s !== 'work') throw new McError('space must be personal or work.'); return s }
function checkDays(start: string, target: string): void {
  if (!isDay(start)) throw new McError('start must be a real day, YYYY-MM-DD.')
  if (!isDay(target)) throw new McError('target must be a real day, YYYY-MM-DD.')
  if (target <= start) throw new McError(`The target day (${target}) must come after the start day (${start}).`)
}
const view = (c: Row, today: string): Row => ({
  id: c.id, title: c.title, target: c.target, start: c.start,
  days_left: daysLeft(c.target, today), percent: percent(c.start, c.target, today), ...(daysBetween(today, c.target) < 0 ? { passed: true } : {}),
  ...(c.color ? { color: c.color } : {}), ...(c.space ? { space: c.space } : {}),
})

export function addCountdown(b: Blob, i: { title: string; target: string; start?: string; color?: string; space?: string }): Out {
  const title = (i.title ?? '').trim()
  if (!title) throw new McError('A countdown needs a title.')
  if (title.length > 60) throw new McError('The title is at most 60 characters.')
  const start = i.start ?? dateKey()
  checkDays(start, i.target)
  const twin = ensure(b, 'countdowns').find((c) => fold(String(c.title)) === fold(title))
  if (twin) throw new McError(`There is already a countdown "${twin.title}" (id ${twin.id}). Edit it with edit_countdown.`)
  const now = Date.now()
  const row: Row = { id: newId('countdown'), title, target: i.target, start, ...(i.color ? { color: checkColor(i.color) } : {}), ...(i.space ? { space: checkSpace(i.space) } : {}), createdAt: now, updatedAt: now }
  b.countdowns.push(row)
  return { id: row.id, text: `New countdown: ${title}, ${daysLeft(i.target, dateKey())} days to ${i.target}.` }
}

/** store/countdowns.ts updateCountdown: {...row, ...patch, updatedAt}. The result must still be a valid countdown. */
export function editCountdown(b: Blob, ref: Ref, p: { title?: string; target?: string; start?: string; color?: string | null; space?: string | null }): Out {
  const c = cdOf(b, ref)
  if (Object.values(p).every((v) => v === undefined)) throw new McError('Nothing to change: pass at least one field.')
  const next: Row = { ...c }
  if (p.title !== undefined) {
    const t = p.title.trim()
    if (!t) throw new McError('A countdown needs a title.')
    if (t.length > 60) throw new McError('The title is at most 60 characters.')
    const twin = arr(b, 'countdowns').find((x) => x.id !== c.id && fold(String(x.title)) === fold(t))
    if (twin) throw new McError(`There is already a countdown "${twin.title}" (id ${twin.id}).`)
    next.title = t
  }
  if (p.start !== undefined) next.start = p.start
  if (p.target !== undefined) next.target = p.target
  checkDays(next.start, next.target)
  if (p.color !== undefined) { if (p.color === null || p.color === '') delete next.color; else next.color = checkColor(p.color) }
  if (p.space !== undefined) { if (p.space === null || p.space === '') delete next.space; else next.space = checkSpace(p.space) }
  for (const k of Object.keys(c)) delete c[k]
  Object.assign(c, next, { updatedAt: Date.now() })
  return { id: c.id, text: `Updated countdown "${c.title}" (${c.start} to ${c.target}, ${daysLeft(c.target, dateKey())} days left).` }
}

export function deleteCountdown(b: Blob, ref: Ref): Out {
  const c = cdOf(b, ref)
  b.countdowns = arr(b, 'countdowns').filter((x) => x.id !== c.id)
  bury(b, rowKey('countdowns', c))
  return { id: c.id, text: `Deleted countdown "${c.title}".` }
}

export function listCountdowns(b: Blob): Row {
  const today = dateKey()
  const rows = [...arr(b, 'countdowns')].sort((x, y) => String(x.target).localeCompare(String(y.target)))
  return { today, count: rows.length, note: 'percent is the share of the stretch start to target that has gone (the bar on the card). Sorted by target day.', countdowns: rows.map((c) => view(c, today)) }
}

