import { jumpTo, type HgSection } from './hgroom'
/* The component library. One location.

   These used to live in pages1.tsx, a three-thousand-line page file that every
   other page imported its primitives from, which is how the app ended up with
   eight row shells, seven chips, six section headings and five segmented
   controls: there was nowhere to put the second use of anything, so it was
   written again. Everything shared lives here now, and a page imports from
   here, never from another page.

   Rules for this file: no page-specific logic, no store reads beyond what a
   primitive genuinely needs, and one class per primitive with modifiers rather
   than a new class per call site. */

import { createContext, useCallback, useContext, useEffect, useLayoutEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { slideOut, useSwipeDown } from './sheetdrag'
import { SPACE_LABELS } from './mock'
import { exceptionsFor } from './exceptions'
import { useStore } from './store'
import { homePage } from './store/route'
import { isoWeekKey, localDateKey } from './util'
import type { Project, SpaceId, Task, ViewId } from './types'
import * as Icon from './icons'
import { tagOf } from './tags'
import { hueOf } from './hues'


/* A field that grows with what you type, up to a ceiling, then scrolls. Dragging
   a resize grip to see your own sentence is not a thing anyone should be doing. */
export function AutoTextarea({
  value, minRows = 3, maxRows = 18, className = '', onChange, ...rest
}: Omit<React.TextareaHTMLAttributes<HTMLTextAreaElement>, 'rows'> & {
  value: string
  minRows?: number
  maxRows?: number
}) {
  const ref = useRef<HTMLTextAreaElement>(null)

  useLayoutEffect(() => {
    const el = ref.current
    if (!el) return
    el.style.height = 'auto'
    const cs = getComputedStyle(el)
    const line = parseFloat(cs.lineHeight) || 20
    const pad = parseFloat(cs.paddingTop) + parseFloat(cs.paddingBottom)
    const max = line * maxRows + pad
    el.style.height = `${Math.min(el.scrollHeight, max)}px`
    el.style.overflowY = el.scrollHeight > max ? 'auto' : 'hidden'
  }, [value, maxRows])

  return (
    <textarea
      {...rest}
      ref={ref}
      className={`autogrow ${className}`.trim()}
      rows={minRows}
      value={value}
      onChange={onChange}
    />
  )
}

export type SelectOption<T extends string | number> = { value: T; label: React.ReactNode }

/* Every <select> on desktop opened the OS picker instead of the app, on his
   instruction (2026-08-27): "no dropdown on the website will trigger the
   Apple dropdown UI element besides on phone." This is what every one of
   them is rebuilt on, one component so they all open, close and navigate the
   same way. .phone-space keeps the native element on purpose, on phone only.

   Same flip-up-near-the-bottom and outside-click mechanics as Dropdown
   above, plus the keyboard nav and selected-state marking a listbox needs
   that a menu of buttons does not. */
export function Select<T extends string | number>({
  id, className = '', value, onChange, options, disabled, ariaLabel, style,
}: {
  id?: string
  className?: string
  value: T
  onChange: (value: T) => void
  options: SelectOption<T>[]
  disabled?: boolean
  ariaLabel?: string
  style?: React.CSSProperties
}) {
  const [open, setOpen] = useState(false)
  const [up, setUp] = useState(false)
  const selectedIndex = options.findIndex((o) => o.value === value)
  const [activeIndex, setActiveIndex] = useState(Math.max(0, selectedIndex))
  const ref = useRef<HTMLDivElement>(null)
  const listRef = useRef<HTMLUListElement>(null)

  useEffect(() => {
    if (!open) return
    const btn = ref.current?.getBoundingClientRect()
    const panel = ref.current?.querySelector('.dd-panel') as HTMLElement | null
    if (btn && panel) {
      const need = panel.offsetHeight + 12
      setUp(btn.bottom + need > window.innerHeight && btn.top > need)
    }
    setActiveIndex(selectedIndex >= 0 ? selectedIndex : 0)
    const close = (e: MouseEvent) => { if (!ref.current?.contains(e.target as Node)) setOpen(false) }
    document.addEventListener('mousedown', close)
    return () => document.removeEventListener('mousedown', close)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open])

  useEffect(() => {
    if (open) listRef.current?.querySelector('.is-active')?.scrollIntoView({ block: 'nearest' })
  }, [activeIndex, open])

  const commit = (i: number) => {
    const opt = options[i]
    if (!opt) return
    onChange(opt.value)
    setOpen(false)
  }

  const onKeyDown = (e: React.KeyboardEvent) => {
    if (disabled) return
    if (!open) {
      if (e.key === 'Enter' || e.key === ' ' || e.key === 'ArrowDown' || e.key === 'ArrowUp') {
        e.preventDefault()
        setOpen(true)
      }
      return
    }
    if (e.key === 'Escape') { e.preventDefault(); setOpen(false) }
    else if (e.key === 'ArrowDown') { e.preventDefault(); setActiveIndex((i) => Math.min(options.length - 1, i + 1)) }
    else if (e.key === 'ArrowUp') { e.preventDefault(); setActiveIndex((i) => Math.max(0, i - 1)) }
    else if (e.key === 'Home') { e.preventDefault(); setActiveIndex(0) }
    else if (e.key === 'End') { e.preventDefault(); setActiveIndex(options.length - 1) }
    else if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); commit(activeIndex) }
    else if (e.key === 'Tab') setOpen(false)
  }

  const current = options[selectedIndex]
  const activeId = `${id ?? 'dd'}-opt-${activeIndex}`

  return (
    <div className={`dd ${className}`.trim()} ref={ref} style={style}>
      <button
        id={id}
        type="button"
        className="dd-trigger"
        disabled={disabled}
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-label={ariaLabel}
        aria-activedescendant={open ? activeId : undefined}
        onClick={() => setOpen((v) => !v)}
        onKeyDown={onKeyDown}
      >
        <span className="dd-value">{current?.label ?? ''}</span>
        <Icon.ChevronDown size={14} className="dd-chevron" />
      </button>
      {open && (
        <ul className={`dd-panel${up ? ' opens-up' : ''}`} role="listbox" ref={listRef} aria-label={ariaLabel}>
          {options.map((o, i) => (
            <li
              key={String(o.value)}
              id={`${id ?? 'dd'}-opt-${i}`}
              role="option"
              aria-selected={o.value === value}
              className={`dd-option${o.value === value ? ' is-selected' : ''}${i === activeIndex ? ' is-active' : ''}`}
              onMouseEnter={() => setActiveIndex(i)}
              onClick={() => commit(i)}
            >
              {o.label}
            </li>
          ))}
        </ul>
      )}
    </div>
  )
}

