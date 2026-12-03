/* This cycle, the first tab: the approved "Split" direction (2026-12-03). One bar holds the pay cycle's
   money cut into saved, bills paid, debt paid, spent, still due and left at payday. The bar and its legend
   are the navigation: the chosen part opens below, beside the next seven days. A second bar shows what is
   owed, one piece per debt. Debt is coral and orange, never green (COLOR.md). */
import { useMemo } from 'react'
import { analyse, czk, type Row } from '../revolutinsights'
import { iso, type CompassCycleIncome, type CompassPlanned, type Cycle, type CycleItem } from '../compassCalc'
import { Check, Close } from '../icons'
import { board, type Pocket } from '../revolut/data'
import type { BillsData } from '../billspage'
import { PARTS, type PartId, type Split } from './calc'
import { CategoryBars } from './spending'
import { Head, PayRow, dayDiff, shortDate } from './parts'

export interface CycleOps {
  pay: (i: CycleItem) => void; undo: (i: CycleItem) => void; skip: (id: string) => void; edit: (i: CycleItem) => void
  tag: (p: CompassPlanned) => void; editIncome: (ci: CompassCycleIncome | 'new') => void
  editDebt: (id: string | 'new') => void; importDebts: () => void
  manage: (k: 'recurring' | 'unexpected' | 'debt' | 'unreasonable' | 'income') => void
  addOneOff: () => void; logImpulse: () => void; endCycle: () => void; toSpending: () => void
}

const DEBT_TONES = ['#8E3B1E', '#B5532C', '#D0743F', '#E59A62', '#F2C29A']
const fmtRange = (c: Cycle) => `${shortDate(c.start)} to ${shortDate(c.end)}`

export function CycleHead({ s, cycle, isNow, today, pockets }: { s: Split; cycle: Cycle; isNow: boolean; today: string; pockets: Pocket[] }) {
  const t = new Date(today + 'T12:00:00')
  const payday = iso(cycle.end)
  const daysLeft = Math.max(1, dayDiff(today, payday))
  const current = pockets.find((p) => p.name === 'Current')
  const short = s.left < 0
  return (
    <section className="mn-card mn-head">
      {isNow ? (
        <div className="mn-date">
          <b>{t.getDate()}</b>
          <span><strong>{t.toLocaleDateString('en-GB', { weekday: 'long' })} {t.toLocaleDateString('en-GB', { month: 'short' })}</strong>{daysLeft} {daysLeft === 1 ? 'day' : 'days'} to payday</span>
        </div>
      ) : (
        <div className="mn-date is-range"><span><strong>{fmtRange(cycle)}</strong>{cycle.start > t ? 'A cycle ahead' : 'A past cycle'}</span></div>
      )}
      <div className="mn-left">
        <span className="mn-lbl">{short ? 'Short at payday' : 'Left at payday'}</span>
        <span className={`mn-big${short ? ' is-alert' : ' is-good'}`}>{czk(Math.abs(s.left))}</span>
        {isNow && !short && s.left > 0 && <span className="mn-lbl">{czk(s.left / daysLeft)} a day until payday</span>}
      </div>
      {current && (
        <div className="mn-now">
          <span className="mn-lbl">In Current</span>
          <b>{czk(current.balance)}</b>
        </div>
      )}
    </section>
  )
}

export function SplitBar({ s, sel, onPick }: { s: Split; sel: PartId; onPick: (p: PartId) => void }) {
  const v: Record<PartId, number> = { saved: s.saved, bills: s.bills, debt: s.debt, spent: s.spent, due: s.due, left: Math.max(0, s.left) }
  const base = Math.max(1, s.total, PARTS.reduce((t, p) => t + v[p.id], 0))
  return (
    <section className="mn-card mn-barcard">
      <div className="mn-scale"><span>{czk(s.total)} this cycle</span>{s.total <= 0 && <span>No income set for this cycle</span>}</div>
      <div className="mn-split" role="tablist" aria-label="Where this cycle's money is">
        {PARTS.map((p) => (
          <button key={p.id} type="button" role="tab" aria-selected={sel === p.id} className={`mn-seg s-${p.id}${sel === p.id ? ' is-on' : ''}`}
            style={{ flexGrow: v[p.id], minWidth: v[p.id] > 0 ? 6 : 0, display: v[p.id] > 0 ? undefined : 'none', flexBasis: 0 }}
            aria-label={`${p.name} ${czk(v[p.id])}`} title={`${p.name} ${czk(v[p.id])}`} onClick={() => onPick(p.id)} />
        ))}
        {base > PARTS.reduce((t, p) => t + v[p.id], 0) && <span className="mn-seg-gap" style={{ flexGrow: base - PARTS.reduce((t, p) => t + v[p.id], 0), flexBasis: 0 }} />}
      </div>
      <div className="mn-legend">
        {PARTS.map((p) => (
          <button key={p.id} type="button" className={`mn-lg${sel === p.id ? ' is-on' : ''}`} onClick={() => onPick(p.id)} aria-pressed={sel === p.id}>
            <span><i className={`s-${p.id}`} />{p.id === 'left' && s.left < 0 ? 'Short at payday' : p.name}</span>
            <b className={p.id === 'left' ? (s.left < 0 ? 'is-alert' : 'is-good') : ''}>{czk(p.id === 'left' ? Math.abs(s.left) : v[p.id])}</b>
          </button>
        ))}
      </div>
    </section>
  )
}

