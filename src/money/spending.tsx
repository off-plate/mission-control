/* Spending, the second tab. His correction (2026-12-03): no transaction list, only what the statement
   says about him: where the money went, what he pays most often, his habits and where to save. Every line
   is worked out from the rows of the chosen period (revolutinsights.ts, calc.ts), never a generic tip. */
import { czk, type Insights, type Row } from '../revolutinsights'
import { capFirst, frequentCategory, habits } from './calc'
import { Head } from './parts'
import { useMemo } from 'react'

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

const PAL = ['#232B45', '#F08A3C', '#2FA89A', '#8B6FD6', '#E5604D', '#E6B83A', '#4C8DF0', '#8FBF4D', '#B9B6AE']
const WD_ORDER = [1, 2, 3, 4, 5, 6, 0]

function Donut({ a }: { a: Insights }) {
  const cats = a.cats.filter((c) => c.spending > 0)
  const top = cats.slice(0, 7)
  const rest = cats.slice(7).reduce((n, c) => n + c.spending, 0)
  const parts = [...top.map((c, i) => ({ k: c.category, v: c.spending, c: PAL[i] })), ...(rest > 0 ? [{ k: 'other', v: rest, c: PAL[8] }] : [])]
  const total = parts.reduce((n, p) => n + p.v, 0) || 1
  const R = 70, C = 2 * Math.PI * R
  let off = 0
  return (
    <div className="mn-donut-row">
      <svg className="mn-donut" viewBox="0 0 180 180" role="img" aria-label="Spending by category">
        <circle cx="90" cy="90" r={R} fill="none" stroke="var(--mn-track)" strokeWidth="26" />
        {parts.map((p) => {
          const len = (p.v / total) * C
          const el = <circle key={p.k} className="mn-arc" cx="90" cy="90" r={R} fill="none" stroke={p.c} strokeWidth="26" strokeDasharray={`${Math.max(len - 2, 0.5)} ${C}`} strokeDashoffset={-off} transform="rotate(-90 90 90)" style={{ ['--len' as string]: len }} />
          off += len
          return el
        })}
        <text x="90" y="86" textAnchor="middle" className="mn-donut-big">{pct(parts[0].v / total)}</text>
        <text x="90" y="106" textAnchor="middle" className="mn-donut-sm">{capFirst(parts[0].k)}</text>
      </svg>
      <ul className="mn-legend">
        {parts.map((p) => (
          <li key={p.k}><i style={{ background: p.c }} /><span>{capFirst(p.k)}</span><b>{czk(p.v)}</b><em>{pct(p.v / total)}</em></li>
        ))}
      </ul>
    </div>
  )
}

function DailyChart({ rows, a }: { rows: Row[]; a: Insights }) {
  const bars = useMemo(() => {
    const by = new Map<string, number>()
    for (const r of rows) if (r.day >= a.from && r.day <= a.to && !r.internal && r.amount < 0 && r.category !== 'investing') by.set(r.day, (by.get(r.day) ?? 0) - r.amount)
    const out: { d: string; v: number }[] = []
    const t = new Date(a.from + 'T00:00:00'); const end = new Date(a.to + 'T00:00:00')
    for (; t <= end; t.setDate(t.getDate() + 1)) { const d = t.toISOString().slice(0, 10); out.push({ d, v: by.get(d) ?? 0 }) }
    return out
  }, [rows, a.from, a.to])
  const max = Math.max(1, ...bars.map((b) => b.v))
  const avg = bars.reduce((n, b) => n + b.v, 0) / Math.max(1, bars.length)
  const W = 720, H = 130, bw = W / bars.length
  return (
    <div className="mn-daily">
      <svg viewBox={`0 0 ${W} ${H + 18}`} preserveAspectRatio="none" role="img" aria-label="Spending per day">
        {bars.map((b, i) => <rect key={b.d} className="mn-dbar" x={i * bw + bw * 0.12} width={bw * 0.76} y={H - (b.v / max) * H} height={Math.max(b.v > 0 ? 2 : 0, (b.v / max) * H)} rx="2" fill={b.v > avg * 2 ? '#E5604D' : '#F08A3C'} style={{ animationDelay: `${Math.min(i * 12, 420)}ms` }}><title>{b.d}: {czk(b.v)}</title></rect>)}
        <line x1="0" x2={W} y1={H - (avg / max) * H} y2={H - (avg / max) * H} stroke="#232B45" strokeWidth="1.2" strokeDasharray="5 5" vectorEffect="non-scaling-stroke" />
      </svg>
      <div className="mn-daily-k"><span>{new Date(a.from + 'T00:00:00').toLocaleDateString('en-GB', { day: 'numeric', month: 'short' })}</span><span className="mn-avgtag">dashed line: {czk(avg)} a day</span><span>{new Date(a.to + 'T00:00:00').toLocaleDateString('en-GB', { day: 'numeric', month: 'short' })}</span></div>
    </div>
  )
}

function Bars({ items, hi }: { items: { l: string; v: number }[]; hi?: number }) {
  const max = Math.max(1, ...items.map((x) => x.v))
  return (
    <div className="mn-vbars">
      {items.map((x, i) => (
        <div key={x.l} className="mn-vbar" title={czk(x.v)}>
          <span className="mn-vbar-col"><i className={i === hi ? 'is-hi' : ''} style={{ height: `${Math.max(3, (x.v / max) * 100)}%`, animationDelay: `${i * 40}ms` }} /></span>
          <span className="mn-vbar-l">{x.l}</span>
        </div>
      ))}
    </div>
  )
}

