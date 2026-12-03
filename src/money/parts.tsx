/* Small pieces of the Money page: the payable row, the pickers in front of the Bills sheets, the end-of-cycle
   form and the undo toast. The edit sheets themselves are the Bills ones (src/bills/sheets.tsx), unchanged. */
import { useEffect, useState, type ReactNode } from 'react'
import { Sheet } from '../modals'
import { Check, Close, Edit } from '../icons'
import { relativeDay, type CycleItem } from '../compassCalc'
import { czk } from '../revolutinsights'

export const d8 = (s: string) => new Date(s + 'T12:00:00')
export const dayDiff = (a: string, b: string) => Math.round((d8(b).getTime() - d8(a).getTime()) / 864e5)
export const shortDate = (d: Date) => d.toLocaleDateString('en-GB', { day: 'numeric', month: 'short' })

/** A card's head: a plain noun on the left, the figure or an action on the right. */
export function Head({ title, children }: { title: string; children?: ReactNode }) {
  return <header className="mn-h"><h2>{title}</h2>{children}</header>
}

export function PayRow({ item, today, skipped, busy, onPay, onUndo, onSkip, onEdit }: {
  item: CycleItem; today: string; skipped: boolean; busy: boolean
  onPay: () => void; onUndo: () => void; onSkip: () => void; onEdit: () => void
}) {
  const n = item.dueOn ? dayDiff(today, item.dueOn) : null
  const late = !item.paid && !skipped && (item.overdue || (n !== null && n < 0))
  const soon = !item.paid && !skipped && !late && n !== null && n <= 3
  const when = item.paid ? 'Paid' : skipped ? 'Skipped' : late ? 'Overdue' : item.dueOn ? relativeDay(item.dueOn) : 'This cycle'
  return (
    <li className={`mn-row${item.paid ? ' is-paid' : ''}${skipped ? ' is-skipped' : ''}`}>
      <button type="button" className="mn-row-main" onClick={onEdit} aria-label={`Edit ${item.name}`}>
        <b>{item.name}</b>
        <span className={late ? 'is-late' : soon ? 'is-soon' : ''}>{when}{item.kind === 'debt_payment' ? ', debt' : item.source === 'adhoc' ? ', one-off' : ''}</span>
      </button>
      <span className={`mn-amt${item.kind === 'debt_payment' && !item.paid ? ' is-debt' : ''}`}>{czk(item.amount)}</span>
      <span className="mn-acts">
        {item.paid ? (
          <button type="button" className="mn-chk is-on" disabled={busy} onClick={onUndo} aria-label={`Undo paid: ${item.name}`} title="Undo"><Check size={16} /></button>
        ) : skipped ? (
          <button type="button" className="mn-chk" disabled={busy} onClick={onSkip} aria-label={`Bring back ${item.name}`} title="Bring back"><Close size={14} /></button>
        ) : (
          <>
            <button type="button" className="mn-chk is-skip" disabled={busy} onClick={onSkip} aria-label={`Skip ${item.name} this cycle`} title="Skip this cycle"><Close size={14} /></button>
            <button type="button" className="mn-chk is-pay" disabled={busy} onClick={onPay} aria-label={`Mark ${item.name} paid`} title="Mark paid"><Check size={16} /></button>
          </>
        )}
      </span>
    </li>
  )
}

/** One entry point per kind of thing: lists all of them, edits any, adds one. The sheets do the work. */
export function ManageSheet({ title, rows, addLabel, onAddNew, onClose }: {
  title: string
  rows: { id: string; name: string; sub?: string; amount: string; onEdit: () => void }[]
  addLabel: string; onAddNew: () => void; onClose: () => void
}) {
  return (
    <Sheet title={title} onClose={onClose}>
      <div className="mn-manage">
        {rows.length === 0 && <p className="mn-empty">Nothing here yet.</p>}
        {rows.map((r) => (
          <button key={r.id} type="button" className="mn-manage-row" onClick={r.onEdit}>
            <span><b>{r.name}</b>{r.sub && <small>{r.sub}</small>}</span>
            <span className="mn-amt">{r.amount}</span>
            <Edit size={16} />
          </button>
        ))}
        <button type="button" className="mn-btn is-primary" onClick={onAddNew}>{addLabel}</button>
      </div>
    </Sheet>
  )
}

export function EndCycleForm({ suggested, busy, onCancel, onConfirm }: { suggested: number; busy: boolean; onCancel: () => void; onConfirm: (v: number) => void }) {
  const [v, setV] = useState(String(Math.round(suggested)))
  return (
    <div className="bills-form">
      <p>How much money do you actually have left? It rolls into the next cycle as money carried in. Anything still unpaid carries over as overdue. Nothing is deleted.</p>
      <label>Money left right now<input className="textinput" type="number" value={v} onChange={(e) => setV(e.target.value)} /></label>
      <div className="bills-endrow">
        <button type="button" className="btn btn-secondary" onClick={onCancel}>Not yet</button>
        <button type="button" className="btn btn-primary" disabled={busy} onClick={() => onConfirm(Number(v) || 0)}>{busy ? 'Ending' : 'End cycle'}</button>
      </div>
    </div>
  )
}

/** A short confirmation with an Undo, gone after four seconds. */
export function Toast({ msg, onUndo, onDone }: { msg: string; onUndo?: () => void; onDone: () => void }) {
  const [on, setOn] = useState(false)
  useEffect(() => {
    const a = requestAnimationFrame(() => setOn(true))
    const t = window.setTimeout(() => setOn(false), 4000)
    const u = window.setTimeout(onDone, 4250)
    return () => { cancelAnimationFrame(a); clearTimeout(t); clearTimeout(u) }
  }, [msg, onDone])
  return (
    <div className={`mn-toast${on ? ' is-on' : ''}`} role="status">
      <span>{msg}</span>
      {onUndo && <button type="button" onClick={() => { onUndo(); setOn(false); window.setTimeout(onDone, 250) }}>Undo</button>}
    </div>
  )
}
