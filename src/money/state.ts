/* Money's Compass side: the Bills data and every Bills action, in one hook.

   The writes are the old Bills page's, unchanged (they mirror Compass's own Bills.tsx): marking a bill
   paid inserts a compass_transactions row, undo deletes it, skip and end cycle write profile.settings,
   the regret tag updates compass_planned. In demo mode (?noremote&revolutdemo) the same actions change
   an in-memory copy of invented data instead, so the page can be checked without his account. */
import { useCallback, useMemo, useState } from 'react'
import { compassChanged } from '../compass'
import { deleteRow, insertRow, updateRow, upsertCompassProfile } from '../supabase'
import {
  activeCycleKey, addMonthsToKey, cycleChecklist, cycleForKey, iso, resolveCycleIncome, todayISO,
  type CompassPlanned, type CompassTransaction, type CycleItem,
} from '../compassCalc'
import { useBillsData, useCompassAccount, type BillsData } from '../billspage'
import { isDemo } from '../revolut/data'
import { demoBills } from './demo'

type Settings = { skips?: Record<string, string[]>; carryover?: Record<string, number>; active_cycle?: string }

export function useMoneyBills() {
  const demo = isDemo()
  const account = useCompassAccount()
  const signedIn = demo ? true : account
  const live = useBillsData(demo ? false : account)
  const [demoData, setDemoData] = useState<BillsData | null>(() => (demo ? demoBills() : null))
  const data = demo ? demoData : live.data
  const reload = demo ? () => {} : live.reload
  const [offset, setOffset] = useState(0)
  const [busy, setBusy] = useState(false)

  const settings = (data?.profile?.settings ?? {}) as Settings & Record<string, unknown>
  const cycle = useMemo(() => cycleForKey(addMonthsToKey(activeCycleKey(data?.profile ?? null), offset)), [data?.profile, offset])
  const skips = settings.skips?.[cycle.key] ?? []
  const dismissed = useMemo(() => new Set(Object.values(settings.skips ?? {}).flat()), [settings.skips])
  const carry = settings.carryover?.[cycle.key] ?? 0
  const income = data ? resolveCycleIncome(cycle, data.cycleIncome).amount : 0
  const items: CycleItem[] = useMemo(() => (data ? cycleChecklist(data.recurring, data.planned, data.debts, data.transactions, cycle, income, dismissed).items : []), [data, cycle, income, dismissed])

  const patchDemo = (f: (d: BillsData) => BillsData) => setDemoData((d) => (d ? f(d) : d))
  const patchSettings = async (patch: Settings) => {
    if (demo) { patchDemo((d) => ({ ...d, profile: d.profile && { ...d.profile, settings: { ...d.profile.settings, ...patch } } })); return }
    await upsertCompassProfile(settings, { settings: patch })
    reload()
  }
  const run = useCallback(async (f: () => Promise<void>) => { setBusy(true); try { await f() } finally { setBusy(false) } }, [])

  const markPaid = (i: CycleItem) => run(async () => {
    /* A bill ticked in a past cycle is dated that cycle's last day, a future one keeps its due date, today's is today
       (the Bills page's rule of 2026-09-15, so a payment never lands before the debt's tracking start). */
    const occurred_on = offset === 0 ? todayISO()
      : offset < 0 ? iso(new Date(cycle.end.getFullYear(), cycle.end.getMonth(), cycle.end.getDate() - 1))
      : (i.dueOn ?? iso(cycle.start))
    const row = {
      kind: i.kind, amount: i.amount, occurred_on,
      recurring_id: i.link.recurring_id ?? null, planned_id: i.link.planned_id ?? null,
      debt_id: i.debtId, category_id: i.categoryId, goal_id: i.goalId, account_id: null,
    }
    if (demo) {
      const tx: CompassTransaction = { id: 'demo-' + Math.random().toString(36).slice(2), user_id: 'demo', merchant: null, note: null, created_at: '', ...row }
      patchDemo((d) => ({ ...d, transactions: [...d.transactions, tx] }))
      return
    }
    await insertRow('compass_transactions', row)
    reload(); compassChanged()
  })
  const undoPaid = (i: CycleItem) => run(async () => {
    if (!i.paidTxId) return
    if (demo) { patchDemo((d) => ({ ...d, transactions: d.transactions.filter((t) => t.id !== i.paidTxId) })); return }
    await deleteRow('compass_transactions', i.paidTxId)
    reload(); compassChanged()
  })
  const toggleSkip = (id: string) => run(async () => {
    const set0 = new Set(skips)
    if (set0.has(id)) set0.delete(id); else set0.add(id)
    await patchSettings({ skips: { ...(settings.skips ?? {}), [cycle.key]: [...set0] } })
  })
  const toggleTag = (p: CompassPlanned) => run(async () => {
    const tag = p.tag === 'regret' ? 'functional' : 'regret'
    if (demo) { patchDemo((d) => ({ ...d, planned: d.planned.map((x) => (x.id === p.id ? { ...x, tag } : x)) })); return }
    await updateRow('compass_planned', p.id, { tag })
    reload()
  })
  const endCycle = (actualLeft: number) => run(async () => {
    const nextKey = addMonthsToKey(activeCycleKey(data?.profile ?? null), 1)
    await patchSettings({ carryover: { ...(settings.carryover ?? {}), [nextKey]: actualLeft }, active_cycle: nextKey })
    setOffset(0)
  })

  return {
    demo, signedIn, data, error: demo ? null : live.error, reload, busy,
    cycle, offset, setOffset, skips, carry, income, items,
    nextCycleLabel: cycleForKey(addMonthsToKey(activeCycleKey(data?.profile ?? null), 1)),
    markPaid, undoPaid, toggleSkip, toggleTag, endCycle,
  }
}
export type MoneyBills = ReturnType<typeof useMoneyBills>
