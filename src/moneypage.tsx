/* MONEY (2026-12-03, his pick of three directions: "Split"). One page for what used to be two: the Revolut
   page (statement insights) and the Bills page (this cycle's bills, debts and income from Compass).
   #/revolut and #/bills both land here.

   Two tabs. This cycle: the split bar, the chosen part's detail, the next seven days and what is owed.
   Spending: where it went, most often, habits and ways to save, from the statement, for a chosen period.
   There is no transaction list, on his instruction.

   The page file is the shell: data in, sheets out. The pieces live in src/money/. Data: Revolut rows over his
   session (revolut/data.ts, read only), Compass through the Bills stores and their actions (money/state.ts).
   With ?noremote&revolutdemo it runs on invented rows and invented bills so it can be checked. Light only,
   no subtitles, colour per COLOR.md (debt coral, never green). */
import { useCallback, useMemo, useState } from 'react'
import { Segmented, TopSlot } from './ui'
import { Sheet } from './modals'
import { SUPABASE_ENABLED } from './supabase'
import { analyse, czk } from './revolutinsights'
import { useRevolutData } from './revolut/data'
import { BillsSignIn } from './billspage'
import { iso, relativeDay, todayISO, type CompassCycleIncome, type CompassDebt, type CompassPlanned, type CompassRecurring, type CycleItem } from './compassCalc'
import { DebtImportSheet, DebtSheet, IncomeSheet, PlannedSheet, RecurringSheet, UnreasonableSheet } from './bills/sheets'
import { ChevronLeft, ChevronRight } from './icons'
import { split, type PartId } from './money/calc'
import { useMoneyBills } from './money/state'
import { CycleHead, Detail, NextWeek, Owed, SplitBar, type CycleOps } from './money/cycle'
import { SpendingTab } from './money/spending'
import { EndCycleForm, ManageSheet, Toast, shortDate } from './money/parts'
import './money.css'

