/* ONE NAV FOR THE COOKIE JAR'S WHOLE WORLD. His ask (2026-09-15): the ladder,
   the flywheel, Health and Why are one place, so they share one set of doors,
   top right, on every one of them. Health used to be a separate page with no
   way back and Why had a lone Close button; both carry this instead now.

   The toggle takes you to the other view on the Cookie Jar itself. Anywhere
   else it takes you back to the Cookie Jar in whichever view you last had.
   "I want to give up" opens the give-up screen from anywhere: off the Cookie
   Jar it asks for it and goes there, since that screen lives on that page. */
import { useEffect, useState, useSyncExternalStore } from 'react'
import { useStore } from './store'

export type JarView = 'ladder' | 'wheel'
const VIEW_KEY = 'mc-cookiejar-view'

export function readJarView(): JarView {
  try { return localStorage.getItem(VIEW_KEY) === 'wheel' ? 'wheel' : 'ladder' } catch { return 'ladder' }
}
export function writeJarView(v: JarView): void {
  try { localStorage.setItem(VIEW_KEY, v) } catch { /* private mode */ }
}

/* View and give-up live here, not in the Jar page, because the bar that
   switches between the four sections is mounted once above all of them (his
   ask, 2026-09-28: switching must not reload or move the buttons). */
/* The give-up screen is a real address, `#/give-up` (his ask, 2026-09-29:
   a link he can bookmark). The hash is the truth: opening writes it, closing
   replaces it with the Jar's own, and loading or going Back reads it. */
const GIVE_UP_HASH = '#/give-up'
let state = { view: readJarView(), lives: location.hash === GIVE_UP_HASH }
const subs = new Set<() => void>()
function set(next: Partial<typeof state>) {
  if (next.lives !== undefined && next.lives !== (location.hash === GIVE_UP_HASH)) {
    if (next.lives) location.hash = '/give-up'
    else location.replace('#/timeline')
  }
  state = { ...state, ...next }
  writeJarView(state.view)
  subs.forEach((f) => f())
}
window.addEventListener('hashchange', () => {
  const lives = location.hash === GIVE_UP_HASH
  if (lives !== state.lives) set({ lives })
})
export const jarState = { set }
export function useJarState() {
  return useSyncExternalStore((f) => { subs.add(f); return () => { subs.delete(f) } }, () => state)
}

export type JarHere = 'jar' | 'health' | 'gym' | 'longevity' | 'why'
export const JAR_PAGES: Record<string, JarHere> = { timeline: 'jar', health: 'health', gym: 'gym', longevity: 'longevity', board: 'why' }

/* THE JAR IS ONE PAGE (his ask, 2026-12-03). Momentum (the wheel and the ladder, one section now),
   Body, Gym and Longevity are sections of it; these four buttons jump to them and light up as he
   scrolls. Why and "I want to give up" are their own places and sit apart, at the end. */
export type JarSection = 'momentum' | 'body' | 'gym' | 'longevity'
export const JAR_SECTIONS: { id: JarSection; label: string }[] = [
  { id: 'momentum', label: 'Momentum' }, { id: 'body', label: 'Body' }, { id: 'gym', label: 'Gym' }, { id: 'longevity', label: 'Longevity' },
]
/** The old addresses, #/health and the rest, land on their section of the one page. */
export const SECTION_OF: Record<string, JarSection> = { timeline: 'momentum', health: 'body', gym: 'gym', longevity: 'longevity' }

function useSectionInView(on: boolean): JarSection {
  const [cur, setCur] = useState<JarSection>('momentum')
  useEffect(() => {
    if (!on) return
    const pick = () => {
      /* The section whose top has passed a third of the way down the window. */
      let best: JarSection = 'momentum'
      for (const s of JAR_SECTIONS) {
        const el = document.getElementById(`jar-${s.id}`)
        if (el && el.getBoundingClientRect().top <= innerHeight / 3) best = s.id
      }
      setCur(best)
    }
    pick()
    addEventListener('scroll', pick, { passive: true })
    const t = window.setInterval(pick, 800) // lazy sections arrive after the first paint
    return () => { removeEventListener('scroll', pick); window.clearInterval(t) }
  }, [on])
  return cur
}

/** The Jar's one header. Same place, same size, on the Jar and on Why. */
export function JarBar({ here }: { here: JarHere }) {
  const { setPage } = useStore()
  const { lives } = useJarState()
  const onJar = here !== 'why'
  const inView = useSectionInView(onJar && !lives)
  const go = (id: JarSection) => {
    if (onJar && !lives) { void import('./timeline').then((m) => m.scrollToJarSection(id)); return }
    if (lives) set({ lives: false })
    setPage(id === 'momentum' ? 'timeline' : id === 'body' ? 'health' : id)
  }
  const giveUp = () => set({ lives: !(onJar && lives) })

  return (
    <header className="jar-bar">
      <h1 className="jar-title">{here === 'why' ? 'The wall' : 'Jar'}</h1>
      <div className="cj-nav is-away">
        {JAR_SECTIONS.map((s) => {
          const on = onJar && !lives && inView === s.id
          return (
            <button key={s.id} className={`cj-btn tl-health${on ? ' is-here' : ''}`} aria-current={on ? 'location' : undefined} onClick={() => go(s.id)}>{s.label}</button>
          )
        })}
        <span className="jar-bar-gap" aria-hidden="true" />
        {/* Dropped below 639px, as it always was: the wall is a long read. */}
        <button
          className={`cj-btn tl-why hide-phone${here === 'why' ? ' is-here' : ''}`}
          aria-current={here === 'why' ? 'page' : undefined}
          onClick={() => setPage('board')}
        >Why</button>
        <button className={`tl-giveup${onJar && lives ? ' is-on' : ''}`} onClick={giveUp}>
          {onJar && lives ? 'Back to the Jar' : 'I want to give up'}
        </button>
      </div>
    </header>
  )
}
