/* Cut costs: every idea comes from his own rows and carries the monthly saving it would free up. */
import { czk, type Insights } from '../revolutinsights'
import { Card, Empty } from './parts'

export function TipCard({ cuts, onOpen }: { cuts: Insights['cuts']; onOpen: () => void }) {
  const top = cuts.slice(0, 2)
  const sum = cuts.reduce((s, c) => s + c.monthly, 0)
  return (
    <section className="fh-card fh-tip-card">
      <div>
        <h3>{top.length ? `Up to ${czk(sum)} a month to free up` : 'Nothing stands out to cut'}</h3>
        {top.length ? <p>{top.map((c) => c.title).join(', ')}{cuts.length > 2 ? ` and ${cuts.length - 2} more.` : '.'}</p> : <p>No recurring payment, jump in a category or night spending in this period.</p>}
        {top.length > 0 && <button type="button" className="fh-btn" onClick={onOpen}>Read more</button>}
      </div>
    </section>
  )
}

export function CutsTab({ cuts, days, recurring }: { cuts: Insights['cuts']; days: number; recurring: Insights['recurring'] }) {
  const sum = cuts.reduce((s, c) => s + c.monthly, 0)
  const subs = recurring.reduce((s, r) => s + r.monthly, 0)
  return (
    <div className="fh-split">
      <div className="fh-col">
        <Card title="Where to look">
          {cuts.length === 0 ? <Empty>Nothing stands out in this period.</Empty> : (
            <ol className="fh-cuts">
              {cuts.map((c) => (
                <li key={c.id}>
                  <div><b>{c.title}</b><p>{c.detail}</p></div>
                  <span className="fh-cut-v">{czk(c.monthly)}<small>a month</small></span>
                </li>
              ))}
            </ol>
          )}
        </Card>
      </div>
      <aside className="fh-col">
        <Card>
          <div className="fh-stat"><b>Could free up</b><span className="fh-fig">{czk(sum)} a month</span>
            <small className="fh-delta">{czk(sum * 12)} a year if every line was acted on. From the last {days} days.</small></div>
        </Card>
        {recurring.length > 0 && (
          <Card title="Payments that repeat monthly">
            <table className="fh-table">
              <thead><tr><th>Payment</th><th className="r">Month</th><th className="r">Year</th></tr></thead>
              <tbody>{recurring.map((r) => <tr key={r.name}><td>{r.name}</td><td className="r">{czk(r.monthly)}</td><td className="r">{czk(r.yearly)}</td></tr>)}</tbody>
            </table>
            <p className="fh-foot">About {czk(subs)} a month. Found by a monthly rhythm and a similar amount, so a rare one can be missing.</p>
          </Card>
        )}
      </aside>
    </div>
  )
}
