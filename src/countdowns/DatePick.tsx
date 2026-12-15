/* A day picker built in the page: a field that shows the chosen day and opens a month grid right under it.
   No browser date popup (it looks different on Mac and Windows). Escape and a click outside close it.
   Value is YYYY-MM-DD. The parent owns which picker is open, so two are never open at once. */
import { useEffect, useRef, useState } from 'react'
import * as Icon from '../icons'
import { addDays, firstWeekday, isDay, monthLength, pragueToday } from './calc'

const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December']
const WEEK = ['Mo', 'Tu', 'We', 'Th', 'Fr', 'Sa', 'Su']
const pad = (n: number) => String(n).padStart(2, '0')
export const prettyDay = (k: string): string => isDay(k) ? `${Number(k.slice(8))} ${MONTHS[Number(k.slice(5, 7)) - 1].slice(0, 3)} ${k.slice(0, 4)}` : 'Pick a day'

export function DatePick({ id, label, value, onChange, open, onToggle }: {
  id: string; label: string; value: string; onChange: (k: string) => void; open: boolean; onToggle: (open: boolean) => void
}) {
  const today = pragueToday()
  const base = isDay(value) ? value : today
  const [y, setY] = useState(Number(base.slice(0, 4)))
  const [m, setM] = useState(Number(base.slice(5, 7)))
  const box = useRef<HTMLDivElement>(null)
  /* Opening always lands on the month of the chosen day. */
  useEffect(() => { if (open) { setY(Number(base.slice(0, 4))); setM(Number(base.slice(5, 7))) } }, [open]) // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    if (!open) return
    const out = (e: PointerEvent) => { if (box.current && !box.current.contains(e.target as Node)) onToggle(false) }
    const esc = (e: KeyboardEvent) => { if (e.key === 'Escape') { e.stopPropagation(); onToggle(false) } }
    document.addEventListener('pointerdown', out)
    document.addEventListener('keydown', esc, true)
    return () => { document.removeEventListener('pointerdown', out); document.removeEventListener('keydown', esc, true) }
  }, [open, onToggle])
  const step = (dm: number) => { const t = y * 12 + (m - 1) + dm; setY(Math.floor(t / 12)); setM((t % 12) + 1) }
  const lead = firstWeekday(y, m), len = monthLength(y, m)
  return (
    <div className="cd-pick" ref={box}>
      <label htmlFor={id}>{label}</label>
      <button id={id} type="button" className="cd-pickbtn" aria-haspopup="dialog" aria-expanded={open} onClick={() => onToggle(!open)}>{prettyDay(value)}</button>
      {open && (
        <div className="cd-cal" role="dialog" aria-label={`${label}, choose a day`}>
          <div className="cd-calhead">
            <button type="button" className="hk-round is-sm" aria-label="Previous month" onClick={() => step(-1)}><Icon.ChevronLeft size={16} /></button>
            <b>{MONTHS[m - 1]}</b>
            <button type="button" className="hk-round is-sm" aria-label="Next month" onClick={() => step(1)}><Icon.ChevronRight size={16} /></button>
            <span className="cd-sp" />
            <button type="button" className="hk-round is-sm" aria-label="Previous year" onClick={() => setY(y - 1)}><Icon.ChevronLeft size={16} /></button>
            <b>{y}</b>
            <button type="button" className="hk-round is-sm" aria-label="Next year" onClick={() => setY(y + 1)}><Icon.ChevronRight size={16} /></button>
          </div>
          <div className="cd-calgrid" role="grid">
            {WEEK.map((w) => <span key={w} className="cd-wd">{w}</span>)}
            {Array.from({ length: lead }, (_, i) => <i key={`x${i}`} />)}
            {Array.from({ length: len }, (_, i) => {
              const k = `${y}-${pad(m)}-${pad(i + 1)}`
              return <button key={k} type="button" data-day={k} aria-pressed={k === value} className={k === today ? 'is-today' : ''} onClick={() => { onChange(k); onToggle(false) }}>{i + 1}</button>
            })}
          </div>
          <button type="button" className="cd-calnow" onClick={() => { onChange(today); onToggle(false) }}>Today</button>
          <button type="button" className="cd-calnow" onClick={() => { onChange(addDays(isDay(value) ? value : today, 30)); onToggle(false) }}>+30 days</button>
        </div>
      )}
    </div>
  )
}
