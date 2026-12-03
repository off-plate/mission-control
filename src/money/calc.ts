/* MONEY, the maths (2026-12-03). Pure, no React and no network.

   The split bar answers one question: where did this pay cycle's money go, and what is left at payday.
   It joins the two sources the old pages kept apart:
   - Compass (the Bills data): this cycle's income, what was carried in, and every bill, one-off and
     debt payment with its paid flag. Those are exact.
   - The Revolut statement: what was moved into a savings pocket or invested, and what was spent.

   Spent = statement spending in the cycle minus the bills and debt payments Compass already counts as
   paid, so a bill paid from Revolut is not counted twice. A bill paid from another account makes that
   figure a little low; it never goes below the impulse buys he logged himself. Logged impulse buys
   ("Unreasonable" in Compass) are money already gone, so they sit in Spent, never in Still due. */
import type { CycleItem } from '../compassCalc'
import { czk, isReal, totals, type Insights, type Row } from '../revolutinsights'

export type PartId = 'saved' | 'bills' | 'debt' | 'spent' | 'due' | 'left'
export const PARTS: { id: PartId; name: string }[] = [
  { id: 'saved', name: 'Saved' }, { id: 'bills', name: 'Bills paid' }, { id: 'debt', name: 'Debt paid' },
  { id: 'spent', name: 'Spent' }, { id: 'due', name: 'Still due' }, { id: 'left', name: 'Left at payday' },
]

export interface Split {
  income: number; carry: number; total: number
  saved: number; pocketMoves: number; invested: number; savedItems: number
  bills: number; debt: number; spent: number; statementSpent: number; impulse: number; due: number; left: number
}

export function split(o: { items: CycleItem[]; skips: string[]; income: number; carry: number; rows: Row[] | null; from: string; to: string }): Split {
  const live = o.items.filter((i) => !o.skips.includes(i.id))
  const sum = (f: (i: CycleItem) => boolean) => live.filter(f).reduce((s, i) => s + i.amount, 0)
  const bills = sum((i) => i.paid && i.kind === 'expense' && i.source !== 'unreasonable')
  const debt = sum((i) => i.paid && i.kind === 'debt_payment')
  const savedItems = sum((i) => i.paid && i.kind === 'saving')
  const due = sum((i) => !i.paid && i.source !== 'unreasonable')
  const impulse = sum((i) => i.source === 'unreasonable')
  let pocketMoves = 0, invested = 0, statementSpent = 0
  if (o.rows && o.from <= o.to) {
    for (const r of o.rows) {
      if (r.day < o.from || r.day > o.to || r.state !== 'COMPLETED' || !r.internal || r.product === 'Current') continue
      pocketMoves += r.amount
    }
    const t = totals(o.rows, o.from, o.to)
    invested = t.invested
    statementSpent = t.spending
  }
  const saved = Math.max(0, Math.max(savedItems, pocketMoves + invested))
  const spent = Math.max(impulse, statementSpent - bills - debt)
  const total = o.income + o.carry
  return { income: o.income, carry: o.carry, total, saved, pocketMoves, invested, savedItems, bills, debt, spent, statementSpent, impulse, due, left: total - saved - bills - debt - spent - due }
}

/* ---- spending: what the categories, the places and the clock say ---- */

const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1)
const WEEKDAY_PLURAL = ['Mondays', 'Tuesdays', 'Wednesdays', 'Thursdays', 'Fridays', 'Saturdays', 'Sundays']
export const SMALL = 250

export interface Habit { id: string; text: string; amount: number }

/** Habits worth knowing, each a sentence with his own numbers. Only the ones the data supports appear. */
export function habits(rows: Row[], a: Insights, days: number): Habit[] {
  const out: Habit[] = []
  const spend = a.cur.spending
  if (spend <= 0) return out
  const share = (n: number) => Math.round((n / spend) * 100)

  let smallN = 0, smallSum = 0
  for (const r of rows) {
    if (!isReal(r) || r.day < a.from || r.day > a.to || r.amount >= 0 || r.category === 'investing') continue
    if (-r.amount < SMALL) { smallN++; smallSum += -r.amount }
  }
  if (smallN >= 8) out.push({ id: 'small', amount: smallSum, text: `${smallN} payments under ${czk(SMALL)} added up to ${czk(smallSum)}, ${share(smallSum)}% of all spending.` })

  const top = a.frequent[0]
  if (top && top.n >= 4) out.push({ id: 'often', amount: top.total, text: `${top.name} ${top.n} times, about once every ${Math.max(1, Math.round(days / top.n))} days, ${czk(top.total)} in total.` })

  if (a.pattern.nightDays > 0) out.push({ id: 'night', amount: a.pattern.nightSpending, text: `Spending after midnight on ${a.pattern.nightDays} ${a.pattern.nightDays === 1 ? 'night' : 'nights'}, ${czk(a.pattern.nightSpending)} in total.` })

  /* A weekday pattern only when it is lopsided enough to act on: one day carrying half again its fair share. */
  const wk = a.pattern.weekday
  const heavy = wk.map((w, i) => ({ ...w, i })).sort((x, y) => y.spending - x.spending)[0]
  if (heavy && heavy.spending > (spend / 7) * 1.5 && heavy.n >= 3) out.push({ id: 'day', amount: heavy.spending, text: `${WEEKDAY_PLURAL[heavy.i]} carry ${share(heavy.spending)}% of spending, ${czk(heavy.spending)}, against ${czk(spend / 7)} on an average day of the week.` })

  const rising = a.cats.filter((c) => c.prev >= 500 && c.deltaPct !== null && c.deltaPct >= 0.25 && c.spending - c.prev >= 300)
    .sort((x, y) => (y.spending - y.prev) - (x.spending - x.prev))[0]
  if (rising) out.push({ id: 'up', amount: rising.spending - rising.prev, text: `${cap(rising.category)} is up ${Math.round((rising.deltaPct as number) * 100)}% on the ${days} days before, ${czk(rising.spending)} against ${czk(rising.prev)}.` })

  out.push({ id: 'pace', amount: a.cur.avgDaily, text: `${czk(a.cur.avgDaily)} a day on average, about ${czk(a.cur.avgDaily * 30)} a month at this pace.` })
  return out
}

/** The category paid most often, by count, as one sentence. */
export function frequentCategory(a: Insights, days: number): string | null {
  const c = [...a.cats].sort((x, y) => y.n - x.n)[0]
  if (!c || c.n < 3) return null
  return `${cap(c.category)} is paid most often: ${c.n} times in ${days} days, ${czk(c.spending / c.n)} a time.`
}

export const capFirst = cap