/* A dropdown that opens upward when there is no room below it. Menus near the
   bottom of the page were opening off-screen with no way to reach the items. */
export function Dropdown({ label, children, className = '', trigger, sheet, menuId }: {
  label: string
  children: React.ReactNode
  className?: string
  /** Overrides the default three-dot kebab for a header action that needs
   *  its own icon and a visible label, not the anonymous "options for this
   *  row" trigger. Gets the same open state every other call site drives
   *  off `.kebab` internally. */
  trigger?: (p: { onClick: () => void; open: boolean }) => React.ReactNode
  /** On a phone, show this menu as a bottom sheet headed by this text, with no
   *  kebab: the row itself opens it, by firing openRowMenu(menuId). */
  sheet?: string
  menuId?: string
}) {
  const [open, setOpen] = useState(false)
  const [up, setUp] = useState(false)
  /* Inside a column that scrolls on its own (Plan's three, 2026-11-02) an
     absolute menu is cut off at the column's edge, so there it becomes a fixed
     layer anchored to its button, and it closes when the column scrolls rather
     than floating away from the row it belongs to. */
  const [fixedAt, setFixedAt] = useState<React.CSSProperties | null>(null)
  const ref = useRef<HTMLSpanElement>(null)
  const sheetRef = useRef<HTMLDivElement>(null)
  const scrimRef = useRef<HTMLDivElement>(null)
  const phone = usePhone()
  const asSheet = !!sheet && phone

  useEffect(() => {
    if (!menuId) return
    const on = (e: Event) => { if ((e as CustomEvent<string>).detail === menuId) setOpen(true) }
    window.addEventListener('mc:row-menu', on)
    return () => window.removeEventListener('mc:row-menu', on)
  }, [menuId])

  useEffect(() => {
    if (!open || asSheet) return
    const btn = ref.current?.getBoundingClientRect()
    const menu = ref.current?.querySelector('.kebab-menu') as HTMLElement | null
    if (btn && menu) {
      const need = menu.offsetHeight + 12
      setUp(btn.bottom + need > window.innerHeight && btn.top > need)
    }
    const close = (e: MouseEvent) => { if (!ref.current?.contains(e.target as Node)) setOpen(false) }
    const esc = (e: KeyboardEvent) => { if (e.key === 'Escape') setOpen(false) }
    document.addEventListener('mousedown', close)
    document.addEventListener('keydown', esc)
    return () => { document.removeEventListener('mousedown', close); document.removeEventListener('keydown', esc) }
  }, [open, asSheet])

  useLayoutEffect(() => {
    const scroller = open && !asSheet ? ref.current?.closest('[data-menu-fixed]') : null
    if (!scroller) { setFixedAt(null); return }
    const btn = ref.current!.getBoundingClientRect()
    const menu = ref.current!.querySelector('.kebab-menu') as HTMLElement | null
    const need = (menu?.offsetHeight ?? 0) + 12
    /* A long menu opens toward whichever side has more room and scrolls
       inside itself, so no item ends up off screen. */
    const below = window.innerHeight - btn.bottom - 12
    const above = btn.top - 12
    const goUp = need > below && above > below
    const room = Math.max(160, goUp ? above : below)
    setFixedAt(goUp
      ? { position: 'fixed', top: 'auto', bottom: window.innerHeight - btn.top + 2, right: window.innerWidth - btn.right, margin: 0, maxHeight: room, overflowY: 'auto' }
      : { position: 'fixed', top: btn.bottom + 2, bottom: 'auto', right: window.innerWidth - btn.right, margin: 0, maxHeight: room, overflowY: 'auto' })
    const away = () => setOpen(false)
    scroller.addEventListener('scroll', away, { passive: true })
    window.addEventListener('resize', away)
    return () => { scroller.removeEventListener('scroll', away); window.removeEventListener('resize', away) }
  }, [open, asSheet])

  const shut = useCallback(() => slideOut(sheetRef.current, scrimRef.current, () => setOpen(false)), [])
  useSwipeDown(sheetRef, shut, open && asSheet)

  return (
    <span className={`kebab-wrap ${className}${open ? ' is-open' : ''}${sheet ? ' is-sheetable' : ''}`} ref={ref}>
      {trigger ? trigger({ onClick: () => setOpen((v) => !v), open }) : (
        /* Drawn, not typed. The midline-ellipsis character sits wherever the
            font puts it, which is why it never looked centred in a circle. */
        <button className="kebab" aria-label={label} aria-expanded={open} onClick={() => setOpen((v) => !v)}>
          <Icon.More size={17} />
        </button>
      )}
      {open && !asSheet && (
        <div className={`kebab-menu${up && !fixedAt ? ' opens-up' : ''}`} style={fixedAt ?? undefined} role="menu" onClick={() => setOpen(false)}>
          {children}
        </div>
      )}
      {/* The phone's version: the same items, as an iOS action sheet. Portalled
          so no row's transform or overflow can trap a fixed layer. */}
      {open && asSheet && createPortal(
        <div ref={scrimRef} className="overlay rowsheet-scrim" onClick={(e) => { if (e.target === e.currentTarget) shut() }}>
          <div ref={sheetRef} className="sheet rowsheet" role="dialog" aria-modal="true" aria-label={label}>
            <div className="sheet-grab" aria-hidden="true" />
            <p className="rowsheet-title">{sheet}</p>
            <div className="rowsheet-menu" role="menu" onClick={(e) => { if ((e.target as HTMLElement).closest('button')) shut() }}>
              {children}
            </div>
          </div>
        </div>,
        document.body,
      )}
    </span>
  )
}

