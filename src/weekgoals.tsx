/* THIS WEEK'S GOALS, on Plan (his ask, 2026-11-02). Plan showed one day and a
   to-do list, so the things a week is FOR ("reach out to 100 clients", "build
   the Off-Plate site") had no home and could only be done in one sitting or not
   at all. These are the Goals page's own weekly goals, not a second system:
   adding one here adds it there, and a number logged there shows here. What
   this adds is TODAY'S SHARE, so a big target is paid down a little each day
   (he picked this shape from three working versions, the "Today focus" one). */
import { useEffect, useState } from 'react'
import * as Icon from './icons'
import { useStore } from './store'
import { Dropdown } from './ui'
import { ICONS, colorFor, fmt, guessIcon, HkRing, tileSize } from './hkparts'
import { goalCurrent, keptDaysIn, type Goal } from './types'
import { goalPeriodKey, goalPeriodRange, localDateKey, shiftPeriodKey } from './util'

const daysBetween = (a: string, b: string): number =>
  Math.round((new Date(`${b}T00:00:00`).getTime() - new Date(`${a}T00:00:00`).getTime()) / 86400000)

/* Big targets get a bigger step; a three-part goal only needs the +1. */
const stepsFor = (target: number): number[] => (target >= 50 ? [1, 10] : target >= 15 ? [1, 5] : [1])

/* Where each goal stood when the day began, so "today's share" and "added
   today" mean something. A view of the day, not his data: it lives on this
   device only and is rebuilt the first time a new day is seen. A goal set up
   during the day starts from where it was first seen. */
const DAYSTART_KEY = 'mc:goal-daystart'
type DayStart = { day: string; v: Record<string, number> }
const readDayStart = (): DayStart | null => {
  try { const x = JSON.parse(localStorage.getItem(DAYSTART_KEY) ?? 'null'); return x && typeof x.day === 'string' && x.v ? x : null } catch { return null }
}

export interface GoalDay {
  goal: Goal
  cur: number
  /** What today owes the week: the rest of the target spread over the days left. */
  share: number
  /** What moved since the day began. */
  added: number
  done: boolean
}