function Line({ label, value, sign, onClick, cls = '' }: { label: string; value: number; sign?: '+' | '-'; onClick?: () => void; cls?: string }) {
  const body = <><span>{label}</span><span className="mn-amt">{sign && value !== 0 ? (sign === '-' ? '-' : '+') : ''}{czk(Math.abs(value))}</span></>
  return <li className={cls}>{onClick ? <button type="button" onClick={onClick}>{body}</button> : body}</li>
}

export function Detail({ sel, s, items, skips, today, busy, ops, data, cycle, isNow, rows, asOf, pockets }: {
  sel: PartId; s: Split; items: CycleItem[]; skips: string[]; today: string; busy: boolean; ops: CycleOps
  data: BillsData; cycle: Cycle; isNow: boolean; rows: Row[] | null; asOf: string; pockets: Pocket[]
}) {
  const row = (i: CycleItem) => (
    <PayRow key={i.id} item={i} today={today} skipped={skips.includes(i.id)} busy={busy}
      onPay={() => ops.pay(i)} onUndo={() => ops.undo(i)} onSkip={() => ops.skip(i.id)} onEdit={() => ops.edit(i)} />
  )
  const from = iso(cycle.start)
  const last = new Date(cycle.end); last.setDate(last.getDate() - 1)
  const lastIso = iso(last)
  const to = lastIso < asOf ? lastIso : asOf
  const spanDays = Math.max(0, dayDiff(from, to) + 1)
  const cycleA = useMemo(() => (rows && sel === 'spent' && spanDays > 0 ? analyse(rows, to, spanDays) : null), [rows, sel, to, spanDays])

  if (sel === 'due') {
    const open = items.filter((i) => !i.paid && i.source !== 'unreasonable')
    const live = open.filter((i) => !skips.includes(i.id)), gone = open.filter((i) => skips.includes(i.id))
    return (
      <section className="mn-card mn-detail" aria-live="polite">
        <Head title="Still due"><span className="mn-fig">{czk(s.due)}</span></Head>
        {open.length === 0 ? <p className="mn-empty">Everything this cycle is paid.</p> : <ul className="mn-rows">{live.map(row)}{gone.map(row)}</ul>}
        <div className="mn-foot"><button type="button" className="mn-btn" onClick={ops.addOneOff}>Add a one-off</button><button type="button" className="mn-btn" onClick={() => ops.manage('recurring')}>Edit bills</button><button type="button" className="mn-btn" onClick={() => ops.manage('unexpected')}>Edit one-offs</button></div>
      </section>
    )
  }
  if (sel === 'bills') {
    const paid = items.filter((i) => i.paid && i.kind !== 'debt_payment' && i.source !== 'unreasonable' && !skips.includes(i.id))
    return (
      <section className="mn-card mn-detail" aria-live="polite">
        <Head title="Bills paid"><span className="mn-fig">{czk(s.bills)}</span></Head>
        {paid.length === 0 ? <p className="mn-empty">No bill marked paid yet this cycle.</p> : <ul className="mn-rows">{paid.map(row)}</ul>}
        <div className="mn-foot"><button type="button" className="mn-btn" onClick={() => ops.manage('recurring')}>Edit bills</button><button type="button" className="mn-btn" onClick={() => ops.manage('unexpected')}>Edit one-offs</button></div>
      </section>
    )
  }
  if (sel === 'debt') {
    const pays = items.filter((i) => i.kind === 'debt_payment')
    return (
      <section className="mn-card mn-detail" aria-live="polite">
        <Head title="Debt paid"><span className="mn-fig">{czk(s.debt)}</span></Head>
        {pays.length === 0 ? <p className="mn-empty">No debt payment falls in this cycle.</p> : <ul className="mn-rows">{pays.map(row)}</ul>}
        <div className="mn-foot"><button type="button" className="mn-btn" onClick={() => ops.manage('debt')}>Edit debts</button><button type="button" className="mn-btn" onClick={() => ops.editDebt('new')}>Add a debt</button><button type="button" className="mn-btn" onClick={ops.importDebts}>Paste a list</button></div>
      </section>
    )
  }
  if (sel === 'spent') {
    const impulse = items.filter((i) => i.source === 'unreasonable')
    return (
      <section className="mn-card mn-detail" aria-live="polite">
        <Head title="Spent"><span className="mn-fig">{czk(s.spent)}</span></Head>
        {spanDays > 0 && s.spent > 0 && <p className="mn-lead">Outside bills and debt, {czk(s.spent / spanDays)} a day over {spanDays} {spanDays === 1 ? 'day' : 'days'}.</p>}
        {cycleA && cycleA.cats.length > 0 && <CategoryBars a={cycleA} max={5} compare={false} />}
        {!rows && <p className="mn-empty">No statement yet. Run /revolut-sync to see where it went.</p>}
        <h3 className="mn-h3">Impulse buys</h3>
        {impulse.length === 0 ? <p className="mn-empty">None logged this cycle.</p> : (
          <ul className="mn-rows">
            {impulse.map((i) => {
              const p = data.planned.find((x) => x.id === i.link.planned_id)
              return (
                <li key={i.id} className="mn-row">
                  <button type="button" className="mn-row-main" onClick={() => ops.edit(i)} aria-label={`Edit ${i.name}`}><b>{i.name}</b></button>
                  <span className="mn-amt">{czk(i.amount)}</span>
                  <span className="mn-acts"><button type="button" className={`mn-tag${i.tag === 'regret' ? ' is-regret' : ''}`} disabled={busy || !p} onClick={() => p && ops.tag(p)}>{i.tag === 'regret' ? 'Regret' : 'Needed'}</button></span>
                </li>
              )
            })}
          </ul>
        )}
        <div className="mn-foot"><button type="button" className="mn-btn" onClick={ops.logImpulse}>Log an impulse buy</button><button type="button" className="mn-btn" onClick={ops.toSpending}>All spending</button></div>
      </section>
    )
  }
  if (sel === 'saved') {
    return (
      <section className="mn-card mn-detail" aria-live="polite">
        <Head title="Saved"><span className="mn-fig is-good">{czk(s.saved)}</span></Head>
        <ul className="mn-sum">
          {s.pocketMoves !== 0 && <Line label="Moved to savings pockets" value={s.pocketMoves} />}
          {s.invested > 0 && <Line label="Invested" value={s.invested} />}
          {s.savedItems > 0 && <Line label="Savings payments ticked" value={s.savedItems} />}
          {s.saved === 0 && <li><span className="mn-empty">Nothing moved to savings this cycle.</span></li>}
        </ul>
        {pockets.length > 0 && (
          <>
            <h3 className="mn-h3">Pockets</h3>
            <ul className="mn-sum">{pockets.map((p) => <Line key={p.name} label={p.name} value={p.balance} />)}</ul>
          </>
        )}
      </section>
    )
  }
  const incomes = data.cycleIncome.filter((ci) => ci.cycle_start >= from && ci.cycle_start < iso(cycle.end))
  return (
    <section className="mn-card mn-detail" aria-live="polite">
      <Head title={s.left < 0 ? 'Short at payday' : 'Left at payday'}><span className={`mn-fig ${s.left < 0 ? 'is-alert' : 'is-good'}`}>{czk(Math.abs(s.left))}</span></Head>
      <ul className="mn-sum">
        {incomes.map((ci) => <Line key={ci.id} label={ci.label || 'Income'} value={ci.expected_income} sign="+" onClick={() => ops.editIncome(ci)} />)}
        {incomes.length === 0 && <li><span className="mn-empty">No income set for this cycle.</span></li>}
        {s.carry !== 0 && <Line label="Carried in" value={s.carry} sign={s.carry < 0 ? '-' : '+'} />}
        {s.saved > 0 && <Line label="Saved" value={s.saved} sign="-" />}
        {s.bills > 0 && <Line label="Bills paid" value={s.bills} sign="-" />}
        {s.debt > 0 && <Line label="Debt paid" value={s.debt} sign="-" />}
        {s.spent > 0 && <Line label="Spent" value={s.spent} sign="-" />}
        {s.due > 0 && <Line label="Still due" value={s.due} sign="-" />}
        <Line label={s.left < 0 ? 'Short at payday' : 'Left at payday'} value={s.left} sign={s.left < 0 ? '-' : undefined} cls="is-total" />
      </ul>
      <div className="mn-foot"><button type="button" className="mn-btn" onClick={() => ops.editIncome('new')}>Add income</button>{incomes.length > 0 && <button type="button" className="mn-btn" onClick={() => ops.manage('income')}>Edit income</button>}{isNow && <button type="button" className="mn-btn" onClick={ops.endCycle}>End cycle</button>}</div>
    </section>
  )
}