/** A fold inside a Dropdown: one row that opens the rarer entries in place. The
 *  Dropdown closes on any click inside it, so this row stops the click. */
export function MenuMore({ label, children }: { label: string; children: React.ReactNode }) {
  const [open, setOpen] = useState(false)
  return (
    <>
      <span className="kebab-sep" />
      <button role="menuitem" aria-expanded={open} className="kebab-more" onClick={(e) => { e.stopPropagation(); setOpen((v) => !v) }}>
        {label}<span aria-hidden="true" className="kebab-more-mark">{open ? '−' : '+'}</span>
      </button>
      {open && children}
    </>
  )
}

/** Opens the row menu registered under this id (see Dropdown's `sheet`). */
export function openRowMenu(id: string) {
  window.dispatchEvent(new CustomEvent('mc:row-menu', { detail: id }))
}

/* No `sub`. A page title does not get a subtitle restating it.
   See DESIGN.md, "No subtitles". */

/* WHICH ROOM THIS CAME FROM.
   Only shown in All, where a row could be from any of the three. Two channels,
   because one of them cannot carry it alone: the three space hues measure
   between 3.7:1 and 4.4:1 on these surfaces, under the 4.5:1 a coloured word
   would need, so the hue is a 3px rule (which needs 3:1, and all three clear it)
   and the letter beside it is neutral --muted at 7.5:1. Colour is never the only
   thing saying it. The rule runs the full height of its row, so three Work rows
   in a row read as one navy stripe rather than three ticks. */
