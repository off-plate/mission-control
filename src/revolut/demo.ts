/* INVENTED rows for building and screenshotting the Revolut page (?noremote&revolutdemo).
   Every name, amount and date here is made up. Nothing is read from his account. */
import { addDays, type Row } from '../revolutinsights'
import type { CompassDebt, CompassTransaction } from '../compassCalc'

let seed = 7
const rnd = () => { seed = (seed * 1664525 + 1013904223) % 4294967296; return seed / 4294967296 }
const pick = <T,>(xs: T[]) => xs[Math.floor(rnd() * xs.length)]

export function demoRows(today: string): Row[] {
  seed = 7
  const rows: Row[] = []
  const add = (day: string, amount: number, category: string, description: string, hour = 12) =>
    rows.push({ day, started: `${day}T${String(hour).padStart(2, '0')}:${String(Math.floor(rnd() * 60)).padStart(2, '0')}:00`, product: 'Current', amount, balance: null, category, internal: false, state: 'COMPLETED', description })
  const start = addDays(today, -430)
  for (let d = start; d <= today; d = addDays(d, 1)) {
    const dom = Number(d.slice(8, 10))
    if (dom === 1) add(d, 52000, 'transfers', 'Demo Payroll Ltd', 9)
    if (dom === 3) add(d, -14500, 'bills', 'Demo Landlord', 8)
    if (dom === 5) add(d, -299, 'subscriptions', 'Streamly', 7)
    if (dom === 9) add(d, -189, 'subscriptions', 'Cloud Notes', 7)
    if (dom === 12) add(d, -599, 'subscriptions', 'Gym Demo', 7)
    if (dom === 15) add(d, -1100, 'bills', 'Demo Energy', 8)
    if (dom === 20) add(d, -4000, 'investing', 'Demo Broker', 10)
    const wd = (new Date(d + 'T12:00:00Z').getUTCDay() + 6) % 7
    if (rnd() < 0.55) add(d, -Math.round(80 + rnd() * 380), 'groceries', pick(['Market One', 'Market One', 'Corner Shop']), 17 + Math.floor(rnd() * 3))
    if (rnd() < 0.34) add(d, -Math.round(120 + rnd() * 700), 'restaurants', pick(['Pasta House', 'Burger Demo', 'Sushi Test', 'Coffee Corner']), 12 + Math.floor(rnd() * 8))
    if (rnd() < 0.3) add(d, -Math.round(30 + rnd() * 90), 'transport', 'City Transit', 8)
    if (rnd() < 0.12) add(d, -Math.round(300 + rnd() * 2400), 'shopping', pick(['Gadget Store', 'Fashion Demo', 'Home Depot Test']), 15)
    if (wd >= 4 && rnd() < 0.18) add(d, -Math.round(200 + rnd() * 900), 'betting', 'Demo Bet', rnd() < 0.5 ? 1 : 22)
    if (rnd() < 0.05) add(d, Math.round(300 + rnd() * 1500), 'transfers', 'Friend Demo', 14)
  }
  return rows
}

export function demoDebts(): { debts: CompassDebt[]; tx: CompassTransaction[] } {
  const mk = (id: string, name: string, principal: number, monthly: number, due: number, order: number): CompassDebt => ({
    id, user_id: 'demo', name, creditor: null, kind: 'structured', original_amount: principal, principal_start: principal, start_on: '2026-01-01', monthly_payment: monthly, interest_rate: 0, status: 'active', due_day: due, sort_order: order })
  const debts = [mk('d1', 'Demo Bank loan', 100000, 5000, 10, 1), mk('d2', 'Demo Insurer plan', 60000, 3000, 15, 2), mk('d3', 'Demo Tax office', 41000, 4100, 28, 3)]
  const tx: CompassTransaction[] = []
  const pay = (debt: string, n: number, amt: number) => { for (let i = 0; i < n; i++) tx.push({ id: `${debt}${i}`, user_id: 'demo', occurred_on: `2026-${String(i + 2).padStart(2, '0')}-10`, amount: amt, kind: 'debt_payment', category_id: null, debt_id: debt, goal_id: null, recurring_id: null, planned_id: null, merchant: null, note: null, created_at: '' }) }
  pay('d1', 8, 5000); pay('d2', 4, 3000); pay('d3', 1, 4100)
  return { debts, tx }
}
