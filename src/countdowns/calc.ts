/* The maths of a countdown, with no React in it so a test can run it on its own.
   Days are YYYY-MM-DD strings read at noon UTC, so a daylight-saving change never
   makes a day 23 or 25 hours long. `today` is the caller's day (Prague for him). */
const DAY = 86400000
const at = (k: string): number => Date.parse(`${k}T12:00:00Z`)

export const isDay = (s: unknown): s is string => typeof s === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(s) && !Number.isNaN(at(s)) && new Date(at(s)).toISOString().slice(0, 10) === s

/** Whole days from `a` to `b` (negative when b is earlier). */
export const daysBetween = (a: string, b: string): number => Math.round((at(b) - at(a)) / DAY)

/** Days still to go, never below 0. */
export const daysLeft = (target: string, today: string): number => Math.max(0, daysBetween(today, target))

/** Share of the stretch start..target that has gone, 0 to 100, whole percent. A zero-length stretch is 100 once the day comes. */
export function percent(start: string, target: string, today: string): number {
  const total = daysBetween(start, target)
  if (total <= 0) return today >= target ? 100 : 0
  const gone = daysBetween(start, today)
  return Math.max(0, Math.min(100, Math.round((gone / total) * 100)))
}

/** How many of `n` bar segments are lit for a percentage. */
export const litSegments = (pct: number, n: number): number => Math.round((Math.max(0, Math.min(100, pct)) / 100) * n)

/** "75 DAYS", "1 DAY", "TODAY", "PASSED". */
export function leftWords(target: string, today: string): string {
  const d = daysBetween(today, target)
  if (d > 1) return `${d} DAYS`
  if (d === 1) return '1 DAY'
  return d === 0 ? 'TODAY' : 'PASSED'
}

const pragueFmt = new Intl.DateTimeFormat('sv-SE', { timeZone: 'Europe/Prague', year: 'numeric', month: '2-digit', day: '2-digit' })
/** Today in Prague as YYYY-MM-DD, whatever the device's own zone says. */
export const pragueToday = (d: Date = new Date()): string => pragueFmt.format(d)

/** `k` moved by `n` days. */
export const addDays = (k: string, n: number): string => new Date(at(k) + n * DAY).toISOString().slice(0, 10)

/** Days in a month (month 1 to 12). */
export const monthLength = (y: number, m: number): number => new Date(Date.UTC(y, m, 0)).getUTCDate()

/** Weekday of the 1st, Monday = 0 .. Sunday = 6. */
export const firstWeekday = (y: number, m: number): number => (new Date(Date.UTC(y, m - 1, 1)).getUTCDay() + 6) % 7