/** In All, a new thing has to land somewhere. This says where, next to the
 *  button that commits it, rather than as a field somewhere else on the page. */
export function WriteTo() {
  const { view, space, setSpace } = useStore()
  if (view !== 'all') return null
  return (
    <Select
      className="writeto" value={space} ariaLabel="Which profile this goes to"
      onChange={(v) => setSpace(v)}
      /* It sits where a filter sits and it is not one: it decides where a NEW
          thing gets written. Saying so in the option is cheaper than teaching
          him that "All" up top and "Personal" here are not contradicting each
          other. */
      options={(Object.keys(SPACE_LABELS) as SpaceId[]).map((s) => ({ value: s, label: `Add to ${SPACE_LABELS[s]}` }))}
    />
  )
}

/** `always` is for a page that mixes workspaces even inside one workspace, like
 *  Routines: there the colour and the letter are the only thing telling two
 *  cards apart, so they cannot be tied to the All view. */
export function SpaceMark({ space, always }: { space?: SpaceId; always?: boolean }) {
  const { view } = useStore()
  if ((view !== 'all' && !always) || !space || !SPACE_LABELS[space]) return null
  return (
    <span className={`spacemark s-${space}`}>
      <i aria-hidden="true" />
      <b aria-hidden="true">{SPACE_LABELS[space][0]}</b>
      <span className="visually-hidden">{SPACE_LABELS[space]}</span>
    </span>
  )
}

/** Which project a task belongs to, at a glance, wherever that isn't already
 *  obvious from being inside the project's own view -- a space's own Plan, the
 *  All view, Today, anywhere tasks from more than one project (or none) sit
 *  in the same list. Same shape as SpaceMark on purpose: a small lettered
 *  mark is already how this app answers "which room is this from", so a
 *  second kind of room uses the same answer rather than inventing a chip,
 *  a color, or a full name that would crowd the row. A task with no project
 *  renders nothing here -- the absence of the mark already says "unfiled",
 *  the same way a task shows no error for lacking a due date it never has. */
export function ProjectMark({ project }: { project?: Project }) {
  if (!project) return null
  const initials = project.name.trim().split(/\s+/).slice(0, 2).map((w) => w[0]).join('').toUpperCase()
  return (
    <span className="projectmark" title={project.name}>
      <b aria-hidden="true">{initials}</b>
      <span className="visually-hidden">{project.name}</span>
    </span>
  )
}

/** A task's project, written as the hashtag it was filed with (2026-10-25,
 *  replacing the lettered badge on task rows). Clickable where a caller can
 *  filter by it; plain text everywhere else. */
