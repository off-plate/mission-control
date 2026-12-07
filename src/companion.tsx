/* THE COMPANION PANE (his pick, 2026-11-28, from three navigation models: "Side pane, one main page, a companion
   beside it"). The page you are on stays; today's habits, Reminders, Notes and Ideas open beside it from a
   rail on the right edge, so a tool no longer replaces the page. The Zone is a room of
   its own and has no companion. Desktop only: a window under 900px has neither rail nor pane. */
import { lazy, Suspense, useEffect, useState } from 'react'
import * as Icon from './icons'
import { setTheme, useTheme } from './theme'
import { InPane } from './companion/inpane'
import { HabitKitRoom } from './hkroom'
import { ZonePage, useZoneDepth } from './zone'
import { NotesPage } from './notes'
import { ChatPane } from './chatpane'
const RemindersPage = lazy(() => import('./remindersPage').then((m) => ({ default: m.RemindersPage })))
const IdeasPage = lazy(() => import('./ideaboard').then((m) => ({ default: m.IdeasPage })))
import { PANE_PAGE, PANE_TITLE, PANE_W, RAIL_W, setPane, useCompanionOn, usePane, type PaneId } from './companion/state'
import type { PageId } from './types'

const LIFE: { id: PaneId; label: string; icon: JSX.Element }[] = [
  { id: 'chat', label: 'Assistant', icon: <Icon.Wand size={16} /> },
  { id: 'habits', label: 'Habits', icon: <Icon.TabHabits size={16} /> },
  { id: 'reminders', label: 'Reminders', icon: <Icon.DockChecklist size={16} /> },
  { id: 'notes', label: 'Notes', icon: <Icon.DockNote size={16} /> },
  { id: 'ideas', label: 'Ideas', icon: <Icon.DockBulb size={16} /> },
  { id: 'zone', label: 'Zone', icon: <Icon.Focus size={16} /> },
]
/* Business has no habits, reminders or ideas of its own to keep beside the page. */
const BIZ = LIFE.filter((p) => p.id === 'zone' || p.id === 'notes')

export function CompanionDock({ page, setPage, biz }: { page: PageId; setPage: (p: PageId) => void; biz: boolean }) {
  const { theme } = useTheme()
  const on = useCompanionOn(page)
  const depth = useZoneDepth()
  const stored = usePane()
  const rail = biz ? BIZ : LIFE
  const pane = on && stored && rail.some((r) => r.id === stored) ? stored : null
  /* The pane slides shut rather than vanishing: its content stays mounted until the slide has finished. */
  const [shown, setShown] = useState<PaneId | null>(pane)
  const [open, setOpen] = useState(!!pane)
  useEffect(() => {
    if (pane) {
      setShown(pane)
      /* Mounted closed first, opened a frame later, so the slide has somewhere to start from. */
      const r = requestAnimationFrame(() => requestAnimationFrame(() => setOpen(true)))
      return () => cancelAnimationFrame(r)
    }
    setOpen(false)
    const t = window.setTimeout(() => setShown(null), 320)
    return () => window.clearTimeout(t)
  }, [pane])

  /* The floating menu and its notices step left of the rail and the pane instead of sitting on them. */
  useEffect(() => {
    document.documentElement.style.setProperty('--cp-w', on ? `${RAIL_W + (pane ? PANE_W : 0)}px` : '0px')
    return () => { document.documentElement.style.removeProperty('--cp-w') }
  }, [on, pane])
  useEffect(() => {
    if (!pane) return
    const esc = (e: KeyboardEvent) => { if (e.key === 'Escape' && !(e.target instanceof HTMLElement && e.target.closest('input, textarea'))) setPane(null) }
    document.addEventListener('keydown', esc)
    return () => document.removeEventListener('keydown', esc)
  }, [pane])

  if (!on) return null
  return (
    <aside className="cp" aria-label="Companions">
      {shown && (
        <div className={`cp-slide${open ? ' is-open' : ''}`} aria-hidden={!open}>
        <section className="cp-pane" aria-label={PANE_TITLE[shown]}>
          <div className={`cp-body cp-body-${shown}`} key={shown}>
            {/* The real pages, narrowed, not a second simplified copy of them. */}
            <InPane.Provider value><Suspense fallback={null}>
              {shown === 'chat' && <ChatPane />}
              {shown === 'zone' && <div className="cp-zone" style={{ ['--depth' as string]: depth }}><ZonePage /></div>}
              {shown === 'habits' && <HabitKitRoom start="all" />}
              {shown === 'reminders' && <RemindersPage />}
              {shown === 'notes' && <NotesPage />}
              {shown === 'ideas' && <IdeasPage />}
            </Suspense></InPane.Provider>
          </div>
        </section>
        </div>
      )}
      <nav className="cp-rail" aria-label="Open beside the page">
        {rail.map((r) => (
          <button key={r.id} className={`btn btn-ghost btn-sq${pane === r.id ? ' is-on' : ''}`} onClick={() => setPane(pane === r.id ? null : r.id)} aria-pressed={pane === r.id} aria-label={PANE_TITLE[r.id]} title={PANE_TITLE[r.id]}>
            {r.icon}
            <span className="btn-sq-label">{r.label}</span>
          </button>
        ))}
        {/* The pane has no header strip of its own: tapping the open item (or Esc) closes it, and this opens the real page. */}
        {shown && (
          <button className="btn btn-ghost btn-sq cp-full" onClick={() => setPage(PANE_PAGE[shown])} aria-label="Open the full page" title="Open the full page" tabIndex={pane ? 0 : -1}>
            <Icon.ExternalLink size={16} />
            <span className="btn-sq-label">Full page</span>
          </button>
        )}
        {/* Light (every page keeps its own mode) or dark everywhere, on this device. */}
        <button type="button" className="cp-theme" aria-label={theme === 'dark' ? 'Dark everywhere, switch to light' : 'Light, switch to dark everywhere'} title={theme === 'dark' ? 'Dark everywhere. Click for light.' : 'Light, each page in its own mode. Click for dark.'} onClick={() => setTheme(theme === 'dark' ? 'page' : 'dark')}>
          {theme === 'dark' ? <Icon.Moon size={18} /> : <Icon.Sun size={18} />}
        </button>
      </nav>
    </aside>
  )
}
