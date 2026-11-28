/* CAPTURE. One header door for Notes, Reminders and Ideas (his pick, 2026-11-28, from three options:
   "One door that opens a capture panel"). The panel is a single field with a type, so a thought becomes a
   note, a reminder or an idea without opening a page, plus three rows that open the full pages and say how
   many are waiting. The pages themselves are unchanged. Desktop only: a phone has the Nothing app's own
   capture, and Business keeps its Notes button. */
import { useEffect, useRef, useState } from 'react'
import { useStore } from './store'
import * as Icon from './icons'
import { DEFAULT_LIST_ID, fromLocalStamp, toLocalStamp } from './store/reminders'
import { spaceFolderId, type IdeaCard, type PageId, type Reminder } from './types'
import { companionFits, roomPage, setPane, type PaneId } from './companion/state'

type Kind = 'notes' | 'reminders' | 'ideas'
const KINDS: { id: Kind; one: string; many: string; hint: string; icon: JSX.Element }[] = [
  { id: 'notes', one: 'Note', many: 'Notes', hint: 'Start a note', icon: <Icon.DockNote size={16} /> },
  { id: 'reminders', one: 'Reminder', many: 'Reminders', hint: 'Remind me to', icon: <Icon.DockChecklist size={16} /> },
  { id: 'ideas', one: 'Idea', many: 'Ideas', hint: 'Park an idea', icon: <Icon.DockBulb size={16} /> },
]
const KEY = 'mc:capture-type'

function lastType(): Kind {
  try { const v = localStorage.getItem(KEY); return v === 'notes' || v === 'ideas' ? v : 'reminders' } catch { return 'reminders' }
}

/** The next whole hour, for a reminder written with no time said (same rule as Reminders' Today list). Late at
 *  night that hour is already tomorrow, so it becomes 23:59 today and the reminder still lands on Today. */
export function nextHour(now: Date): string {
  const d = new Date(now); d.setMinutes(0, 0, 0); d.setHours(d.getHours() + 1)
  if (d.getDate() !== now.getDate()) d.setTime(new Date(now.getFullYear(), now.getMonth(), now.getDate(), 23, 59).getTime())
  return toLocalStamp(d)
}

/** First free spot on the board, the same rule the Claude connector uses. */
export function freeSpot(board: IdeaCard[]): { x: number; y: number } {
  const taken = (x: number, y: number) => board.some((c) => Math.abs(c.x - x) < 200 && Math.abs(c.y - y) < 160)
  let x = 40, y = 40
  for (let i = 0; i < 200 && taken(x, y); i++) { x = 40 + (i % 6) * 240; y = 40 + Math.floor(i / 6) * 200 }
  return { x, y }
}

const dayStart = (d: Date) => new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime()
/** Not done, with a time on today or earlier: the same test as Reminders' Today list. */
export function remindersDue(reminders: Reminder[], now = new Date()): number {
  return reminders.filter((r) => !r.doneAt && !!r.remindAt && dayStart(fromLocalStamp(r.remindAt)) <= dayStart(now)).length
}

export function CapturePanel({ page, setPage }: { page: PageId; setPage: (p: PageId) => void }) {
  const { space, notes, ideaBoard, reminders, addNote, addReminder, addIdeaCard } = useStore()
  const [open, setOpen] = useState(false)
  const [kind, setKind] = useState<Kind>(lastType)
  const [text, setText] = useState('')
  const [said, setSaid] = useState('')
  const box = useRef<HTMLDivElement>(null)
  const input = useRef<HTMLInputElement>(null)
  const timer = useRef(0)

  const due = remindersDue(reminders)
  const counts: Record<Kind, number> = { notes: notes.filter((n) => !n.done).length, reminders: due, ideas: ideaBoard.filter((c) => !c.doneAt).length }
  const here = page === 'notes' || page === 'reminders' || page === 'ideas'

  useEffect(() => {
    if (!open) return
    input.current?.focus()
    const onDown = (e: MouseEvent) => { if (box.current && !box.current.contains(e.target as Node)) setOpen(false) }
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') setOpen(false) }
    document.addEventListener('mousedown', onDown)
    document.addEventListener('keydown', onKey)
    return () => { document.removeEventListener('mousedown', onDown); document.removeEventListener('keydown', onKey) }
  }, [open])
  useEffect(() => () => window.clearTimeout(timer.current), [])

  const pick = (k: Kind) => {
    setKind(k); setSaid('')
    try { localStorage.setItem(KEY, k) } catch { /* private mode */ }
    input.current?.focus()
  }
  const say = (s: string) => { setSaid(s); window.clearTimeout(timer.current); timer.current = window.setTimeout(() => setSaid(''), 3500) }
  const add = () => {
    const v = text.trim()
    if (!v) return
    if (kind === 'notes') { addNote(spaceFolderId(space), v); say('Note started.') }
    else if (kind === 'reminders') {
      const at = nextHour(new Date())
      addReminder({ title: v, listId: DEFAULT_LIST_ID, remindAt: at })
      say(`Reminder added for today at ${at.slice(11)}.`)
    } else { const { x, y } = freeSpot(ideaBoard); addIdeaCard({ title: v, x, y }); say('Idea parked.') }
    setText('')
    input.current?.focus()
  }
  /* Beside the page when there is room for a companion (his pick, 2026-11-28), a full page otherwise. */
  const go = (k: Kind) => {
    setOpen(false)
    if (companionFits() && !roomPage(page)) setPane(k as PaneId)
    else setPage(k)
  }
  const cur = KINDS.find((k) => k.id === kind)!

  return (
    <div className="capture hide-phone" ref={box}>
      <button
        className={`btn btn-ghost btn-sq${here || open ? ' is-on' : ''}`}
        onClick={() => setOpen((v) => !v)}
        aria-haspopup="dialog"
        aria-expanded={open}
        aria-label="Capture"
        title="Capture"
      >
        <Icon.DockBook size={16} />
        <span className="btn-sq-label">Capture</span>
        {due > 0 && <span className="btn-sq-dot" aria-hidden="true" />}
      </button>
      {open && (
        <div className="capture-panel" role="dialog" aria-label="Capture">
          <form className="capture-add" onSubmit={(e) => { e.preventDefault(); add() }}>
            <input ref={input} id="capture-input" value={text} onChange={(e) => setText(e.target.value)} placeholder={cur.hint} autoComplete="off" aria-label={cur.hint} />
            <kbd>Enter</kbd>
          </form>
          <div className="capture-chips" role="group" aria-label="Type">
            {KINDS.map((k) => (
              <button key={k.id} type="button" aria-pressed={kind === k.id} onClick={() => pick(k.id)}>{k.icon}{k.one}</button>
            ))}
          </div>
          <div className="capture-said" role="status">{said}</div>
          <div className="capture-rows">
            {KINDS.map((k) => (
              <button key={k.id} type="button" onClick={() => go(k.id)}>
                {k.icon}
                <span>{k.many}</span>
                <span className="capture-n">{k.id === 'reminders' ? <><b>{counts.reminders}</b> due</> : counts[k.id]}</span>
                <Icon.ChevronRight size={14} />
              </button>
            ))}
          </div>
        </div>
      )}
    </div>
  )
}
