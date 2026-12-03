/* THE TIMELINE.

   Three views behind one tab, on his design, revised 2026-08-27 after he read
   the first build.

     THE LADDER   the default. One rung per day, week or month, one column per
                  thing he named, and what the rung was worth.
     THE FLYWHEEL a wheel whose speed IS his momentum, turned by the log rather
                  than by a button, with one card per day beside it.
     TWO LIVES    the give-up screen, over the whole window.

   THE PAGE IS DARK IN BOTH MODES, on his instruction. It keeps a private set of
   `--tl-*` tokens rather than literals, and HUD mode remaps every one of them,
   so the page is the page and the mode is still the mode.

   HIS COLUMNS, in his words: finances, health, tasks, focus, the hard thing.
   Habits sits with them because habits are most of what turns the wheel. Two
   of the seven are read-only and say so on the page rather than in a comment:

     FINANCES  real, from Compass, and not scored. A debt payment is a standing
               order that fires monthly; scoring it would spike the wheel on the
               15th for a decision he made in March.
     HEALTH    real now (2026-08-29), off the Workout / Gym / Fitness habit --
               Hevy syncs into this app directly and ticks it, the same as a
               manual click. Not scored: see the note in momentum.ts for why
               a 25-point bonus landing on the wheel the day he connects a
               tracker is not a call this column gets to make alone. */
import { lazy, Suspense, useEffect, useMemo, useState } from 'react'
import { useStore } from './store'
import { jarState, useJarState } from './cookiejarnav'
import { dayOf, useHealth } from './health'
import { useCompass } from './compass'
import {
    momentumRun, momentumNow, chainOf, rollUp, type Zoom
} from './momentum'
import { Ladder, Promise, Sums } from './timeline/ladder'
import { Flywheel } from './timeline/flywheel'
import { TwoLives } from './timeline/twolives'
export { chainPromiseLine } from './timeline/ladder'
import { JAR_SECTIONS, type JarSection } from './cookiejarnav'

/* ONE PAGE (his ask, 2026-12-03): the ladder and the wheel, Health, Gym and Longevity were five doors
   into one picture of his life. They are sections of one page now, top to bottom, and each drops what
   another section already shows (the second Sessions list, the second Sync, the Gym PRs and Focus
   stats, the goals that live on Habits & Goals, the day-chain chip the promise line already says).
   Why and the give-up screen stay their own places. The old addresses land on their section. */
const HealthPage = lazy(() => import('./healthpage').then((m) => ({ default: m.HealthPage })))
const GymPage = lazy(() => import('./gympage').then((m) => ({ default: m.GymPage })))
const LongevityPage = lazy(() => import('./longevity').then((m) => ({ default: m.LongevityPage })))

export function scrollToJarSection(id: JarSection, smooth = true): void {
  const go = (tries: number) => {
    const el = document.getElementById(`jar-${id}`)
    if (el && (id === 'momentum' || el.offsetHeight > 40)) el.scrollIntoView({ behavior: smooth ? 'smooth' : 'auto', block: 'start' })
    else if (tries > 0) window.setTimeout(() => go(tries - 1), 120)
  }
  go(15)
}

type View = 'ladder' | 'wheel'

export const WINDOW = 120
const ZOOMS: { id: Zoom; label: string }[] = [
  { id: 'd', label: 'Days' },
  { id: 'w', label: 'Weeks' },
  { id: 'm', label: 'Months' },
]
const ROWS: Record<Zoom, number> = { d: 14, w: 10, m: 6 }
/* His instruction (2026-09-03), after the space switcher made the same real
   chain and momentum score read as "not one real thing" depending which
   tab happened to be active: Timeline is one page and one dataset, full
   stop, never split by workspace regardless of where the space switcher
   sits. Used in place of the store's own space-aware `inView` everywhere
   on this page (the momentum run below, and the goals list inside
   TwoLives further down) -- not a second inView with different rules, a
   deliberate opt-out of the concept entirely for this one page. */
export const inAllSpaces = () => true

export function TimelinePage({ section = 'momentum' }: { section?: JarSection } = {}) {
  const { habits, habitLog, tasks, focusSessions, prospects, reminders } = useStore()
  /* Remembered, so the nav on Health and Why can bring him back to the view
     he left rather than always to the ladder. */
  const { view: jarView, lives } = useJarState()
  const view = jarView as View
  const [zoom, setZoom] = useState<Zoom>('d')
  /* Asked for from Health or Why: open straight onto the give-up screen. */
  const setLives = (v: boolean) => jarState.set({ lives: v })
  const compass = useCompass().state

  /* Days a session was actually recorded, straight from the health pipeline.
     The workout habit still counts when it is ticked; this is the other half,
     so a real session shows here whether or not anything ticked it. */
  const health = useHealth().state
  const trainedDays = useMemo(
    () => new Set(health.status === 'ok' ? health.sessions.map(dayOf).filter(Boolean) : []),
    [health],
  )

  const run = useMemo(
    () => momentumRun({ habits, habitLog, tasks, focusSessions, inView: inAllSpaces, workoutDays: trainedDays, outreach: prospects.flatMap((p) => p.touches), body: health.status === 'ok' ? health.days : [], reminders }, WINDOW),
    [habits, habitLog, tasks, focusSessions, trainedDays, prospects, health, reminders],
  )
  const now = momentumNow(run)
  const chain = chainOf(run)
  const money = compass.status === 'ok' ? compass.money : null

  /* Newest first, because the rung he is standing on is today's. */
  const periods = useMemo(() => rollUp(run, zoom).reverse(), [run, zoom])
  const shown = periods.slice(0, ROWS[zoom])
  const todayRow = useMemo(() => rollUp(run, 'd').slice(-1), [run])
  useEffect(() => { if (section !== 'momentum') scrollToJarSection(section, false) }, [section])
  void view

  if (lives) {
    /* Inline, under the Jar's own bar, rather than a sheet over the whole window: the bar's buttons
       still work and the one he came in through says the way out. */
    return <div className="page tline"><TwoLives onBack={() => setLives(false)} money={money} /></div>
  }

  return (
    <div key={health.status === 'loading' ? 'wait' : 'ready'} className={`page tline jar-one${health.status === 'loading' ? ' is-wait' : ''}`}>
      <section id="jar-momentum" className="jar-sec" aria-label="Momentum">
        <Promise now={now} chain={chain} periods={periods} zoom={zoom} sums={<Sums run={run} chain={chain} now={now} money={money} />} />
        <Flywheel rows={todayRow} zoom="d" now={now} money={money} run={run} compact />
        <div className="jar-sec-head">
          <h2 className="jar-h2">The ladder</h2>
          <div className="tl-seg" role="group" aria-label="Zoom">
            {ZOOMS.map((z) => (
              <button key={z.id} className={zoom === z.id ? 'on' : ''} aria-pressed={zoom === z.id} onClick={() => setZoom(z.id)}>{z.label}</button>
            ))}
          </div>
        </div>
        <Ladder rows={shown} zoom={zoom} money={money} />
      </section>
      <Suspense fallback={null}>
        {JAR_SECTIONS.filter((x) => x.id !== 'momentum').map((x) => (
          <section key={x.id} id={`jar-${x.id}`} className="jar-sec" aria-label={x.label}>
            <h2 className="jar-h2">{x.label}</h2>
            {x.id === 'body' && <HealthPage embedded />}
            {x.id === 'gym' && <GymPage embedded />}
            {x.id === 'longevity' && <LongevityPage embedded />}
          </section>
        ))}
      </Suspense>
    </div>
  )
}