export function TagMark({ project, onPick }: { project?: Project; onPick?: (p: Project) => void }) {
  const { projects } = useStore()
  if (!project) return null
  const tag = `#${tagOf(project)}`
  const st = { color: hueOf(project, projects).h }
  return onPick
    ? <button type="button" className="tagmark" style={st} title={`Show only ${project.name}`} onClick={(e) => { e.stopPropagation(); onPick(project) }}><span className="tm-t">{tag}</span></button>
    : <span className="tagmark" style={st} title={project.name}><span className="tm-t">{tag}</span></span>
}

/** The mark for a task row: its workspace, plus its project when it has one.
 *  Off-Plate and Michael's Corner are projects now, so this is what keeps the
 *  "which one is this from" answer in All and Today. */
export function TaskMark({ task, always }: { task: { space?: SpaceId; projectId?: string }; always?: boolean }) {
  const { projects } = useStore()
  return (
    <>
      <SpaceMark space={task.space} always={always} />
      <TagMark project={task.projectId ? projects.find((p) => p.id === task.projectId) : undefined} />
    </>
  )
}

/* The workspace switch, written into a page title: "Plan [Personal v] Monday 12
   October". The chip is filled with the active workspace's own accent (the
   [data-space] tokens), so All is lime, Personal gold, Big Time blue. It is the
   same setView the header switcher calls, so the two always agree. */
const WS_DOT: Record<string, string> = { all: '#D71921', personal: '#00874A', work: '#2453E6' }
export function WorkspaceTitle({ before, after }: { before: string; after?: string }) {
  return (
    <span className="ws-title">
      <span>{before}</span>
      <WorkspacePick />
      {after && <span>{after}</span>}
    </span>
  )
}

/* The same switch on its own: the phone header carries it (2026-10-15), so it
   is on every page there, not only the two whose titles hold it. */
export function WorkspacePick({ className }: { className?: string }) {
  const { view, setView } = useStore()
  const [open, setOpen] = useState(false)
  const ref = useRef<HTMLSpanElement>(null)
  useEffect(() => {
    if (!open) return
    const close = (e: MouseEvent) => { if (!ref.current?.contains(e.target as Node)) setOpen(false) }
    const esc = (e: KeyboardEvent) => { if (e.key === 'Escape') setOpen(false) }
    document.addEventListener('mousedown', close)
    document.addEventListener('keydown', esc)
    return () => { document.removeEventListener('mousedown', close); document.removeEventListener('keydown', esc) }
  }, [open])
  const label = (v: string) => (v === 'all' ? 'All' : SPACE_LABELS[v as SpaceId])
  /* Opens on hover (his ask); a click still toggles it, which is the only way
     in on touch. The short delay lets the pointer cross the gap to the menu. */
  const timer = useRef<number | undefined>(undefined)
  const show = () => { window.clearTimeout(timer.current); setOpen(true) }
  const hideSoon = () => { timer.current = window.setTimeout(() => setOpen(false), 220) }
  return (
      <span className={`ws-pick${className ? ' ' + className : ''}`} ref={ref} data-space={view} onMouseEnter={show} onMouseLeave={hideSoon}>
        <button className="ws-chip" aria-haspopup="menu" aria-expanded={open} aria-label={`Workspace: ${label(view)}`} onClick={() => setOpen((o) => !o)}>
          <i className="ws-dot" style={{ background: WS_DOT[view] }} aria-hidden="true" />{label(view)}<Icon.ChevronDown size={14} strokeWidth={3} />
        </button>
        {open && (
          <div className="ws-menu" role="menu">
            {(['all', ...Object.keys(SPACE_LABELS)] as string[]).map((v) => (
              <button key={v} role="menuitem" aria-current={view === v ? 'true' : undefined} onClick={() => { setView(v as ViewId); setOpen(false) }}>
                <i style={{ background: WS_DOT[v] }} />{label(v)}
              </button>
            ))}
          </div>
        )}
      </span>
  )
}

