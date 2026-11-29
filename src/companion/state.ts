/* THE COMPANION PANE's state: which pane is open beside the page. One value, kept on this device only
   (localStorage, like the Life/Business mode), shared by the rail, the Capture panel and the pane itself. */
import { useEffect, useState, useSyncExternalStore } from 'react'
import type { PageId } from '../types'

export type PaneId = 'jarvis' | 'habits' | 'reminders' | 'notes' | 'ideas'
const KEY = 'mc:pane'
const IDS: PaneId[] = ['jarvis', 'habits', 'reminders', 'notes', 'ideas']
const isPane = (v: unknown): v is PaneId => IDS.includes(v as PaneId)

let current: PaneId | null = (() => { try { const v = localStorage.getItem(KEY); return isPane(v) ? v : null } catch { return null } })()
const subs = new Set<() => void>()
const sub = (f: () => void) => { subs.add(f); return () => { subs.delete(f) } }

export function setPane(p: PaneId | null): void {
  current = p
  try { if (p) localStorage.setItem(KEY, p); else localStorage.removeItem(KEY) } catch { /* private mode */ }
  subs.forEach((f) => f())
}
export const usePane = (): PaneId | null => useSyncExternalStore(sub, () => current, () => null)

/** Wide enough to hold a page and a 440px pane. A narrower window has no companion at all. */
export const WIDE_Q = '(min-width: 900px)'
export const companionFits = (): boolean => typeof matchMedia === 'function' && matchMedia(WIDE_Q).matches
/** The Zone and the full Jarvis room are rooms of their own: no companion beside them. */
export const roomPage = (page: PageId): boolean => page === 'zone' || page === 'assistant'

export function useWide(): boolean {
  const [wide, setWide] = useState(companionFits)
  useEffect(() => {
    if (typeof matchMedia !== 'function') return
    const mq = matchMedia(WIDE_Q)
    const f = () => setWide(mq.matches)
    mq.addEventListener('change', f)
    return () => mq.removeEventListener('change', f)
  }, [])
  return wide
}
export const useCompanionOn = (page: PageId): boolean => useWide() && !roomPage(page)

/** What each pane's "Open full page" goes to. */
export const PANE_PAGE: Record<PaneId, PageId> = { jarvis: 'assistant', habits: 'habits', reminders: 'reminders', notes: 'notes', ideas: 'ideas' }
export const PANE_TITLE: Record<PaneId, string> = { jarvis: 'Jarvis', habits: 'Habits & Goals', reminders: 'Reminders', notes: 'Notes', ideas: 'Ideas' }
export const PANE_W = 440
export const RAIL_W = 62
