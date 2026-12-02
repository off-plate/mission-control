/* Small shared pieces of the finance page. One purpose each; a page never styles its own card. */
import type { ReactNode } from 'react'

export const shortDay = (d: string) => new Date(d + 'T12:00:00Z').toLocaleDateString('en-GB', { day: 'numeric', month: 'short', timeZone: 'UTC' })
export const pctText = (n: number) => `${n >= 0 ? '+' : '-'}${Math.round(Math.abs(n) * 100)}%`
export const monthYear = (d: Date) => d.toLocaleDateString('en-GB', { month: 'long', year: 'numeric' })
export const ordinal = (n: number) => `${n}${n % 100 >= 11 && n % 100 <= 13 ? 'th' : ['th', 'st', 'nd', 'rd'][n % 10] ?? 'th'}`

/** The white rounded card every block sits in. `title` is the only text allowed above the content. */
export function Card({ title, action, className = '', children }: { title?: string; action?: ReactNode; className?: string; children: ReactNode }) {
  return (
    <section className={`fh-card${className ? ' ' + className : ''}`}>
      {(title || action) && <header className="fh-card-h">{title && <h3>{title}</h3>}{action}</header>}
      {children}
    </section>
  )
}

/** A figure with its label and, when there is something to compare with, how it moved. */
export function Stat({ label, value, tone, delta }: { label: string; value: string; tone?: 'lime' | 'orange' | 'alert'; delta?: { cur: number; prev: number; goodWhen: 'up' | 'down' } }) {
  let d: ReactNode = null
  if (delta && delta.prev > 0) {
    const ch = (delta.cur - delta.prev) / delta.prev
    const good = delta.goodWhen === 'up' ? ch >= 0 : ch <= 0
    d = <small className={`fh-delta ${good ? 'is-good' : 'is-bad'}`}>{pctText(ch)} from last period</small>
  }
  return <div className="fh-stat"><b>{label}</b><span className={`fh-fig${tone ? ' is-' + tone : ''}`}>{value}</span>{d}</div>
}

export const Empty = ({ children }: { children: ReactNode }) => <p className="fh-empty">{children}</p>