const PERIODS = [{ id: '30', label: '30 days' }, { id: '90', label: '3 months' }, { id: '182', label: '6 months' }, { id: '365', label: '12 months' }] as const
type PeriodId = (typeof PERIODS)[number]['id']
type Tab = 'cycle' | 'spending'
type Manage = 'income' | 'recurring' | 'debt' | 'unexpected' | 'unreasonable'
const when = (s: string) => new Date(s).toLocaleString('en-GB', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' })

export function MoneyPage() {
  const rev = useRevolutData()
  const m = useMoneyBills()
  const [tab, setTab] = useState<Tab>('spending')
  const [period, setPeriod] = useState<PeriodId>('30')
  const [sel, setSel] = useState<PartId>('due')
  const [editRecurring, setEditRecurring] = useState<CompassRecurring | 'new' | null>(null)
  const [editPlanned, setEditPlanned] = useState<CompassPlanned | 'new' | null>(null)
  const [editImpulse, setEditImpulse] = useState<CompassPlanned | 'new' | null>(null)
  const [editIncome, setEditIncome] = useState<CompassCycleIncome | 'new' | null>(null)
  const [editDebt, setEditDebt] = useState<CompassDebt | 'new' | null>(null)
  const [importing, setImporting] = useState(false)
  const [managing, setManaging] = useState<Manage | null>(null)
  const [ending, setEnding] = useState(false)
  const [toast, setToast] = useState<{ msg: string; undoId?: string; n: number } | null>(null)
  const clearToast = useCallback(() => setToast(null), [])

  const days = Number(period)
  const spending = useMemo(() => (rev.rows && tab === 'spending' ? analyse(rev.rows, rev.asOf, days) : null), [rev.rows, rev.asOf, days, tab])
  const today = todayISO()
  const data = m.data
  const cycleFrom = iso(m.cycle.start)
  const lastDay = new Date(m.cycle.end); lastDay.setDate(lastDay.getDate() - 1)
  const cycleTo = iso(lastDay) < rev.asOf ? iso(lastDay) : rev.asOf
  const s = useMemo(() => split({ items: m.items, skips: m.skips, income: m.income, carry: m.carry, rows: rev.rows, from: cycleFrom, to: cycleTo }),
    [m.items, m.skips, m.income, m.carry, rev.rows, cycleFrom, cycleTo])

  const ops: CycleOps = {
    pay: (i) => { void m.markPaid(i).then(() => setToast({ msg: `${i.name} marked paid, ${czk(i.amount)}`, undoId: i.id, n: Date.now() })) },
    undo: (i) => { void m.undoPaid(i) },
    skip: (id) => { void m.toggleSkip(id) },
    edit: (i: CycleItem) => {
      if (!data) return
      if (i.debtId) { const d = data.debts.find((x) => x.id === i.debtId); if (d) { setEditDebt(d); return } }
      if (i.link.recurring_id) { const r = data.recurring.find((x) => x.id === i.link.recurring_id); if (r) { setEditRecurring(r); return } }
      if (i.link.planned_id) { const p = data.planned.find((x) => x.id === i.link.planned_id); if (p) { if (i.source === 'unreasonable') setEditImpulse(p); else setEditPlanned(p) } }
    },
    tag: (p) => { void m.toggleTag(p) },
    editIncome: (ci) => setEditIncome(ci),
    editDebt: (id) => { if (id === 'new') { setEditDebt('new'); return } const d = data?.debts.find((x) => x.id === id); if (d) setEditDebt(d) },
    importDebts: () => setImporting(true),
    manage: (k) => setManaging(k),
    addOneOff: () => setEditPlanned('new'),
    logImpulse: () => setEditImpulse('new'),
    endCycle: () => setEnding(true),
    toSpending: () => setTab('spending'),
  }
  /* Undo from the toast: the paid item has a fresh transaction id after the reload, so find it again by its own id. */
  const undoLast = () => { const it = m.items.find((x) => x.id === toast?.undoId); if (it?.paid) void m.undoPaid(it) }

  const signedOut = !m.demo && (!SUPABASE_ENABLED || m.signedIn === false)
  const cycleNav = (
    <div className="mn-cyc">
      <button type="button" className="mn-icon" onClick={() => m.setOffset((n) => n - 1)} aria-label="Previous cycle"><ChevronLeft size={16} /></button>
      <span className="mn-cyc-l">{shortDate(m.cycle.start)} to {shortDate(m.cycle.end)}</span>
      <button type="button" className="mn-icon" onClick={() => m.setOffset((n) => n + 1)} aria-label="Next cycle"><ChevronRight size={16} /></button>
      {m.offset !== 0 && <button type="button" className="mn-btn" onClick={() => m.setOffset(0)}>This cycle</button>}
    </div>
  )

  return (
    <div className="page mn">
      <div className="mn-top">
        <h1>Money</h1>
        <span className={`mn-sync${rev.stale ? ' is-stale' : ''}`}>
          {rev.sync ? `Statement synced ${when(rev.sync.synced_at)}` : rev.rows ? 'Demo data' : rev.me === false ? '' : 'Statement not synced yet. Run /revolut-sync.'}
        </span>
      </div>
      <TopSlot className="mn-bar">
        <Segmented label="Section" value={tab} onPick={setTab} options={[{ id: 'cycle', label: 'This cycle' }, { id: 'spending', label: 'Spending' }]} />
        {tab === 'cycle' ? (data && cycleNav) : <Segmented size="sm" label="Period" value={period} onPick={setPeriod} options={PERIODS.map((p) => ({ id: p.id, label: p.label }))} />}
      </TopSlot>
      {(rev.err || m.error) && <p className="mn-err" role="alert">{rev.err || `Couldn't load bills: ${m.error}`}</p>}

      {tab === 'spending' ? (
        rev.me === false ? <section className="mn-card"><p className="mn-empty">Sign in to see your spending.</p></section>
          : !spending || !rev.rows ? <section className="mn-card"><p className="mn-empty">{rev.sync === null && rev.me ? 'No statement yet. Run /revolut-sync.' : 'Loading'}</p></section>
          : <SpendingTab a={spending} rows={rev.rows} days={days} />
      ) : signedOut ? (
        SUPABASE_ENABLED ? <section className="mn-card"><BillsSignIn /></section> : <section className="mn-card"><p className="mn-empty">Sync is off in this build, so there is nothing to read.</p></section>
      ) : !data ? (
        <section className="mn-card"><p className="mn-empty">Loading</p></section>
      ) : (
        <>
          <CycleHead s={s} cycle={m.cycle} isNow={m.offset === 0} today={today} pockets={rev.pockets} />
          <SplitBar s={s} sel={sel} onPick={setSel} />
          <div className="mn-cols">
            <Detail sel={sel} s={s} items={m.items} skips={m.skips} today={today} busy={m.busy} ops={ops} data={data} cycle={m.cycle} isNow={m.offset === 0} rows={rev.rows} asOf={rev.asOf} pockets={rev.pockets} />
            <div className="mn-side">
              {m.offset === 0 && <NextWeek items={m.items} skips={m.skips} today={today} busy={m.busy} ops={ops} />}
              <Owed data={data} ops={ops} />
            </div>
          </div>
        </>
      )}

      {data && (
        <>
          {editRecurring && <RecurringSheet item={editRecurring === 'new' ? null : editRecurring} onClose={() => setEditRecurring(null)} onSaved={m.reload} />}
          {editPlanned && <PlannedSheet item={editPlanned === 'new' ? null : editPlanned} cycleStart={cycleFrom} onClose={() => setEditPlanned(null)} onSaved={m.reload} />}
          {editImpulse && <UnreasonableSheet item={editImpulse === 'new' ? null : editImpulse} cycleStart={cycleFrom} onClose={() => setEditImpulse(null)} onSaved={m.reload} />}
          {editIncome && <IncomeSheet item={editIncome === 'new' ? null : editIncome} cycle={m.cycle} settings={(data.profile?.settings ?? {}) as Record<string, unknown>} onClose={() => setEditIncome(null)} onSaved={m.reload} />}
          {editDebt && <DebtSheet item={editDebt === 'new' ? null : editDebt} onClose={() => setEditDebt(null)} onSaved={m.reload} />}
          {importing && <DebtImportSheet existing={data.debts} onClose={() => setImporting(false)} onSaved={m.reload} />}
          {managing && <ManageFor kind={managing} m={m} close={() => setManaging(null)}
            open={{ income: setEditIncome, recurring: setEditRecurring, debt: setEditDebt, unexpected: setEditPlanned, unreasonable: setEditImpulse }} />}
          {ending && (
            <Sheet title={`End this cycle and move to ${shortDate(m.nextCycleLabel.start)} to ${shortDate(m.nextCycleLabel.end)}?`} onClose={() => setEnding(false)}>
              <EndCycleForm suggested={s.left} busy={m.busy} onCancel={() => setEnding(false)} onConfirm={(v) => { void m.endCycle(v).finally(() => setEnding(false)) }} />
            </Sheet>
          )}
        </>
      )}
      {toast && <Toast key={toast.n} msg={toast.msg} onUndo={toast.undoId ? undoLast : undefined} onDone={clearToast} />}
    </div>
  )
}

/** The list sheets in front of the Bills edit sheets, one per kind, as the Bills page had them. */
function ManageFor({ kind, m, close, open }: {
  kind: Manage; m: ReturnType<typeof useMoneyBills>; close: () => void
  open: {
    income: (x: CompassCycleIncome | 'new') => void; recurring: (x: CompassRecurring | 'new') => void; debt: (x: CompassDebt | 'new') => void
    unexpected: (x: CompassPlanned | 'new') => void; unreasonable: (x: CompassPlanned | 'new') => void
  }
}) {
  const data = m.data!
  const go = <T,>(f: (x: T) => void, x: T) => () => { close(); f(x) }
  const s = iso(m.cycle.start), e = iso(m.cycle.end)
  const planned = (src: 'adhoc' | 'unreasonable') => m.items.filter((i) => i.source === src).flatMap((i) => {
    const p = data.planned.find((x) => x.id === i.link.planned_id)
    return p ? [{ id: i.id, name: i.name, sub: src === 'adhoc' ? (i.dueOn ? relativeDay(i.dueOn) : undefined) : (i.tag === 'regret' ? 'Regret' : 'Needed'), amount: czk(i.amount), onEdit: go(src === 'adhoc' ? open.unexpected : open.unreasonable, p) }] : []
  })
  if (kind === 'income') return <ManageSheet title="Income" addLabel="Add income" onAddNew={go(open.income, 'new' as const)} onClose={close}
    rows={data.cycleIncome.filter((ci) => ci.cycle_start >= s && ci.cycle_start < e).map((ci) => ({ id: ci.id, name: ci.label || 'Income', amount: czk(ci.expected_income), onEdit: go(open.income, ci) }))} />
  if (kind === 'recurring') return <ManageSheet title="Bills" addLabel="Add a bill" onAddNew={go(open.recurring, 'new' as const)} onClose={close}
    rows={data.recurring.filter((r) => r.is_active).map((r) => ({ id: r.id, name: r.name, sub: r.cadence, amount: czk(r.amount), onEdit: go(open.recurring, r) }))} />
  if (kind === 'debt') return <ManageSheet title="Debts" addLabel="Add a debt" onAddNew={go(open.debt, 'new' as const)} onClose={close}
    rows={data.debts.map((d) => ({ id: d.id, name: d.name, sub: d.creditor ?? undefined, amount: `${czk(d.monthly_payment)} a month`, onEdit: go(open.debt, d) }))} />
  if (kind === 'unexpected') return <ManageSheet title="One-offs" addLabel="Add a one-off" onAddNew={go(open.unexpected, 'new' as const)} onClose={close} rows={planned('adhoc')} />
  return <ManageSheet title="Impulse buys" addLabel="Log one" onAddNew={go(open.unreasonable, 'new' as const)} onClose={close} rows={planned('unreasonable')} />
}
