/* THE COUNTDOWNS VIEW of Habits & Goals (2026-12-15). One card per thing he counts down to, in the same card
   language as every habit and goal (white card, coloured icon chip, a grid of dots that wipes in), with the days
   left as the big number. The dots are one a week of the stretch. Tap a card to edit or delete; the tile at the end adds one. */
import { useEffect, useMemo, useState } from 'react'
import { useStore } from '../store'
import * as Icon from '../icons'
import { PALETTE, colorFor } from '../hkparts'
import type { Countdown } from '../types'
import { addDays, daysBetween, daysLeft, isDay, leftWords, pragueToday, percent } from './calc'
import { DatePick } from './DatePick'

export const WEEKS_PER_ROW = 26

const dayFmt = new Intl.DateTimeFormat('en-GB', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' })
const niceDay = (k: string) => dayFmt.format(new Date(`${k}T12:00:00Z`))

/** One dot a week of the stretch: weeks already gone are full, the week we are in is half, today's week is ringed. */
function weekDots(start: string, target: string, today: string) {
  const total = Math.max(1, daysBetween(start, target))
  const gone = Math.max(0, Math.min(total, daysBetween(start, today)))
  const n = Math.max(1, Math.ceil(total / 7))
  const done = gone >= total
  return Array.from({ length: n }, (_, i) => {
    const from = i * 7
    const cls = done || gone >= from + 7 ? 'f' : gone > from ? 'p t' : gone === from && gone < total ? 't' : ''
    return cls
  })
}

function Card({ c, i, today, onOpen }: { c: Countdown; i: number; today: string; onOpen: () => void }) {
  const pct = percent(c.start, c.target, today)
  const dots = weekDots(c.start, c.target, today)
  const d = daysLeft(c.target, today)
  const unit = d === 1 ? 'day' : 'days'
  return (
    <article className="hk-card cd-card" data-id={c.id} onClick={onOpen} style={{ ['--c' as string]: c.color ?? colorFor(c.id), ['--i' as string]: Math.min(i, 14) }}>
      <div className="hk-top">
        <span className="hk-ico"><Icon.Hourglass size={20} /></span>
        <button className="hk-name" onClick={onOpen} aria-label={`${c.title}, ${leftWords(c.target, today).toLowerCase()}, ${pct} percent. Edit`}>
          <span className="hk-title cd-title">{c.title}</span>
          <span className="hk-sub">Lands <b>{niceDay(c.target)}</b></span>
        </button>
        <span className="cd-days" aria-hidden="true">{d > 0 ? <><b>{d}</b><i>{unit}</i></> : <b className="is-word">{leftWords(c.target, today).toLowerCase()}</b>}</span>
      </div>
      <div className="hk-tiles is-goal cd-bar" style={{ gridTemplateColumns: `repeat(${WEEKS_PER_ROW}, 1fr)` }} role="progressbar" aria-label="Weeks gone" aria-valuemin={0} aria-valuemax={100} aria-valuenow={pct}>
        {dots.map((k, j) => <i key={j} className={k} />)}
      </div>
      <div className="cd-foot"><span className="cd-pct">{pct}%</span><span>gone since {niceDay(c.start)}</span></div>
    </article>
  )
}

function CountdownSheet({ c, onClose, onSaved }: { c: Countdown | null; onClose: () => void; onSaved: (text: string) => void }) {
  const { addCountdown, updateCountdown, deleteCountdown } = useStore()
  const today = pragueToday()
  const [title, setTitle] = useState(c?.title ?? '')
  const [start, setStart] = useState(c?.start ?? today)
  const [target, setTarget] = useState(c?.target ?? addDays(today, 30))
  const [color, setColor] = useState<string | undefined>(c?.color)
  const [pickOpen, setPickOpen] = useState<'start' | 'target' | null>(null)
  const problem = !title.trim() ? 'Give it a name.' : !isDay(start) || !isDay(target) ? 'Pick both days.' : target <= start ? 'The target day must come after the start day.' : ''
  useEffect(() => {
    const esc = (e: KeyboardEvent) => { if (e.key === 'Escape' && !pickOpen) onClose() }
    document.addEventListener('keydown', esc)
    return () => document.removeEventListener('keydown', esc)
  }, [onClose, pickOpen])
  const save = () => {
    if (problem) return
    const t = title.trim()
    if (c) updateCountdown(c.id, { title: t, start, target, color })
    else addCountdown({ title: t, start, target, ...(color ? { color } : {}) })
    onSaved(c ? `Saved ${t}` : `Added ${t}`)
  }
  return (
    <>
      <div className="hk-scrim" onClick={onClose} />
      <div className="hk-sheet cd-sheet" role="dialog" aria-modal="true" aria-label={c ? 'Edit countdown' : 'New countdown'}>
        <div className="hk-grab" />
        <div className="hk-stop"><button className="hk-round" aria-label="Close" onClick={onClose}><Icon.Close size={16} /></button><h3>{c ? 'Edit countdown' : 'New countdown'}</h3><span className="hk-spacer" /></div>
        <div className="hk-field"><label htmlFor="cd-title">Name</label><input id="cd-title" value={title} maxLength={60} onChange={(e) => setTitle(e.target.value)} placeholder="I'll buy a car" autoFocus /></div>
        <div className="cd-days2">
          <DatePick id="cd-start" label="Started" value={start} onChange={setStart} open={pickOpen === 'start'} onToggle={(o) => setPickOpen(o ? 'start' : null)} />
          <DatePick id="cd-target" label="Lands on" value={target} onChange={setTarget} open={pickOpen === 'target'} onToggle={(o) => setPickOpen(o ? 'target' : null)} />
        </div>
        <div className="hk-field"><label>Colour</label>
          <div className="hk-swatches">
            <button className="cd-auto" style={{ ['--c' as string]: colorFor(c?.id ?? 'new') }} aria-pressed={!color} aria-label="Automatic colour" onClick={() => setColor(undefined)} />
            {PALETTE.slice(0, 9).map((p) => <button key={p} style={{ ['--c' as string]: p }} aria-pressed={color === p} aria-label="Colour" onClick={() => setColor(p)} />)}
          </div>
        </div>
        {problem && title.trim() && <p className="hk-hint cd-problem" role="alert">{problem}</p>}
        <button className="hk-bigbtn" disabled={!!problem} onClick={save}>Save</button>
        {c && <button className="cd-delete" onClick={() => { deleteCountdown(c.id); onSaved('') }}><Icon.Close size={14} />Delete countdown</button>}
      </div>
    </>
  )
}

/** `newSignal` goes up by one each time the page's New button is pressed in this view. */
export function CountdownsView({ newSignal, say, onSheet }: { newSignal: number; say: (text: string) => void; onSheet?: () => void }) {
  const { countdowns } = useStore()
  const today = pragueToday()
  const [sheet, setSheet] = useState<{ id: string | null } | null>(null)
  useEffect(() => { if (newSignal > 0) setSheet({ id: null }) }, [newSignal])
  /* A toast from the last save must not sit on top of the Save button of the next sheet. */
  useEffect(() => { if (sheet) onSheet?.() }, [sheet]) // eslint-disable-line react-hooks/exhaustive-deps
  const sorted = useMemo(() => [...countdowns].sort((a, b) => a.target.localeCompare(b.target) || a.createdAt - b.createdAt), [countdowns])
  const open = sheet?.id ? countdowns.find((c) => c.id === sheet.id) ?? null : null
  return (
    <section className="cd-room" aria-label="Countdowns">
      <div className="hk-anim">
        <div className="hk-cards cd-grid">
          {sorted.map((c, i) => <Card key={c.id} c={c} i={i} today={today} onOpen={() => setSheet({ id: c.id })} />)}
          <button className="cd-add" style={{ ['--i' as string]: Math.min(sorted.length, 14) }} onClick={() => setSheet({ id: null })}><Icon.Plus size={22} /><span>New countdown</span></button>
        </div>
      </div>
      {sheet && (sheet.id === null || open) && <CountdownSheet key={sheet.id ?? 'new'} c={open} onClose={() => setSheet(null)} onSaved={(t) => { setSheet(null); say(t) }} />}
    </section>
  )
}