/** This week's running goals, in view, with today's share worked out. */
export function useWeekGoals(): { rows: GoalDay[]; key: string; from: string; to: string } {
  const { goals, habits, habitLog, slips, focusSessions, inView } = useStore()
  const today = localDateKey()
  const key = goalPeriodKey('weekly')
  const range = goalPeriodRange('weekly', key)
  const week = goals.filter((g) => g.timeframe === 'weekly' && g.periodKey === key && !g.closed && inView(g.space))
  const curOf = (g: Goal) => goalCurrent(g, habits, habitLog, range, slips, focusSessions)
  const stored = readDayStart()
  const base = stored?.day === today ? stored.v : {}
  const missing = week.some((g) => base[g.id] === undefined)
  useEffect(() => {
    if (!missing) return
    const next: DayStart = { day: today, v: { ...base } }
    for (const g of week) if (next.v[g.id] === undefined) next.v[g.id] = curOf(g)
    try { localStorage.setItem(DAYSTART_KEY, JSON.stringify(next)) } catch { /* private mode */ }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [missing, today])
  const daysLeft = Math.max(1, daysBetween(today, range.to) + 1)
  const rows = week.map((g) => {
    const cur = curOf(g)
    const start = base[g.id] ?? cur
    return {
      goal: g, cur,
      share: Math.max(1, Math.ceil(Math.max(0, g.target - start) / daysLeft)),
      added: Math.max(0, cur - start),
      done: cur >= g.target,
    }
  })
  return { rows, key, from: range.from, to: range.to }
}

function GoalRow({ row, today }: { row: GoalDay; today: string }) {
  const { bumpGoal, updateGoal, deleteGoal } = useStore()
  const { goal, cur, share, added, done } = row
  const [typing, setTyping] = useState(false)
  const [val, setVal] = useState('')
  const auto = !!goal.habitId
  const left = Math.max(0, share - added)
  const pct = Math.min(100, Math.round((cur / Math.max(1, goal.target)) * 100))
  const unit = goal.unit ? ` ${goal.unit}` : ''
  /* "1 hour", not "1 hours". */
  const one = (n: number) => (n === 1 && unit.endsWith('s') ? unit.slice(0, -1) : unit)
  const commit = () => {
    const n = Math.round(Number(val))
    if (Number.isFinite(n) && n >= 0) updateGoal(goal.id, { current: Math.min(goal.target, n), touchedAt: today })
    setTyping(false)
  }
  /* THE HABITS & GOALS CARD (his ask, 2026-11-03): the goal looks here the
     way it looks on its own page, icon, colour, ring and tiles, with this
     page's one addition, today's share, as its line. */
  const c = colorFor(goal.id, goal.color)
  const Ico = ICONS[goal.icon ?? guessIcon(goal.name, 'flag')] ?? Icon.Flag
  const size = tileSize(goal.target)
  const f = cur / Math.max(1, goal.target)
  /* TWO ROWS, NO MORE (his ask, 2026-11-05): the same card, folded. Row one is
     the icon, the name with today's share, the count and the ring; row two is
     the week as one line of dots with the step buttons. The dots stretch to
     twenty at most, so a big target never wraps into a block. */
  const lineSize = Math.max(size, Math.ceil(goal.target / 20))
  const dots = Math.ceil(goal.target / lineSize), dotsOn = Math.floor(cur / lineSize)
  const dotsPace = Math.floor(Math.min(goal.target, cur + left) / lineSize)
  return (
    <article className={`hk-card wg-card is-compact${done ? ' is-done' : ''}`} style={{ ['--c' as string]: c }}>
      {/* The title is never cut (his report, 2026-11-05: "I cannot see the title").
          Row one is icon, the whole name and the ring; the count and today's share
          sit under the name, the dots and steps are row two. */}
      <div className="wg-r1">
        <span className="hk-ico is-small"><Ico size={17} /></span>
        <div className="wg-name">
          <span className="wg-title">{goal.name}</span>
          <span className="wg-line">
            {typing ? (
              <input className="est-input mono wg-num" type="number" min={0} max={goal.target} autoFocus value={val}
                aria-label={`Progress on ${goal.name}`}
                onChange={(e) => setVal(e.target.value)} onBlur={commit}
                onKeyDown={(e) => { if (e.key === 'Enter') commit(); if (e.key === 'Escape') setTyping(false) }} />
            ) : (
              <button className="wg-count" disabled={auto}
                title={auto ? 'Counts itself from a habit' : 'Click to set the number yourself'}
                onClick={() => { setVal(String(cur)); setTyping(true) }}>
                <b>{fmt(cur)}</b><span>/ {fmt(goal.target)}{unit}</span>
              </button>
            )}
            <span className="wg-share">
              {done ? <b>done for the week</b> : left === 0 ? <b>today's share done</b> : <><b>{fmt(left)}{one(left)} more</b> today</>}
            </span>
          </span>
        </div>
        <span className="wg-tools">
          {!auto && !done && stepsFor(goal.target).filter((x) => x > 1).map((x) => (
            <button key={x} className="wg-step" aria-label={`Add ${x} to ${goal.name}`} onClick={() => bumpGoal(goal.id, x)}>+{x}</button>
          ))}
          {auto ? (
            <HkRing f={f} c={c} size={32} w={3.5}><span className="hk-ringnum">{pct}%</span></HkRing>
          ) : (
            <button className="hk-act is-ring" disabled={done} aria-label={`Add 1 to ${goal.name}`} onClick={() => bumpGoal(goal.id, 1)}>
              <HkRing f={f} c={c} size={32} w={3.5}><Icon.Plus size={14} /></HkRing>
            </button>
          )}
          <Dropdown label={`Options for ${goal.name}`}>
            <button role="menuitem" className="danger" onClick={() => deleteGoal(goal.id)}>Delete</button>
          </Dropdown>
        </span>
      </div>
      <div className="wg-r2">
        <div className="hk-tiles is-goal" style={{ gridTemplateColumns: `repeat(${dots}, minmax(0, 1fr))` }} aria-label={`${fmt(cur)} of ${fmt(goal.target)}`}>
          {Array.from({ length: dots }, (_, i) => <i key={i} className={i < dotsOn ? 'f' : i < dotsPace ? 'pace' : ''} />)}
        </div>
      </div>
    </article>
  )
}

/* SKILL RUNS (his ask, 2026-12-15): the three Claude skills he runs by habit,
   /offplate-sync, /revolut-sync and /doomscrolling-news, sit above the goals as
   one line of chips. They are ordinary daily habits named "Run /<skill>", so
   they are on the Habits page too and count toward Momentum. Nothing here is
   ticked by hand: each skill ticks its own habit through the Mission Control
   connector (tick_habit) when it finishes, so the chip shows what actually ran
   today. A habit is a skill run when its name matches, no extra field. */
const RUN_HABIT = /^Run \/[\w-]+$/

function RunHabits() {
  const { habits, habitLog, inView } = useStore()
  const today = localDateKey()
  const runs = habits.filter((h) => RUN_HABIT.test(h.name) && !h.archivedAt && inView(h.space))
  if (!runs.length) return null
  return (
    <ul className="wg-runs" aria-label="Skill runs today">
      {runs.map((h) => {
        const done = keptDaysIn(habitLog, h.id, today, today).has(today)
        return (
          <li key={h.id} className={`wg-run${done ? ' is-done' : ''}`} style={{ ['--c' as string]: colorFor(h.id, h.color) }}
            title={done ? 'Ran today' : 'Ticks itself when the skill finishes'}>
            <span className="wg-run-dot">{done && <Icon.Check size={12} />}</span>
            {h.name.replace(/^Run /, '')}
          </li>
        )
      })}
    </ul>
  )
}

export function WeekGoals() {
  const { goals, inView, space, addGoal, repeatGoal } = useStore()
  const { rows, key } = useWeekGoals()
  const [adding, setAdding] = useState(false)
  const [name, setName] = useState('')
  const [target, setTarget] = useState('')
  const today = localDateKey()
  /* Last week's hand-logged goals he did not finish, one tap to set them again. */
  const lastKey = shiftPeriodKey('weekly', -1)
  const carry = goals.filter((g) => g.timeframe === 'weekly' && g.periodKey === lastKey && g.closed && g.closed.final < g.target && !g.habitId && inView(g.space)
    && !rows.some((r) => r.goal.name === g.name))

  const save = () => {
    const n = Math.round(Number(target))
    if (!name.trim() || !(n > 0)) return
    addGoal({ space, name: name.trim(), current: 0, target: n, unit: '', note: '', timeframe: 'weekly', category: 'work', periodKey: key })
    setName(''); setTarget(''); setAdding(false)
  }

  return (
    <section className="weekgoals hk" aria-label="This week's goals">
      <div className="pf-head">
        <h2 className="pf-h2">This week</h2>
        <button className="wg-act" aria-expanded={adding} onClick={() => setAdding((v) => !v)}>
          <Icon.Plus size={12} /> Goal
        </button>
      </div>
      <RunHabits />
      {carry.length > 0 && (
        <button className="wg-act wg-carry" onClick={() => carry.forEach((g) => repeatGoal(g.id))}>
          Carry over {carry.length} from last week
        </button>
      )}
      {adding && (
        <div className="wg-add">
          <input className="textinput" placeholder="Reach out to clients" value={name} autoFocus
            aria-label="Goal for this week" onChange={(e) => setName(e.target.value)}
            onKeyDown={(e) => { if (e.key === 'Enter') save(); if (e.key === 'Escape') setAdding(false) }} />
          <div className="wg-add-row">
            <input className="textinput wg-target mono" type="number" min={1} inputMode="numeric" placeholder="100" value={target}
              aria-label="How many" onChange={(e) => setTarget(e.target.value)}
              onKeyDown={(e) => { if (e.key === 'Enter') save() }} />
            <button className="btn btn-primary" disabled={!name.trim() || !(Number(target) > 0)} onClick={save}>Add</button>
          </div>
        </div>
      )}
      {rows.length === 0 && !adding && (
        <p className="col-note">No goal for this week yet. Add the one thing the week is for, with a number.</p>
      )}
      {rows.map((r) => <GoalRow key={r.goal.id} row={r} today={today} />)}
    </section>
  )
}