/* The header's free space (between the page tabs and the sync pill) holds a page's own controls, its
   switchers and buttons, whenever the side pane is closed. A page wraps those controls in <TopSlot>:
   they portal up into the header when the slot is on, and stay where they were when it is not (phone,
   Business, the Jar pages, the pane open). */
export const TopSlotCtx = createContext<{ el: HTMLElement | null; on: boolean }>({ el: null, on: false })
export function TopSlot({ children, className }: { children: React.ReactNode; className?: string }) {
  const { el, on } = useContext(TopSlotCtx)
  if (on && el) return createPortal(<div className={`topslot-item${className ? ' ' + className : ''}`}>{children}</div>, el)
  return <div className={className}>{children}</div>
}

export function Band({
  title, metrics, actions, leading, beside, phoneAction,
}: {
  title: React.ReactNode
  /** A phone's header has one slot at the right: a single icon button for the page's main action. */
  phoneAction?: React.ReactNode
  metrics?: { v: string; k: string; tone?: 'pos' | 'urgent' | 'info' }[]
  actions?: React.ReactNode
  /** Sits before the metrics, not after them: for a control the page wants
   *  read first in that corner, ahead of the number it sits beside. */
  leading?: React.ReactNode
  /** Sits against the TITLE, not in the far corner. For a control that says
   *  which of a page's faces you are looking at: it belongs to the name, and
   *  across the band with the buttons it read as one more button. */
  beside?: React.ReactNode
}) {
  /* A phone's pages share one header: back on the left, the name dead centre, one action on the
     right. Whatever else the band carries (a switcher, figures, buttons) sits in a row under it. */
  const phone = usePhone()
  if (phone) {
    const sub = beside || leading || actions || metrics?.length
    return (
      <>
        <div className="phonehead">
          <button className="ph-back" type="button" aria-label="Back" onClick={() => { if (history.length > 1) history.back(); else location.hash = `/${homePage()}` }}><Icon.ChevronLeft /></button>
          <h1>{title}</h1>
          <div className="ph-act">{phoneAction}</div>
        </div>
        {sub && (
          <div className="phonehead-sub">
            {beside}{leading}
            {metrics?.map((m) => (
              <div className="band-metric" key={m.k}><span className={`v${m.tone ? ' val-' + m.tone : ''}`}>{m.v}</span><span className="k">{m.k}</span></div>
            ))}
            {actions && <div className="band-actions">{actions}</div>}
          </div>
        )}
      </>
    )
  }
  return (
    <div className="band">
      <div className="band-day">
        <h1>{title}</h1>
        {beside && <TopSlot className="band-beside">{beside}</TopSlot>}
      </div>
      <div className="band-status">
        {leading}
        {metrics?.map((m) => (
          <div className="band-metric" key={m.k}>
            <span className={`v${m.tone ? ' val-' + m.tone : ''}`}>{m.v}</span>
            <span className="k">{m.k}</span>
          </div>
        ))}
        {actions && <TopSlot className="band-actions">{actions}</TopSlot>}
      </div>
    </div>
  )
}

/* ---------------- the primitives that were being rewritten ---------------- */

/* An empty state. There were four of these: `.empty` (a padded block), a dashed
   `.bucket-empty`, a plain `.nt-none`, and a `NoData` dash. Two shapes is the
   honest count, so this is one component with a boxed variant.

   An empty screen is an invitation, so the text says what to do, not that there
   is nothing. That is on the call site: this only decides how it sits. */
export function Empty({ children, boxed = false, className = '' }: {
  children: React.ReactNode
  /** Dashed outline. For a slot that is waiting to be filled (a time of day,
   *  a column), rather than a section that simply has nothing in it yet. */
  boxed?: boolean
  className?: string
}) {
  return <div className={`empty${boxed ? ' is-boxed' : ''}${className ? ' ' + className : ''}`}>{children}</div>
}

/* A figure with no data behind it. A dash, never a zero: on this app's pages a
   zero is a claim ("you owe nothing", "you did none") and a dash is the truth
   ("nothing has been read"). */
export function NoData({ label }: { label: string }) {
  return <div className="kpi nodata">&mdash;<span className="unit">{label}</span></div>
}

