/* Spending, the second tab. His correction (2026-12-03): no transaction list, only what the statement
   says about him: where the money went, what he pays most often, his habits and where to save. Every line
   is worked out from the rows of the chosen period (revolutinsights.ts, calc.ts), never a generic tip. */
import { czk, type Insights, type Row } from '../revolutinsights'
import { capFirst, frequentCategory, habits } from './calc'
import { Head } from './parts'

const pct = (n: number) => `${Math.round(n * 100)}%`

/** Categories as bars, biggest first. `max` rows, the rest folded into Other. */
export function CategoryBars({ a, max = 8, compare = true }: { a: Insights; max?: number; compare?: boolean }) {
  const shown = a.cats.slice(0, max)
  const restAmt = a.cats.slice(max).reduce((s, c) => s + c.spending, 0)
  const top = Math.max(1, ...shown.map((c) => c.spending), restAmt)
  return (
    <ul className="mn-cats">
      {shown.map((c) => {
        const d = compare && c.deltaPct !== null && c.prev >= 500 && Math.abs(c.deltaPct) >= 0.01 ? c.deltaPct : null
        return (
          <li key={c.category}>
            <span className="mn-cat-n">{capFirst(c.category)}</span>
            <span className="mn-cat-bar" aria-hidden="true"><i style={{ transform: `scaleX(${c.spending / top})` }} /></span>
            <span className="mn-cat-v">{czk(c.spending)}</span>
            <span className="mn-cat-s">{pct(c.share)}</span>
            {compare && <span className={`mn-cat-d${d !== null && Math.abs(d) >= 0.25 ? (d > 0 ? ' is-up' : ' is-down') : ''}`}>{d === null ? '' : `${d >= 0 ? '+' : '-'}${d > 3 ? '300%+' : pct(Math.abs(d))}`}</span>}
          </li>
        )
      })}
      {restAmt > 0 && (
        <li className="is-rest">
          <span className="mn-cat-n">Other</span>
          <span className="mn-cat-bar" aria-hidden="true"><i style={{ transform: `scaleX(${restAmt / top})` }} /></span>
          <span className="mn-cat-v">{czk(restAmt)}</span>
          <span className="mn-cat-s">{pct(a.cats.slice(max).reduce((s, c) => s + c.share, 0))}</span>
          {compare && <span className="mn-cat-d" />}
        </li>
      )}
    </ul>
  )
}

export function SpendingTab({ a, rows, days }: { a: Insights; rows: Row[]; days: number }) {
  if (a.cur.spending <= 0) return <section className="mn-card"><p className="mn-empty">No spending in this period.</p></section>
  const top = a.cats[0]
  const freqCat = frequentCategory(a, days)
  const hb = habits(rows, a, days)
  const cutSum = a.cuts.reduce((s, c) => s + c.monthly, 0)
  const change = a.prev.spending > 0 ? (a.cur.spending - a.prev.spending) / a.prev.spending : null
  return (
    <div className="mn-spend">
      <section className="mn-card mn-where">
        <Head title="Where it went"><span className="mn-fig">{czk(a.cur.spending)}</span></Head>
        <p className="mn-lead">
          {capFirst(top.category)} is the biggest: {czk(top.spending)}, {pct(top.share)} of spending.
          {change !== null && ` All spending is ${pct(Math.abs(change))} ${change >= 0 ? 'higher' : 'lower'} than the ${days} days before.`}
        </p>
        <CategoryBars a={a} />
      </section>

      <section className="mn-card">
        <Head title="Most often" />
        {freqCat && <p className="mn-lead">{freqCat}</p>}
        {a.frequent.length === 0 ? <p className="mn-empty">Nothing paid twice in this period.</p> : (
          <ol className="mn-rank">
            {a.frequent.slice(0, 6).map((m) => (
              <li key={m.name}><span className="mn-rank-n">{m.name}</span><span className="mn-rank-x">{m.n}x</span><span className="mn-amt">{czk(m.total)}</span></li>
            ))}
          </ol>
        )}
      </section>

      <section className="mn-card">
        <Head title="Habits" />
        <ul className="mn-lines">{hb.map((h) => <li key={h.id}>{h.text}</li>)}</ul>
      </section>

      <section className="mn-card">
        <Head title="Ways to save">{cutSum > 0 && <span className="mn-fig is-good">{czk(cutSum)}<small> a month</small></span>}</Head>
        {a.cuts.length === 0 ? <p className="mn-empty">Nothing stands out to cut in this period.</p> : (
          <ol className="mn-cuts">
            {a.cuts.map((c) => (
              <li key={c.id}>
                <div><b>{c.title}</b><p>{c.detail}</p></div>
                <span className="mn-amt">{czk(c.monthly)}<small>a month</small></span>
              </li>
            ))}
          </ol>
        )}
      </section>
    </div>
  )
}
