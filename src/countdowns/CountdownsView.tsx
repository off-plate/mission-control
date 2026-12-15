/* THE COUNTDOWNS VIEW of Habits & Goals (2026-12-15, his ask, from his phone-widget screenshot): one dark
   terminal card per thing he is counting down to, ">_ LOADING 78%", the title, "75 DAYS" and a segmented bar
   that fills as the days go. Tap a card to edit it or delete it; the tile at the end adds one.
   The fonts and colours are local to .cd-card; nothing here leaks onto another page. */
import { useEffect, useMemo, useState } from 'react'
import { useStore } from '../store'
import * as Icon from '../icons'
import { PALETTE } from '../hkparts'
import type { Countdown } from '../types'
import { addDays, isDay, leftWords, litSegments, pragueToday, percent } from './calc'
import { DatePick } from './DatePick'

export const SEGMENTS = 20

function Card({ c, today, onOpen }: { c: Countdown; today: string; onOpen: () => void }) {
  const pct = percent(c.start, c.target, today)
  const lit = litSegments(pct, SEGMENTS)
  return (
    <button className="cd-card" data-id={c.id} style={c.color ? { ['--cd' as string]: c.color } : undefined} onClick={onOpen} aria-label={`${c.title}, ${leftWords(c.target, today).toLowerCase()}, ${pct} percent. Edit`}>
      <span className="cd-top"><span>{'>_ LOADING'}</span><span className="cd-pct">{pct}%</span></span>
      <span className="cd-title">{c.title}</span>
      <span className="cd-days">{leftWords(c.target, today)}</span>
      <span className="cd-bar" role="progressbar" aria-valuemin={0} aria-valuemax={100} aria-valuenow={pct}>
        {Array.from({ length: SEGMENTS }, (_, i) => <i key={i} className={i < lit ? 'on' : ''} />)}
      </span>
    </button>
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
            <button className="cd-green" style={{ ['--c' as string]: '#5BF26A' }} aria-pressed={!color} aria-label="Terminal green" onClick={() => setColor(undefined)} />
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
      <div className="cd-grid">
        {sorted.map((c) => <Card key={c.id} c={c} today={today} onOpen={() => setSheet({ id: c.id })} />)}
        <button className="cd-add" onClick={() => setSheet({ id: null })}><Icon.Plus size={22} /><span>New countdown</span></button>
      </div>
      {sheet && (sheet.id === null || open) && <CountdownSheet key={sheet.id ?? 'new'} c={open} onClose={() => setSheet(null)} onSaved={(t) => { setSheet(null); say(t) }} />}
    </section>
  )
}