/* A chip. Four of these existed: est-chip, src-tag, assist-tag and chip, all of
   them a small mono label on a wash. The tone is what actually differed, so the
   tone is the prop. */
export function Chip({ tone = 'info', title, className = '', children }: {
  tone?: 'info' | 'progress' | 'warn' | 'alert' | 'accent' | 'quiet'
  title?: string
  className?: string
  children: React.ReactNode
}) {
  return <span className={`chip tone-${tone}${className ? ' ' + className : ''}`} title={title}>{children}</span>
}

/* A section heading: a label, and optionally one fact on the right that appears
   nowhere else. Not a subtitle slot. Six of these were written separately. */
export function SectionHead({ label, fact, className = '' }: {
  label: string
  /** A count, a total, a state. If you cannot name the new fact it carries,
   *  leave it out. */
  fact?: React.ReactNode
  className?: string
}) {
  return (
    <div className={`sechead${className ? ' ' + className : ''}`}>
      <span className="microcap">{label}</span>
      {fact != null && <span className="sechead-fact mono">{fact}</span>}
    </div>
  )
}

/* A run of choices where exactly one is on. Several of these existed: `.seg`,
   the focus break lengths, the habit kind picker and Plan's today/tomorrow.
   They differ in size and in whether the choice carries a description, so those
   are the two props. */
export function Segmented<T extends string>({ value, options, onPick, size = 'md', label, className = '' }: {
  value: T
  options: { id: T; label: string; hint?: string; disabled?: boolean }[]
  onPick: (id: T) => void
  size?: 'sm' | 'md'
  label: string
  className?: string
}) {
  const hints = options.some((o) => o.hint)
  return (
    <div className={`seg seg-${size}${hints ? ' has-hints' : ''}${className ? ' ' + className : ''}`} role="group" aria-label={label}>
      {options.map((o) => (
        <button
          key={o.id}
          type="button"
          aria-pressed={value === o.id}
          disabled={o.disabled}
          onClick={() => onPick(o.id)}
        >
          <b>{o.label}</b>
          {o.hint && <span>{o.hint}</span>}
        </button>
      ))}
    </div>
  )
}


/* A thumb, not a mouse. Drag-and-drop is the whole of how a task gets onto
   the day on the desktop, and it is unusable with a thumb -- which is most
   of why he said Plan "doesn't work at all" on a phone. Anywhere this is
   true, the tap paths drag replaced have to still exist.

   (pointer: coarse) rather than a width, deliberately: a narrow desktop
   window still has a mouse and drag still works in it. */
/* Phone width, for the few places where a phone gets a different control, not
   just different spacing (the estimate button, 2026-10-15). Coarse pointer alone
   misses a phone-sized window on a laptop and catches an iPad. */
export function usePhone(): boolean {
  const q = '(max-width: 639px)'
  const [on, setOn] = useState(() => typeof matchMedia === 'function' && matchMedia(q).matches)
  useEffect(() => {
    if (typeof matchMedia !== 'function') return
    const mq = matchMedia(q)
    const f = () => setOn(mq.matches)
    mq.addEventListener('change', f)
    return () => mq.removeEventListener('change', f)
  }, [])
  return on
}

export function useCoarsePointer(): boolean {
  const [coarse, setCoarse] = useState(
    () => typeof matchMedia === 'function' && matchMedia('(pointer: coarse)').matches,
  )
  useEffect(() => {
    if (typeof matchMedia !== 'function') return
    const mq = matchMedia('(pointer: coarse)')
    const on = () => setCoarse(mq.matches)
    mq.addEventListener('change', on)
    return () => mq.removeEventListener('change', on)
  }, [])
  return coarse
}

/* Today's open list, the raw material both the auto pick below and the
   Zone's own "choose a task" picker draw from, so the two can never
   disagree about what is actually on today's list. */
export function useOpenToday(): Task[] {
  const { tasks, inView } = useStore()
  return tasks.filter((t) => inView(t.space) && t.list === 'today' && !t.done && (t.plannedOn ?? localDateKey()) === localDateKey())
}

