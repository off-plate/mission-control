/* INVENTED Compass data for building and checking the Money page (?noremote&revolutdemo).
   Every name and amount here is made up. Nothing is read from his account, and nothing is written:
   in demo mode the page's actions change this copy in memory only. */
import { cycleForKey, cycleKeyOn, iso, type CompassTransaction } from '../compassCalc'
import { demoDebts } from '../revolut/demo'
import type { BillsData } from '../billspage'

export function demoBills(): BillsData {
  const key = cycleKeyOn(new Date())
  const c = cycleForKey(key)
  const start = iso(c.start)
  const today = iso(new Date())
  const rec = (id: string, name: string, amount: number, day: number) => ({
    id, user_id: 'demo', name, kind: 'expense' as const, priority: 'mandatory' as const, amount, category_id: null, debt_id: null, goal_id: null,
    cadence: 'monthly' as const, day_of_month: day, month_of_year: null, start_on: '2026-01-01', end_on: null, is_active: true, is_subscription: false, sort_order: 0,
  })
  const recurring = [rec('r1', 'Demo Landlord', 14500, 15), rec('r2', 'Demo Energy', 1100, 16), rec('r3', 'Streamly', 299, 20), rec('r4', 'Gym Demo', 599, 1), rec('r5', 'Cloud Notes', 189, 9), rec('r6', 'Phone Demo', 399, 6)]
  const { debts, tx } = demoDebts()
  const transactions: CompassTransaction[] = [...tx]
  const paid = (id: string, amount: number, day: string, link: Partial<CompassTransaction>) =>
    transactions.push({ id, user_id: 'demo', occurred_on: day, amount, kind: 'expense', category_id: null, debt_id: null, goal_id: null, recurring_id: null, planned_id: null, merchant: null, note: null, created_at: '', ...link })
  /* Everything due before today counts as paid, so the bar has every part filled. */
  for (const r of recurring) {
    const d = new Date(c.start); if (r.day_of_month < c.start.getDate()) d.setMonth(d.getMonth() + 1); d.setDate(r.day_of_month)
    if (iso(d) < today) paid('p' + r.id, r.amount, iso(d), { recurring_id: r.id })
  }
  for (const d of debts) {
    const when = new Date(c.start); if ((d.due_day ?? 1) < c.start.getDate()) when.setMonth(when.getMonth() + 1); when.setDate(d.due_day ?? 1)
    if (iso(when) < today) paid('p' + d.id, d.monthly_payment, iso(when), { kind: 'debt_payment', debt_id: d.id })
  }
  const soon = new Date(); soon.setDate(soon.getDate() + 4)
  return {
    profile: { user_id: 'demo', base_currency: 'CZK', monthly_income_target: 0, settings: { carryover: { [key]: 3200 } } },
    debts, recurring, transactions,
    planned: [
      { id: 'o1', user_id: 'demo', name: 'Car service', amount: 2800, category_id: null, kind: 'expense', priority: 'mandatory', due_on: iso(soon), note: null, cycle_start: start, created_at: '' },
      { id: 'u1', user_id: 'demo', name: 'Headphones', amount: 1490, category_id: null, kind: 'expense', priority: 'optional', due_on: null, note: null, cycle_start: start, tag: 'regret', created_at: '' },
    ],
    cycleIncome: [{ id: 'i1', user_id: 'demo', cycle_start: start, expected_income: 52000, label: 'Salary', note: null }],
  }
}
