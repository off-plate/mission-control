/* The Revolut page's data, in one hook. Moved out of revolutpage.tsx so the page file is a shell.

   Revolut rows come from mc_revolut_* (select-only, filled by /revolut-sync). Debts come from the
   Compass tables the Timeline already reads. Nothing here is a real figure: with ?noremote and
   ?revolutdemo the page runs on invented rows (demo.ts) so it can be built and screenshotted
   without touching his data. */
import { useEffect, useMemo, useState } from 'react'
import { dbClient, currentAccount, readRows } from '../supabase'
import { debtFreeView, debtView, type CompassDebt, type CompassTransaction, type DebtView } from '../compassCalc'
import { addDays, type Row } from '../revolutinsights'
import { demoDebts, demoRows } from './demo'

let moneyCache: Row[] | null = null
export interface Sync { synced_at: string; rows_total: number; range_to: string | null; current_displayed: number | null; pockets?: { name: string; balance: number }[] | null }
export interface Pocket { name: string; balance: number }
export interface DebtLine extends DebtView { base: number; name: string; dueDay: number | null; sort: number }
export interface DebtBoard { lines: DebtLine[]; owed: number; baseline: number; paid: number; monthly: number; freeDate: Date | null; freeMonths: number; stalled: string[] }

export const isDemo = () => typeof location !== 'undefined' && /[?&]revolutdemo\b/.test(location.search) && /[?&]noremote\b/.test(location.search)
const POCKET_ORDER = ['Current', 'Savings', 'Deposit']

function board(debts: CompassDebt[], tx: CompassTransaction[]): DebtBoard {
  const active = debts.filter((d) => d.status === 'active')
  /* Progress is measured from what the debt was before anything was paid (original_amount, the "started at"
     figure), not from the balance he last typed in: correcting a balance down must count as paid, not reset to 0%. */
  const lines = active.map((d) => {
    const v = debtView(d, tx)
    const base = Math.max(d.original_amount ?? d.principal_start, d.principal_start)
    const paid = Math.max(0, base - v.remaining)
    return { ...v, paid, progress: base > 0 ? Math.min(1, paid / base) : 0, base, name: d.name, dueDay: d.due_day, sort: d.sort_order }
  }).filter((l) => l.remaining > 0).sort((a, b) => a.sort - b.sort)
  const free = debtFreeView(active, tx)
  return {
    lines,
    owed: lines.reduce((s, l) => s + l.remaining, 0),
    baseline: lines.reduce((s, l) => s + l.base, 0),
    paid: lines.reduce((s, l) => s + l.paid, 0),
    monthly: lines.reduce((s, l) => s + l.debt.monthly_payment, 0),
    freeDate: free.freeDate, freeMonths: free.freeMonths, stalled: free.stalled.map((d) => d.name),
  }
}

export interface RevolutData {
  me: boolean | null
  err: string
  sync: Sync | null
  rows: Row[] | null
  asOf: string
  pockets: Pocket[]
  total: number
  stale: boolean
  debts: DebtBoard | null
}

export function useRevolutData(): RevolutData {
  const demo = isDemo()
  const [me, setMe] = useState<boolean | null>(demo ? true : null)
  const [err, setErr] = useState('')
  const [sync, setSync] = useState<Sync | null>(null)
  const [bal, setBal] = useState<{ product: string; balance: number }[]>([])
  const [rows, setRows] = useState<Row[] | null>(null)
  const [debts, setDebts] = useState<DebtBoard | null>(null)

  const today = useMemo(() => new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Prague' }).format(new Date()), [])
  const asOf = demo ? today : sync?.range_to ?? today

  useEffect(() => {
    if (demo) return
    let live = true
    ;(async () => {
      const c = dbClient()
      const acc = await currentAccount()
      if (!live) return
      setMe(!!c && !!acc)
      if (!c || !acc) return
      const [b, s] = await Promise.all([
        c.rpc('revolut_balances'),
        c.from('mc_revolut_sync').select('synced_at, rows_total, range_to, current_displayed, pockets').maybeSingle(),
      ])
      if (!live) return
      if (b.error) setErr(b.error.message)
      setBal(((b.data ?? []) as { product: string; balance: number }[]).map((x) => ({ ...x, balance: Number(x.balance) })))
      setSync((s.data as Sync | null) ?? null)
    })()
    return () => { live = false }
  }, [demo])

  /* Two years of rows, pages of 1000, oldest first so balances can be carried forward. */
  useEffect(() => {
    if (demo) { setRows(demoRows(today)); return }
    if (!me) return
    let live = true
    ;(async () => {
      const c = dbClient()
      if (!c) return
      const from = addDays(today, -730)
      const toRow = (r: Record<string, unknown>): Row => ({ day: String(r.day), started: String(r.started), product: String(r.product), amount: Number(r.amount), balance: r.balance === null ? null : Number(r.balance),
        category: String(r.category), internal: !!r.internal, state: String(r.state), description: String(r.description) })
      /* Pages ran one after another (up to 20 round trips, 5 to 10 s). Now 5 at a time, and the last
         result is kept so coming back to Money is instant while it refreshes. */
      const page = (i: number) => c.from('mc_revolut_tx')
        .select('day, started, product, amount, balance, category, internal, state, description')
        .gte('day', from).order('started', { ascending: true }).order('seq', { ascending: true }).order('id', { ascending: true }).range(i, i + 999)
      if (moneyCache && live) setRows(moneyCache)
      const out: Row[] = []
      for (let i = 0; i < 20000; i += 5000) {
        const res = await Promise.all([0, 1, 2, 3, 4].map((k) => page(i + k * 1000)))
        let full = true
        for (const { data, error } of res) {
          if (error) { if (live) setErr(error.message); return }
          for (const r of (data ?? []) as Record<string, unknown>[]) out.push(toRow(r))
          if (!data || data.length < 1000) full = false
        }
        if (!full) break
      }
      moneyCache = out
      if (live) setRows(out)
    })()
    return () => { live = false }
  }, [me, demo, today])

  useEffect(() => {
    if (demo) { const d = demoDebts(); setDebts(board(d.debts, d.tx)); return }
    if (!me) return
    let live = true
    ;(async () => {
      try {
        const d = await readRows<CompassDebt>('compass_debts', 'id,name,creditor,kind,original_amount,principal_start,start_on,monthly_payment,interest_rate,status,due_day,sort_order')
        if (!d || !live) return
        const tx = await readRows<CompassTransaction>('compass_transactions', 'id,occurred_on,amount,kind,debt_id')
        if (live) setDebts(board(d, tx ?? []))
      } catch { /* the debt card says it has nothing to show; the rest of the page does not depend on it */ }
    })()
    return () => { live = false }
  }, [me, demo])

  const pockets = useMemo<Pocket[]>(() => {
    if (demo) return [{ name: 'Current', balance: 18400 }, { name: 'Savings', balance: 52000 }, { name: 'Burner', balance: 600 }]
    if (sync?.pockets?.length) return sync.pockets.map((p) => ({ name: p.name, balance: Number(p.balance) }))
    return POCKET_ORDER.map((p) => bal.find((b) => b.product === p)).filter((b): b is { product: string; balance: number } => !!b).map((b) => ({ name: b.product, balance: b.balance }))
  }, [bal, sync, demo])
  const total = useMemo(() => pockets.reduce((s, p) => s + p.balance, 0), [pockets])
  const stale = !demo && !!sync && (Date.now() - Date.parse(sync.synced_at)) / 3_600_000 > 72

  return { me, err, sync, rows, asOf, pockets, total, stale, debts }
}