export function NextWeek({ items, skips, today, busy, ops }: { items: CycleItem[]; skips: string[]; today: string; busy: boolean; ops: CycleOps }) {
  const next = items.filter((i) => !i.paid && i.source !== 'unreasonable' && !skips.includes(i.id) && (i.overdue || (i.dueOn && dayDiff(today, i.dueOn) <= 7)))
    .sort((a, b) => (a.dueOn ?? '').localeCompare(b.dueOn ?? ''))
  const sum = next.reduce((t, i) => t + i.amount, 0)
  return (
    <section className="mn-card">
      <Head title="Next 7 days">{next.length > 0 && <span className="mn-fig is-sm">{czk(sum)}</span>}</Head>
      {next.length === 0 ? <p className="mn-empty">Nothing due in the next 7 days.</p> : (
        <ul className="mn-next">
          {next.map((i) => {
            const d = i.dueOn ? new Date(i.dueOn + 'T12:00:00') : null
            const late = i.overdue || (i.dueOn !== null && dayDiff(today, i.dueOn) < 0)
            return (
              <li key={i.id}>
                <span className={`mn-dd${late ? ' is-late' : ''}`}><b>{d ? d.getDate() : '?'}</b><span>{late ? 'Late' : d ? d.toLocaleDateString('en-GB', { weekday: 'short' }) : ''}</span></span>
                <button type="button" className="mn-nm" onClick={() => ops.edit(i)} aria-label={`Edit ${i.name}`}><b>{i.name}</b><span className={i.kind === 'debt_payment' ? 'is-debt' : ''}>{czk(i.amount)}</span></button>
                <button type="button" className="mn-chk is-skip" disabled={busy} onClick={() => ops.skip(i.id)} aria-label={`Skip ${i.name} this cycle`} title="Skip this cycle"><Close size={14} /></button>
                <button type="button" className="mn-chk is-pay" disabled={busy} onClick={() => ops.pay(i)} aria-label={`Mark ${i.name} paid`} title="Mark paid"><Check size={16} /></button>
              </li>
            )
          })}
        </ul>
      )}
    </section>
  )
}

