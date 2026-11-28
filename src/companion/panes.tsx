/* The five companion panes. Each is a short, working version of its page, built on the same store
   functions the page uses (never a second copy of the data), so what you do here is what the page shows. */
import { useState } from 'react'
import { useStore } from '../store'
import * as Icon from '../icons'
import { AssistantPanel } from '../assistantdock'
import { DEFAULT_LIST_ID, fromLocalStamp } from '../store/reminders'
import { nextHour, freeSpot } from '../capture'
import { ideaBg } from '../ideasdock'
import { spaceFolderId, dueOn, type PageId } from '../types'

const dayStart = (d: Date) => new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime()
const DAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat']

function whenLabel(stamp: string, now: Date): string {
  const d = fromLocalStamp(stamp)
  const n = Math.round((dayStart(d) - dayStart(now)) / 864e5)
  const t = `${d.getHours()}:${String(d.getMinutes()).padStart(2, '0')}`
  if (n === 0) return t
  if (n === -1) return `Yesterday ${t}`
  if (n < -1) return `${-n} days ago`
  if (n === 1) return `Tomorrow ${t}`
  return `${DAYS[d.getDay()]} ${t}`
}

function AddField({ placeholder, onAdd }: { placeholder: string; onAdd: (v: string) => void }) {
  const [v, setV] = useState('')
  return (
    <form className="cp-add" onSubmit={(e) => { e.preventDefault(); const t = v.trim(); if (t) { onAdd(t); setV('') } }}>
      <Icon.Plus size={15} />
      <input value={v} onChange={(e) => setV(e.target.value)} placeholder={placeholder} aria-label={placeholder} autoComplete="off" />
    </form>
  )
}

export function RemindersPane() {
  const { reminders, toggleReminder, addReminder } = useStore()
  const now = new Date()
  const open = reminders.filter((r) => !r.doneAt)
  const byTime = (a: { remindAt?: string }, b: { remindAt?: string }) => (a.remindAt ?? '').localeCompare(b.remindAt ?? '')
  const due = open.filter((r) => r.remindAt && dayStart(fromLocalStamp(r.remindAt)) <= dayStart(now)).sort(byTime)
  const later = open.filter((r) => r.remindAt && !due.includes(r)).sort(byTime).slice(0, 8)
  const anytime = open.filter((r) => !r.remindAt).slice(0, 8)
  const row = (r: (typeof open)[number]) => (
    <li key={r.id} className="cp-row">
      <button className="cp-check" onClick={() => toggleReminder(r.id)} aria-label={`Done: ${r.title}`} />
      <span className="cp-main"><b>{r.title}</b>{r.remindAt && <small>{whenLabel(r.remindAt, now)}</small>}</span>
    </li>
  )
  return (
    <>
      <AddField placeholder="Remind me to" onAdd={(title) => addReminder({ title, listId: DEFAULT_LIST_ID, remindAt: nextHour(new Date()) })} />
      {!open.length && <p className="cp-empty">No reminders.</p>}
      {due.length > 0 && <><h3 className="cp-h">Due<span>{due.length}</span></h3><ul className="cp-list">{due.map(row)}</ul></>}
      {later.length > 0 && <><h3 className="cp-h">Later</h3><ul className="cp-list">{later.map(row)}</ul></>}
      {anytime.length > 0 && <><h3 className="cp-h">No time</h3><ul className="cp-list">{anytime.map(row)}</ul></>}
    </>
  )
}

export function NotesPane({ setPage }: { setPage: (p: PageId) => void }) {
  const { notes, space, addNote, openNote } = useStore()
  const [q, setQ] = useState('')
  const needle = q.trim().toLowerCase()
  const list = notes.filter((n) => !n.done && (!needle || `${n.title} ${n.body}`.toLowerCase().includes(needle))).sort((a, b) => b.updatedAt - a.updatedAt).slice(0, 40)
  const open = (id: string) => { openNote(id); setPage('notes') }
  return (
    <>
      <div className="cp-bar">
        <input className="cp-search" value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search notes" aria-label="Search notes" />
        <button className="btn btn-ghost btn-sq cp-new" onClick={() => open(addNote(spaceFolderId(space)))} aria-label="New note" title="New note"><Icon.Plus size={16} /></button>
      </div>
      {!list.length && <p className="cp-empty">{needle ? 'Nothing matches.' : 'No notes yet.'}</p>}
      <ul className="cp-list">
        {list.map((n) => (
          <li key={n.id}><button className="cp-note" onClick={() => open(n.id)}><b>{n.title || 'Untitled'}</b><small>{n.when}</small></button></li>
        ))}
      </ul>
    </>
  )
}

export function IdeasPane() {
  const { ideaBoard, addIdeaCard, updateIdeaCard } = useStore()
  const open = ideaBoard.filter((c) => !c.doneAt).sort((a, b) => b.createdAt - a.createdAt)
  return (
    <>
      <AddField placeholder="Park an idea" onAdd={(title) => { const { x, y } = freeSpot(ideaBoard); addIdeaCard({ title, x, y }) }} />
      {!open.length && <p className="cp-empty">Nothing parked.</p>}
      <ul className="cp-list">
        {open.slice(0, 60).map((c) => (
          <li key={c.id} className="cp-row">
            <button className="cp-check" onClick={() => updateIdeaCard(c.id, { done: true })} aria-label={`Done: ${c.title}`} />
            <i className="cp-dot" style={{ background: ideaBg(c.color) }} aria-hidden="true" />
            <span className="cp-main"><b>{c.title}</b></span>
          </li>
        ))}
      </ul>
    </>
  )
}

export function HabitsPane({ setPage }: { setPage: (p: PageId) => void }) {
  const { habits, habitLog, view, todayIndex, toggleHabitDay } = useStore()
  const mine = habits.filter((h) => !h.archivedAt && (view === 'all' || h.space === view) && dueOn(h, todayIndex, habitLog))
  const plain = mine.filter((h) => !h.folderId && !h.measure && !h.auto && h.kind !== 'break')
  const rest = mine.length - plain.length
  const kept = plain.filter((h) => h.days[todayIndex]).length
  return (
    <>
      <h3 className="cp-h first">Today<span>{kept} of {plain.length}</span></h3>
      {!plain.length && <p className="cp-empty">No plain habits due today.</p>}
      <ul className="cp-list">
        {plain.map((h) => (
          <li key={h.id} className="cp-row">
            <button className={`cp-check${h.days[todayIndex] ? ' is-on' : ''}`} onClick={() => toggleHabitDay(h.id, todayIndex)} aria-pressed={!!h.days[todayIndex]} aria-label={`${h.name}, ${h.days[todayIndex] ? 'done' : 'not done'}`}>
              {h.days[todayIndex] && <Icon.Check size={13} />}
            </button>
            <span className="cp-main"><b>{h.name}</b></span>
          </li>
        ))}
      </ul>
      {rest > 0 && <button className="cp-more" onClick={() => setPage('habits')}>{rest} more in Habits &amp; Goals, with amounts and routines</button>}
    </>
  )
}

export function JarvisPane({ setPage }: { setPage: (p: PageId) => void }) {
  return <div className="cp-jarvis"><AssistantPanel onOpenFull={() => setPage('assistant')} /></div>
}
