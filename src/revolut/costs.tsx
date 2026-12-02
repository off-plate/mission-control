/* Cost analysis: where the money goes, what he pays most often, and the biggest single payments. */
import { czk, type Insights } from '../revolutinsights'
import { RAMP, ShareBar } from './charts'
import { Card, Empty, Stat, pctText, shortDay } from './parts'

const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1)

export function CategoryLegend({ cats, max = 6 }: { cats: Insights['cats']; max?: number }) {
  const shown = cats.slice(0, max)
  const rest = cats.slice(max)
  const restShare = rest.reduce((s, c) => s + c.share, 0)
  return (
    <ul className="fh-legend">
      {shown.map((c, i) => (
        <li key={c.category}><i style={{ background: RAMP[i] }} /><span>{cap(c.category)}</span><b>{Math.round(c.share * 100)}%</b></li>
      ))}
      {rest.length > 0 && <li><i style={{ background: 'var(--fh-track)' }} /><span>Other</span><b>{Math.round(restShare * 100)}%</b></li>}
    </ul>
  )
}

/** Most often paid: how many times and what it added up to. */
export function FrequentList({ items, max = 5 }: { items: Insights['frequent']; max?: number }) {
  if (!items.length) return <Empty>Nothing paid twice in this period.</Empty>
  return (
    <ol className="fh-rank">
      {items.slice(0, max).map((m) => (
        <li key={m.name}><span className="fh-rank-n">{m.name}</span><b>{m.n}x</b><span className="fh-rank-v">{czk(m.total)}</span></li>
      ))}
    </ol>
  )
}

export function TopList({ items, max = 5 }: { items: Insights['biggest']; max?: number }) {
  if (!items.length) return <Empty>Nothing in this period.</Empty>
  return (
    <ol className="fh-rank">
      {items.slice(0, max).map((b, i) => (
        <li key={i}><span className="fh-rank-n">{b.description}<small>{shortDay(b.day)}, {b.category}</small></span><span className="fh-rank-v">{czk(b.amount)}</span></li>
      ))}
    </ol>
  )
}

function Bars({ values, labels, unit }: { values: number[]; labels: string[]; unit: string }) {
  const max = Math.max(1, ...values)
  return (
    <div className="fh-bars" role="img" aria-label={labels.map((l, i) => `${l} ${czk(values[i])}`).join(', ')}>
      {values.map((v, i) => (
        <div key={i} title={`${labels[i]}: ${czk(v)} ${unit}`}>
          <span><i className="fh-hatch-orange" style={{ height: v <= 0 ? '0' : `${Math.max(3, (v / max) * 100)}%` }} /></span>
          <em>{labels[i]}</em>
        </div>
      ))}
    </div>
  )
}

export function CostTab({ a, days }: { a: Insights; days: number }) {
  const hours = a.pattern.hours
  const spending = a.cur.spending
  return (
    <div className="fh-split">
      <div className="fh-col">
        <div className="fh-stats">
          <Card><Stat label="Spending" value={czk(spending)} delta={{ cur: spending, prev: a.prev.spending, goodWhen: 'down' }} /></Card>
          <Card><Stat label="Per day" value={czk(a.cur.avgDaily)} delta={{ cur: a.cur.avgDaily, prev: a.prev.avgDaily, goodWhen: 'down' }} /></Card>
          {days !== 30 && <Card><Stat label="Per month at this pace" value={czk((spending * 30) / Math.max(days, 1))} /></Card>}
        </div>

        <Card title="Where the money goes">
          {a.cats.length === 0 ? <Empty>No spending in this period.</Empty> : (
            <>
              <ShareBar cats={a.cats} total={spending} />
              <ul className="fh-cats">
                {a.cats.slice(0, 12).map((c, i) => {
                  const showDelta = c.deltaPct !== null && c.prev >= 500
                  const big = showDelta && Math.abs(c.deltaPct as number) >= 0.25
                  return (
                    <li key={c.category}>
                      <i style={{ background: i < RAMP.length ? RAMP[i] : 'var(--fh-track)' }} />
                      <span className="fh-cat-n">{cap(c.category)}</span>
                      <span className="fh-cat-v">{czk(c.spending)}</span>
                      <span className="fh-cat-s">{Math.round(c.share * 100)}%</span>
                      <span className={`fh-cat-d${big ? ((c.deltaPct as number) > 0 ? ' is-bad' : ' is-good') : ''}`}>{showDelta ? ((c.deltaPct as number) > 3 ? '300%+' : pctText(c.deltaPct as number)) : ''}</span>
                    </li>
                  )
                })}
              </ul>
            </>
          )}
        </Card>

        <div className="fh-grid2">
          <Card title="By weekday"><Bars values={a.pattern.weekday.map((w) => w.spending)} labels={a.pattern.weekday.map((w) => w.name.slice(0, 3))} unit="spent" /></Card>
          <Card title="By hour of the day">
            <Bars values={hours} labels={hours.map((_, i) => (i % 6 === 0 ? String(i) : ''))} unit="spent" />
            <p className="fh-foot">{a.pattern.nightDays ? `${a.pattern.nightDays} ${a.pattern.nightDays === 1 ? 'day' : 'days'} with spending between midnight and 5 am (${czk(a.pattern.nightSpending)}).` : 'No spending between midnight and 5 am.'}</p>
          </Card>
        </div>
      </div>

      <aside className="fh-col">
        <Card title="Most often paid"><FrequentList items={a.frequent} max={10} /></Card>
        <Card title="Biggest payments"><TopList items={a.biggest} max={10} /></Card>
      </aside>
    </div>
  )
}