export function Owed({ data, ops }: { data: BillsData; ops: CycleOps }) {
  const b = useMemo(() => board(data.debts, data.transactions), [data.debts, data.transactions])
  const lines = [...b.lines].sort((x, y) => y.remaining - x.remaining)
  const tone = (i: number) => DEBT_TONES[Math.min(i, DEBT_TONES.length - 1)]
  const my = (d: Date) => d.toLocaleDateString('en-GB', { month: 'long', year: 'numeric' })
  return (
    <section className="mn-card mn-owed">
      <Head title="Owed">{lines.length > 0 && <span className="mn-fig is-alert">{czk(b.owed)}</span>}</Head>
      {lines.length === 0 ? <p className="mn-empty">No open debts.</p> : (
        <>
          <p className="mn-lead">{b.freeDate ? `Debt free in ${my(b.freeDate)} at ${czk(b.monthly)} a month.` : `No debt-free date yet: ${b.stalled.length === 1 ? 'one debt has' : `${b.stalled.length} debts have`} no payment plan.`}</p>
          <div className="mn-owe" role="img" aria-label={lines.map((l) => `${l.name} ${czk(l.remaining)}`).join(', ')}>
            {lines.map((l, i) => <i key={l.debt.id} style={{ flexGrow: l.remaining, background: tone(i) }} title={`${l.name} ${czk(l.remaining)}`} />)}
          </div>
          <ul className="mn-owel">
            {lines.map((l, i) => (
              <li key={l.debt.id}>
                <button type="button" onClick={() => ops.editDebt(l.debt.id)} aria-label={`Edit ${l.name}`}>
                  <span className="mn-owel-n"><i style={{ background: tone(i) }} />{l.name}</span>
                  <b className="is-alert">{czk(l.remaining)}</b>
                  <span className={l.debt.monthly_payment > 0 ? '' : 'is-alert'}>{l.debt.monthly_payment > 0 ? `${czk(l.debt.monthly_payment)} a month${l.payoffDate ? `, clear ${l.payoffDate.toLocaleDateString('en-GB', { month: 'short', year: 'numeric' })}` : ''}` : 'No payment plan'}</span>
                </button>
              </li>
            ))}
          </ul>
          <div className="mn-foot"><button type="button" className="mn-btn" onClick={() => ops.editDebt('new')}>Add a debt</button><button type="button" className="mn-btn" onClick={ops.importDebts}>Paste a list</button></div>
        </>
      )}
    </section>
  )
}

