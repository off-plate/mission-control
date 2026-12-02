/* Debt tracker. Read only: Compass owns the debts, this page shows them so they stay in view.
   Debt is coral text and orange bars, never green (COLOR.md). */
import { czk } from '../revolutinsights'
import { Meter } from './charts'
import type { DebtBoard, DebtLine } from './data'
import { Card, Empty, monthYear, ordinal } from './parts'

/** Days until the next time a given day of the month comes round, today counting as 0. */
export function daysUntil(dueDay: number, from = new Date()): number {
  const y = from.getFullYear(), m = from.getMonth()
  const lastThis = new Date(y, m + 1, 0).getDate()
  let t = new Date(y, m, Math.min(dueDay, lastThis))
  const today = new Date(y, m, from.getDate())
  if (t < today) { const lastNext = new Date(y, m + 2, 0).getDate(); t = new Date(y, m + 1, Math.min(dueDay, lastNext)) }
  return Math.round((t.getTime() - today.getTime()) / 86_400_000)
}

export function nextPayment(b: DebtBoard): { line: DebtLine; in: number } | null {
  const c = b.lines.filter((l) => l.dueDay).map((l) => ({ line: l, in: daysUntil(l.dueDay as number) })).sort((a, z) => a.in - z.in)
  return c[0] ?? null
}
const inText = (n: number) => (n === 0 ? 'today' : n === 1 ? 'tomorrow' : `in ${n} days`)
const freeText = (b: DebtBoard) => (b.freeDate ? monthYear(b.freeDate) : b.stalled.length ? 'not set: a payment is too small' : 'n/a')

/** The card on the overview: the total, the next payment, and the debts by how far along they are. */
export function DebtCard({ debts, onOpen }: { debts: DebtBoard | null; onOpen: () => void }) {
  return (
    <Card title="Debt tracker" action={<button type="button" className="fh-btn" onClick={onOpen}>Open</button>}>
      {!debts ? <Empty>No debts to show.</Empty> : debts.lines.length === 0 ? <Empty>No open debts.</Empty> : (
        <>
          <div className="fh-big is-alert">{czk(debts.owed)}</div>
          <ul className="fh-goals">
            {debts.lines.slice(0, 4).map((l) => (
              <li key={l.debt.id}>
                <span className="fh-goal-n">{l.name}</span>
                <span className="fh-goal-v">{czk(l.remaining)} left</span>
                <Meter value={l.progress} tone="orange" label={`${l.name} paid`} />
              </li>
            ))}
          </ul>
          {(() => { const n = nextPayment(debts); return n ? <p className="fh-foot">Next payment: {n.line.name}, {czk(n.line.debt.monthly_payment)} {inText(n.in)}.</p> : null })()}
        </>
      )}
    </Card>
  )
}

export function DebtTab({ debts }: { debts: DebtBoard | null }) {
  if (!debts) return <Card><Empty>No debts to show. They are read from Compass when you are signed in.</Empty></Card>
  if (debts.lines.length === 0) return <Card><Empty>No open debts.</Empty></Card>
  const next = nextPayment(debts)
  const overall = debts.baseline > 0 ? debts.paid / debts.baseline : 0
  return (
    <div className="fh-split">
      <div className="fh-col">
        {next && (
          <div className={`fh-remind${next.in <= 3 ? ' is-soon' : ''}`} role="status">
            <b>Next payment {inText(next.in)}</b>
            <span>{next.line.name}, {czk(next.line.debt.monthly_payment)}, the {ordinal(next.line.dueDay as number)} of the month.</span>
          </div>
        )}
        <ul className="fh-debts">
          {debts.lines.map((l) => (
            <li key={l.debt.id} className="fh-card">
              <div className="fh-debt-top"><b>{l.name}</b><span className="is-alert">{czk(l.remaining)}</span></div>
              <Meter value={l.progress} tone="orange" label={`${l.name} paid`} />
              <dl className="fh-debt-meta">
                <div><dt>Paid</dt><dd>{Math.round(l.progress * 100)}%, {czk(l.paid)} of {czk(l.debt.principal_start)}</dd></div>
                <div><dt>Monthly</dt><dd>{czk(l.debt.monthly_payment)}{l.dueDay ? `, the ${ordinal(l.dueDay)}` : ''}</dd></div>
                <div><dt>Paid off</dt><dd>{l.monthsLeft === Infinity ? 'Never at this payment' : l.payoffDate ? monthYear(l.payoffDate) : 'n/a'}</dd></div>
              </dl>
            </li>
          ))}
        </ul>
      </div>
      <aside className="fh-col">
        <Card><div className="fh-stat"><b>Still owed</b><span className="fh-fig is-alert">{czk(debts.owed)}</span></div></Card>
        <Card><div className="fh-stat"><b>Paid off so far</b><span className="fh-fig">{czk(debts.paid)}</span><Meter value={overall} tone="orange" label="Overall paid" /><small className="fh-delta">{Math.round(overall * 100)}% of {czk(debts.baseline)}</small></div></Card>
        <Card><div className="fh-stat"><b>Debt free</b><span className="fh-fig">{freeText(debts)}</span><small className="fh-delta">At {czk(debts.monthly)} a month across all debts.</small></div></Card>
      </aside>
    </div>
  )
}
