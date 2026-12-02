/* Charts for the finance page. Plain SVG and CSS, no library. The hatched fill is the one signature
   from the reference (lime, orange): a flat colour with fine diagonal lines laid over it.
   Colour is local to `.fh` (revolut.css), never the app's accent tokens. */
import { useId, useState } from 'react'
import { czk, type CategoryRow, type Month } from '../revolutinsights'

const monthShort = (m: string) => new Date(m + '-01T12:00:00Z').toLocaleDateString('en-GB', { month: 'short', timeZone: 'UTC' })
const monthLong = (m: string) => new Date(m + '-01T12:00:00Z').toLocaleDateString('en-GB', { month: 'long', year: 'numeric', timeZone: 'UTC' })

/** Income rises from the zero line in lime, spending falls below it in orange. Hover or focus a month for its numbers. */
export function MonthChart({ months }: { months: Month[] }) {
  const [on, setOn] = useState<number | null>(null)
  const maxUp = Math.max(1, ...months.map((m) => m.income))
  const maxDown = Math.max(1, ...months.map((m) => m.spending + m.invested))
  const total = maxUp + maxDown
  const upShare = (maxUp / total) * 100
  const sel = on === null ? null : months[on]
  return (
    <div className="fh-mc">
      <div className="fh-mc-plot" style={{ ['--up' as string]: `${upShare}%` }} onMouseLeave={() => setOn(null)}>
        <div className="fh-mc-zero" aria-hidden="true" />
        {months.map((m, i) => (
          <button key={m.month} type="button" className={`fh-mc-col${on === i ? ' is-on' : ''}`} onMouseEnter={() => setOn(i)} onFocus={() => setOn(i)} onBlur={() => setOn(null)}
            aria-label={`${monthLong(m.month)}: income ${czk(m.income)}, spending ${czk(m.spending)}, net ${czk(m.net, true)}`}>
            <span className="fh-mc-up"><i className="fh-hatch-lime" style={{ height: `${(m.income / maxUp) * 100}%` }} /></span>
            <span className="fh-mc-down"><i className="fh-hatch-orange" style={{ height: `${((m.spending + m.invested) / maxDown) * 100}%` }} /></span>
          </button>
        ))}
        {sel && on !== null && (
          <div className="fh-tip" style={{ left: `clamp(88px, ${((on + 0.5) / months.length) * 100}%, calc(100% - 88px))` }} role="status">
            <b>{monthLong(sel.month)}</b>
            <span><i className="fh-dot-lime" />Income<em>{czk(sel.income)}</em></span>
            <span><i className="fh-dot-orange" />Spending<em>{czk(sel.spending)}</em></span>
            {sel.invested > 0 && <span><i className="fh-dot-yellow" />Invested<em>{czk(sel.invested)}</em></span>}
            <span>After investing<em>{czk(sel.net, true)}</em></span>
          </div>
        )}
      </div>
      <div className="fh-mc-labels" aria-hidden="true">{months.map((m) => <span key={m.month}>{monthShort(m.month)}</span>)}</div>
    </div>
  )
}

/** A half ring made of segments, filled up to `pct` (0 to 1). */
export function Gauge({ pct, label, caption }: { pct: number; label: string; caption: string }) {
  const id = useId().replace(/:/g, '')
  const N = 14, GAP = 2.2, CX = 120, CY = 120, RO = 110, RI = 74
  const p = Math.max(0, Math.min(1, pct))
  const rad = (deg: number) => (deg * Math.PI) / 180
  const pt = (r: number, deg: number) => `${(CX + r * Math.cos(rad(deg))).toFixed(2)} ${(CY - r * Math.sin(rad(deg))).toFixed(2)}`
  const segs = Array.from({ length: N }, (_, i) => {
    const a0 = 180 - (i * 180) / N - (i === 0 ? 0 : GAP / 2), a1 = 180 - ((i + 1) * 180) / N + (i === N - 1 ? 0 : GAP / 2)
    const d = `M${pt(RO, a0)} A${RO} ${RO} 0 0 1 ${pt(RO, a1)} L${pt(RI, a1)} A${RI} ${RI} 0 0 0 ${pt(RI, a0)} Z`
    return { d, on: (i + 0.5) / N <= p }
  })
  return (
    <div className="fh-gauge">
      <svg viewBox="0 0 240 128" role="img" aria-label={`${label}: ${Math.round(p * 100)}%`}>
        <defs>
          <pattern id={id} width="6" height="6" patternUnits="userSpaceOnUse" patternTransform="rotate(45)">
            <rect width="6" height="6" fill="var(--fh-lime)" /><rect width="2" height="6" fill="var(--fh-lime-line)" />
          </pattern>
        </defs>
        {segs.map((s, i) => <path key={i} d={s.d} fill={s.on ? `url(#${id})` : 'var(--fh-track)'} />)}
      </svg>
      <div className="fh-gauge-c"><b>{Math.round(p * 100)}%</b><span>{caption}</span></div>
    </div>
  )
}

/** One bar split by category share, darkest olive for the biggest down to pale lime, then grey for the rest. */
export const RAMP = ['#4F7A1E', '#6B9A2A', '#8DC63F', '#B4D95F', '#D3E88F', '#E9F05C']
export function ShareBar({ cats, total }: { cats: CategoryRow[]; total: number }) {
  const shown = cats.slice(0, RAMP.length)
  const rest = Math.max(0, total - shown.reduce((s, c) => s + c.spending, 0))
  return (
    <div className="fh-share" role="img" aria-label={shown.map((c) => `${c.category} ${Math.round(c.share * 100)}%`).join(', ')}>
      {shown.map((c, i) => <i key={c.category} style={{ flexGrow: c.spending, background: RAMP[i] }} title={`${c.category} ${czk(c.spending)}`} />)}
      {rest > 0 && <i style={{ flexGrow: rest, background: 'var(--fh-track)' }} title={`Other ${czk(rest)}`} />}
    </div>
  )
}

/** Horizontal progress bar. `tone` picks lime (money kept) or orange (money owed). */
export function Meter({ value, tone = 'lime', label }: { value: number; tone?: 'lime' | 'orange'; label: string }) {
  const v = Math.max(0, Math.min(1, value))
  return (
    <span className="fh-meter" role="img" aria-label={`${label}: ${Math.round(v * 100)}%`}>
      <i className={tone === 'lime' ? 'fh-hatch-lime' : 'fh-hatch-orange'} style={{ width: `${v * 100}%` }} />
    </span>
  )
}