/* The pill pair switching between Habits, Goals and Quitting -- one small
   shared component, on three separate pages (habits.tsx, goals.tsx,
   quitting.tsx). Lives here rather than on any one of those three so none of
   them has to import from another: each of the three pages already needs a
   real cross-import of its own (habits.tsx needs GoalSheet from goals.tsx;
   quitting.tsx needs HabitSheet from habits.tsx), and putting this here too
   avoided the one cycle that would have made (goals.tsx importing this FROM
   habits.tsx, while habits.tsx imports GoalSheet FROM goals.tsx). */
/* Jumps between the three sections of one page, and lights whichever one he
   is reading, so it works as a place marker as well as a control. */
export function HabitsGoalsSwitch() {
  const [on, setOn] = useState<HgSection>('habits')
  useEffect(() => {
    const read = () => {
      const line = window.innerHeight * 0.35
      let cur: HgSection = 'habits'
      for (const s of ['habits', 'goals', 'quitting'] as const) {
        const el = document.getElementById(`hg-${s}`)
        if (el && el.getBoundingClientRect().top <= line) cur = s
      }
      setOn(cur)
    }
    read()
    window.addEventListener('scroll', read, { passive: true })
    return () => window.removeEventListener('scroll', read)
  }, [])
  const setPage = (s: HgSection) => { setOn(s); jumpTo(s) }
  return (
    <span className="hg-switch" role="group" aria-label="Habits or goals">
      <button
        className={`hg-pill${on === 'habits' ? ' is-on' : ''}`}
        aria-pressed={on === 'habits'}
        onClick={() => setPage('habits')}
      >Habits</button>
      <button
        className={`hg-pill${on === 'goals' ? ' is-on' : ''}`}
        aria-pressed={on === 'goals'}
        onClick={() => setPage('goals')}
      >Goals</button>
      <button
        className={`hg-pill${on === 'quitting' ? ' is-on' : ''}`}
        aria-pressed={on === 'quitting'}
        onClick={() => setPage('quitting')}
      >Quitting</button>
    </span>
  )
}

/* The one thing to do next, on Today and in the Zone. Alerts first (a debt
   deadline beats everything), then whatever he pinned by hand, then the least
   dreaded of what is left. One derivation, so the two pages can never point
   at different tasks. */
export function useFirstMove(): Task | undefined {
  const { space, tasks, routines, plan, inView } = useStore()
  const exceptions = exceptionsFor(space, { tasks, routines })
  const open = useOpenToday()
  const DREAD_RANK = { admin: 0, call: 1, deep: 2, quick: 3 }
  const alertTaskTitles = new Set(exceptions.map((x) => x.task?.title).filter(Boolean) as string[])
  const alertRank = (t: Task) => (alertTaskTitles.has(t.title) ? 0 : 1)
  return (
    open.find((t) => alertTaskTitles.has(t.title)) ??
    tasks.find((t) => t.id === plan.firstMoveId && !t.done && inView(t.space)) ??
    [...open].sort((a, b) => alertRank(a) - alertRank(b) || DREAD_RANK[a.category] - DREAD_RANK[b.category])[0]
  )
}


/* The date and time, read once and re-rendered only when a shown value
   changes. Used by the clock widget and by the Zone's big centrepiece:
   one clock, so the two can never show a different minute. */
export interface ClockStamp { time: string; day: string; date: string; week: string }
function clockStamp(): ClockStamp {
  const d = new Date()
  return {
    time: d.toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' }),
    day: d.toLocaleDateString('en-GB', { weekday: 'long' }),
    date: d.toLocaleDateString('en-GB', { day: 'numeric', month: 'long' }),
    week: isoWeekKey().split('-W')[1],
  }
}
export function useClockStamp(): ClockStamp {
  const [now, setNow] = useState(clockStamp)
  useEffect(() => {
    const t = window.setInterval(() => {
      setNow((prev) => {
        const next = clockStamp()
        return next.time === prev.time && next.date === prev.date ? prev : next
      })
    }, 1000)
    return () => window.clearInterval(t)
  }, [])
  return now
}