export function SpendingTab({ a, rows, days }: { a: Insights; rows: Row[]; days: number }) {
  if (a.cur.spending <= 0) return <section className="mn-card"><p className="mn-empty">No spending in this period.</p></section>
  const top = a.cats[0]
  const freqCat = frequentCategory(a, days)
  const hb = habits(rows, a, days)
  const cutSum = a.cuts.reduce((s, c) => s + c.monthly, 0)
  const change = a.prev.spending > 0 ? (a.cur.spending - a.prev.spending) / a.prev.spending : null
  const wd = WD_ORDER.map((d) => a.pattern.weekday.find((w) => w.name.toLowerCase().startsWith(['sun', 'mon', 'tue', 'wed', 'thu', 'fri', 'sat'][d])) ?? a.pattern.weekday[d]).filter(Boolean)
  const wdMax = wd.reduce((m, w, i, arr) => (w.spending > arr[m].spending ? i : m), 0)
  const hours = a.pattern.hours.map((v, h) => ({ l: h % 6 === 0 ? String(h) : '', v }))
  const hMax = a.pattern.hours.reduce((m, v, i, arr) => (v > arr[m] ? i : m), 0)
  const mTop = Math.max(1, ...a.frequent.slice(0, 6).map((m) => m.total))
  const cuts = a.cuts.slice(0, 8)
  return (
    <div className="mn-spend">
      <section className="mn-card mn-hero">
        <div className="mn-hero-top">
          <div>
            <span className="mn-eyebrow">Spent in {days === 30 ? '30 days' : days === 90 ? '3 months' : days === 182 ? '6 months' : '12 months'}</span>
            <div className="mn-hero-fig">{czk(a.cur.spending)}</div>
          </div>
          {change !== null && <span className={`mn-chip ${change > 0 ? 'is-up' : 'is-down'}`}>{change > 0 ? 'Up' : 'Down'} {pct(Math.abs(change))} on the period before</span>}
          <span className="mn-chip is-plain">{czk(a.cur.avgDaily)} a day</span>
        </div>
        <p className="mn-lead">{capFirst(top.category)} is the biggest, {czk(top.spending)}.</p>
        <Donut a={a} />
        <DailyChart rows={rows} a={a} />
      </section>

      <section className="mn-card">
        <Head title="When you spend" />
        <Bars items={wd.map((w) => ({ l: w.name.slice(0, 3), v: w.spending }))} hi={wdMax} />
        <p className="mn-lead">{wd[wdMax]?.name}s are the heaviest, {czk(wd[wdMax]?.spending ?? 0)}.</p>
        <Bars items={hours} hi={hMax} />
        <p className="mn-lead is-dim">Busiest hour: {String(hMax).padStart(2, '0')}:00 to {String((hMax + 1) % 24).padStart(2, '0')}:00.</p>
      </section>

      <section className="mn-card">
        <Head title="Most often" />
        {freqCat && <p className="mn-lead">{freqCat}</p>}
        {a.frequent.length === 0 ? <p className="mn-empty">Nothing paid twice in this period.</p> : (
          <div className="mn-tiles">
            {a.frequent.slice(0, 6).map((m, i) => (
              <div key={m.name} className="mn-tile">
                <b className="mn-tile-n" style={{ color: PAL[i % 8 === 0 ? 1 : i % 8] }}>{m.n}<small>x</small></b>
                <span className="mn-tile-name">{m.name}</span>
                <span className="mn-tile-amt">{czk(m.total)}</span>
                <span className="mn-tile-bar"><i style={{ transform: `scaleX(${m.total / mTop})`, background: PAL[i % 8 === 0 ? 1 : i % 8] }} /></span>
              </div>
            ))}
          </div>
        )}
      </section>

      <section className="mn-card">
        <Head title="Habits" />
        <ul className="mn-lines">{hb.map((h) => <li key={h.id}>{h.text}</li>)}</ul>
      </section>

      <section className="mn-card mn-saving">
        <Head title="Ways to save">{cutSum > 0 && <span className="mn-fig is-good">{czk(cutSum)}<small> a month</small></span>}</Head>
        {cuts.length === 0 ? <p className="mn-empty">Nothing stands out to cut in this period.</p> : (
          <>
            <div className="mn-stack" aria-hidden="true">{cuts.map((c, i) => <i key={c.id} style={{ flex: c.monthly, background: PAL[i % 8] }} title={`${c.title}: ${czk(c.monthly)}`} />)}</div>
            <ol className="mn-cuts mn-cutcards">
              {cuts.map((c, i) => (
                <li key={c.id} style={{ ['--c' as string]: PAL[i % 8] }}>
                  <div><b>{c.title}</b><p>{c.detail}</p></div>
                  <span className="mn-amt">{czk(c.monthly)}<small>a month</small></span>
                  <span className="mn-cut-bar"><i style={{ transform: `scaleX(${c.monthly / Math.max(1, cuts[0].monthly)})` }} /></span>
                </li>
              ))}
            </ol>
          </>
        )}
      </section>
    </div>
  )
}
