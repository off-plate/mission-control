/* BUSINESS OVERVIEW (2026-12-03, his pick of three directions: A, the battery).
   One cell per business found, coloured by where it stands now; under it what has been done since
   the first audit, the last seven days, and what is waiting on him.

   His corrections to the prototype: no percentage anywhere (a share of won clients is near zero and
   says nothing), the battery reads as counts of businesses in play and moving; no "In motion"; headings are plain nouns, never a sentence with numbers in it.

   Every number is worked out at runtime from the prospect cards. The Sheet fields /offplate-sync
   sends since 2026-12-03 (auditMade, auditSent, demoBuilt, remindersSent, lastReplyAt, won,
   dropped, followUpOn...) win when present; without them the count falls back to the status and
   the Gmail touches. No client name lives in this file.

   "Contact later" (2026-12-07, his ask, replaces his earlier no-"coming back later" call): one row in
   Next steps bundling every client who said to come back later, from followUpOn, soonest first. */
import { useEffect, useMemo, useState, type CSSProperties } from 'react'
import { useStore } from './store'
import { Band } from './ui'
import * as Icon from './icons'
import type { Prospect } from './types'
import { DROPPED, GAP_DAYS, LOST, MEETING, OFFER, ON_HOLD, REJECTED, TALKING, WATCHING, WON, inSequence, isDead, isReady, stageRank } from './prospectcalc'
import { fmtDay, laterOn, nextText, openClient, sheetDay } from './business'
import { localDateKey } from './util'
import './overview.css'

const DAY = 86_400_000
const noon = (d: string) => Date.parse(`${d}T12:00:00`)
const addDays = (d: string, n: number) => localDateKey(new Date(noon(d) + n * DAY))

/* ---- where each business stands now --------------------------------------- */
type Bucket = 'won' | 'talking' | 'later' | 'chasing' | 'ready' | 'build' | 'audited' | 'prospect' | 'out'
/** Most advanced first: the battery fills from the left with what got furthest. */
const BUCKETS: { id: Bucket; name: string }[] = [
  { id: 'won', name: 'Won' },
  { id: 'talking', name: 'Talking' },
  { id: 'later', name: 'On hold' },
  { id: 'chasing', name: 'Chasing' },
  { id: 'ready', name: 'Demo built, to send' },
  { id: 'build', name: 'Ready for a demo' },
  { id: 'audited', name: 'Audited, not built' },
  { id: 'prospect', name: 'Not audited yet' },
  { id: 'out', name: 'Dropped' },
]
const BNAME = Object.fromEntries(BUCKETS.map((b) => [b.id, b.name])) as Record<Bucket, string>
/** The New prospects tab's statuses, and the ones before the audit. */
const PRE = new Set(['Proposed', 'Approved', 'Prospect', 'Audit to create'])
const rank = (s: string) => (PRE.has(s) ? -1 : stageRank(s))

/** A stage the business reached: the day when it is known, '' when only the fact is. */
type Hit = string | null
const hit = (v: string | undefined, fallback: boolean): Hit => (v ? sheetDay(v) ?? '' : fallback ? '' : null)

interface Facts {
  p: Prospect
  bucket: Bucket
  audited: Hit
  demo: Hit
  sent: Hit
  reached: Hit
  replied: Hit
  won: Hit
  dropped: boolean
  reminders: number
  /** Days of the reminder emails that are known. */
  remindDays: string[]
}

function facts(p: Prospect): Facts {
  const s = p.sheet ?? ({} as NonNullable<Prospect['sheet']>)
  const st = p.stage
  const r = rank(st)
  const dead = isDead(st) || s.dropped === 'yes'
  const firstWork = p.touches.filter((t) => t.step === 'work').map((t) => t.day).sort()[0]
  const auditSent: string | undefined = s.auditSent || firstWork
  const won = hit(s.won, st === WON)
  let bucket: Bucket
  if (won !== null && !dead) bucket = 'won'
  else if (dead) bucket = 'out'
  else if (st === ON_HOLD) bucket = 'later'
  else if (st === TALKING || st === MEETING || st === OFFER) bucket = 'talking'
  else if (r >= rank('Contacted')) bucket = 'chasing'
  else if (st === 'Ready to contact') bucket = 'ready'
  else if (st === 'Build') bucket = 'build'
  else if (st === 'Audited') bucket = 'audited'
  else bucket = 'prospect'
  /* How far a business at Dropped, Lost or Rejected got is only known from the Sheet fields:
     Dropped is ours after the audit, Lost means they were written to, Rejected never got audited. */
  const lost = st === LOST
  const past = (to: string) => !dead && r >= rank(to)
  const touchRem = p.touches.filter((t) => t.step === 'reminder' || t.step === 'personal')
  const stageRem = st === '1st reminder sent' ? 1 : st === '2nd reminder sent (personal)' || st === WATCHING ? 2 : st === 'Letter reminder sent' ? 3 : 0
  const sheetRem = Number.parseInt(s.remindersSent ?? '', 10)
  const reminders = Math.max(Number.isFinite(sheetRem) ? sheetRem : 0, touchRem.length, stageRem)
  const remindDays = touchRem.map((t) => t.day)
  const lastSent = sheetDay(s.lastSentAt)
  if (lastSent && reminders > 0 && lastSent !== sheetDay(auditSent) && !remindDays.includes(lastSent)) remindDays.push(lastSent)
  const emails = Number.parseInt(s.emailsSent ?? '', 10)
  const audited = hit(s.auditMade, past('Audited') || st === DROPPED || lost)
  const sent = hit(auditSent, past('Contacted') || lost)
  return {
    p, bucket, won, reminders, remindDays,
    dropped: dead,
    audited,
    demo: hit(s.demoBuilt, past('Ready to contact') || lost),
    sent,
    reached: (Number.isFinite(emails) && emails > 0) || p.touches.length ? (sheetDay(auditSent) ?? p.touches.map((t) => t.day).sort()[0] ?? '') : sent,
    replied: hit(s.lastReplyAt || p.replied?.day, past(TALKING) || lost),
  }
}

/* ---- the list behind any number ------------------------------------------- */
interface Row { p: Prospect; note?: string; day?: string | null }
interface ListState { title: string; rows: Row[] }

function ListSheet({ list, close }: { list: ListState; close: () => void }) {
  useEffect(() => {
    const esc = (e: KeyboardEvent) => { if (e.key === 'Escape') close() }
    document.addEventListener('keydown', esc)
    return () => document.removeEventListener('keydown', esc)
  }, [close])
  const rows = [...list.rows].sort((a, b) => (b.day ?? '').localeCompare(a.day ?? '') || a.p.name.localeCompare(b.p.name))
  return (
    <div className="biz-scrim" onMouseDown={(e) => { if (e.target === e.currentTarget) close() }}>
      <div className="biz-modal ov-sheet" role="dialog" aria-modal="true" aria-label={list.title}>
        <div className="ov-sheet-head">
          <h2 className="biz-h">{list.title} <span className="biz-count">{rows.length}</span></h2>
          <button className="btn btn-ghost btn-sq" aria-label="Close" onClick={close}><Icon.Close size={16} /></button>
        </div>
        <ul className="ov-rows">
          {rows.map((r, i) => <ListRow key={`${r.p.id}-${i}`} r={r} />)}
          {!rows.length && <li className="empty">None yet.</li>}
        </ul>
      </div>
    </div>
  )
}
function ListRow({ r }: { r: Row }) {
  return (
    <li className="ov-row">
      <div className="biz-main">
        <button className="biz-clink" onClick={() => openClient(r.p.id)}>{r.p.name}</button>
        <span className="biz-sub">{r.note ?? r.p.stage}</span>
      </div>
      {r.day && <span className="ov-day">{fmtDay(r.day)}</span>}
    </li>
  )
}

/* ---- the page --------------------------------------------------------------- */
export function OverviewPage() {
  const { prospects } = useStore()
  const today = localDateKey()
  const weekFrom = addDays(today, -6)
  const all = useMemo(() => prospects.map(facts), [prospects])
  const [pick, setPick] = useState<Bucket | null>(null)
  const [list, setList] = useState<ListState | null>(null)
  const [lit, setLit] = useState(false)
  const [settled, setSettled] = useState(false)
  useEffect(() => {
    let id = requestAnimationFrame(() => { id = requestAnimationFrame(() => setLit(true)) })
    const t = setTimeout(() => setSettled(true), 800)
    return () => { cancelAnimationFrame(id); clearTimeout(t) }
  }, [])

  const order = BUCKETS.map((b) => b.id)
  const cells = [...all].sort((a, b) => order.indexOf(a.bucket) - order.indexOf(b.bucket) || a.p.name.localeCompare(b.p.name))
  const inBucket = (id: Bucket) => all.filter((f) => f.bucket === id)
  const inWeek = (d: string | null | undefined) => !!d && d >= weekFrom && d <= today

  /* Since start: counted from the first audit made. */
  const auditDays = all.map((f) => f.audited).filter((d): d is string => !!d).sort()
  const touchDays = all.flatMap((f) => f.p.touches.map((t) => t.day)).sort()
  const start = auditDays[0] ?? touchDays[0] ?? null
  const latest = (days: (string | null | undefined)[]) => days.filter((d): d is string => !!d).sort().at(-1) ?? null
  type Meter = { l: string; rows: Row[]; v?: number; tone: string; last: string | null; scale?: number }
  const meter = (l: string, key: 'audited' | 'demo' | 'sent' | 'reached' | 'replied' | 'won', tone: string): Meter => {
    const got = all.filter((f) => f[key] !== null)
    return { l, tone, rows: got.map((f) => ({ p: f.p, day: f[key] || null })), last: latest(got.map((f) => f[key])) }
  }
  const remindRows = all.filter((f) => f.reminders > 0)
  const remindTotal = remindRows.reduce((n, f) => n + f.reminders, 0)
  const sentCount = all.filter((f) => f.sent !== null).length
  const dropped = all.filter((f) => f.dropped)
  const N = Math.max(1, all.length)
  const meters: (Meter | 'gap')[] = [
    { l: 'Businesses found', tone: 'found', rows: all.map((f) => ({ p: f.p })), last: null },
    meter('Businesses audited', 'audited', 'navy2'),
    meter('Demos built', 'demo', 'navy2'),
    meter('Audits sent, reached out', 'sent', 'navy'),
    { l: 'Reminders sent', tone: 'lime', v: remindTotal, scale: Math.max(remindTotal, sentCount * 2, 1),
      rows: remindRows.map((f) => ({ p: f.p, note: f.reminders === 1 ? '1 reminder' : `${f.reminders} reminders`, day: latest(f.remindDays) })), last: latest(remindRows.flatMap((f) => f.remindDays)) },
    meter('Replies', 'replied', 'amber'),
    meter('Won', 'won', 'green'),
    'gap',
    { l: 'Dropped', tone: 'coral', rows: dropped.map((f) => ({ p: f.p, note: f.p.lostReason || f.p.stage })), last: null },
  ]

  /* The last seven days, with the days they happened. */
  type Week = { l: string; rows: Row[] }
  const wk = (l: string, key: 'audited' | 'demo' | 'sent' | 'replied' | 'won'): Week =>
    ({ l, rows: all.filter((f) => inWeek(f[key])).map((f) => ({ p: f.p, day: f[key] })) })
  const week: Week[] = [
    wk('Audits made', 'audited'),
    wk('Demos built', 'demo'),
    wk('Audits sent', 'sent'),
    { l: 'Reminders sent', rows: all.flatMap((f) => f.remindDays.filter(inWeek).map((d) => ({ p: f.p, day: d, note: 'Reminder' }))) },
    wk('Replies', 'replied'),
    wk('Won', 'won'),
  ]
  const moved = new Set(week.flatMap((w) => w.rows.map((r) => r.p.id))).size
  const inPlay = all.filter((f) => f.bucket !== 'out' && f.bucket !== 'won').length

  /* Waiting on him, worked out from the data. A client who asked to be contacted later stays out until that day. */
  const open = all.filter((f) => !laterOn(f.p, today) && f.bucket !== 'out')
  const sinceSent = (f: Facts) => { const d = sheetDay(f.p.sheet?.lastSentAt) ?? latest(f.p.touches.map((t) => t.day)); return d ? Math.round((noon(today) - noon(d)) / DAY) : -1 }
  const next: Week[] = [
    { l: 'Replies to answer', rows: open.filter((f) => f.p.replied || (f.p.sheet?.nextOn === 'me' && f.p.sheet?.lastReplyAt && f.bucket === 'talking')).map((f) => ({ p: f.p, day: f.replied, note: nextText(f.p) || undefined })) },
    { l: 'Follow-ups due', rows: open.filter((f) => { const d = sheetDay(f.p.sheet?.followUpOn); return !!d && d <= today }).map((f) => ({ p: f.p, day: sheetDay(f.p.sheet?.followUpOn), note: nextText(f.p) || undefined })) },
    /* Asked to be contacted later ("ozvěte se v lednu"): every one of them, dated or not, soonest first. Not filtered by `open`, which hides them until their day. */
    { l: 'Contact later', rows: all.filter((f) => f.bucket !== 'out' && (f.p.stage === ON_HOLD || !!laterOn(f.p, today)))
      .sort((a, b) => (sheetDay(a.p.sheet?.followUpOn) ?? '9999').localeCompare(sheetDay(b.p.sheet?.followUpOn) ?? '9999') || a.p.name.localeCompare(b.p.name))
      .map((f) => ({ p: f.p, day: sheetDay(f.p.sheet?.followUpOn), note: nextText(f.p) || undefined })) },
    { l: 'Reminders due', rows: open.filter((f) => isReady(f.p, today) || (inSequence(f.p) && f.p.stage !== WATCHING && f.reminders < 2 && sinceSent(f) >= GAP_DAYS && !!f.p.sheet?.lastSentAt)).map((f) => ({ p: f.p, day: sheetDay(f.p.sheet?.lastSentAt) ?? latest(f.p.touches.map((t) => t.day)), note: nextText(f.p) || (f.reminders ? 'Second reminder' : 'First reminder') })) },
    { l: 'Last reminder due', rows: open.filter((f) => /^Email 4 due/.test(f.p.sheet?.nextStep ?? '')).map((f) => ({ p: f.p, day: sheetDay(f.p.sheet?.lastSentAt), note: 'Personal email, nobody replied' })) },
    { l: 'Last reminder coming', rows: open.filter((f) => /^Email 4 on /.test(f.p.sheet?.nextStep ?? '')).map((f) => ({ p: f.p, day: (f.p.sheet?.nextStep ?? '').slice(-10), note: 'Personal email, nobody replied' })) },
    { l: 'Reminders coming', rows: open.filter((f) => /^Email [23] on /.test(f.p.sheet?.nextStep ?? '')).map((f) => ({ p: f.p, day: (f.p.sheet?.nextStep ?? '').slice(-10), note: (f.p.sheet?.nextStep ?? '').slice(0, 7) })) },
    { l: 'Email 1 to send', rows: inBucket('ready').filter((f) => !laterOn(f.p, today)).map((f) => ({ p: f.p, day: f.demo })) },
    { l: 'Demos to build', rows: inBucket('build').map((f) => ({ p: f.p, day: f.audited })) },
    { l: 'Audits to make', rows: all.filter((f) => f.p.stage === 'Audit to create').map((f) => ({ p: f.p })) },
  ].filter((w) => w.rows.length)

  const pickBucket = (id: Bucket) => setPick(pick === id ? null : id)
  const picked = pick ? inBucket(pick) : []
  const days = (rows: Row[]) => [...new Set(rows.map((r) => r.day).filter((d): d is string => !!d))].sort().map(fmtDay).join(', ')

  return (
    <div className={`page biz ov${lit ? ' is-lit' : ''}`}>
      <Band title="Overview" />

      <section className="ov-card ov-batt" aria-label="Pipeline">
        <div className="ov-bhead">
          <h2 className="biz-h">Pipeline</h2>
          <div className="ov-read">
            <span><b>{inPlay}</b>in play</span>
            <span><b>{moved}</b>moved in the last 7 days</span>
            {inBucket('won').length > 0 && <span><b>{inBucket('won').length}</b>won</span>}
          </div>
        </div>
        <div className="ov-bt">
          <div className={`ov-cells${pick ? ' is-focus' : ''}`} style={{ '--rows': Math.max(4, Math.ceil(all.length / 40)), '--rows-ph': Math.max(8, Math.ceil(all.length / 18)) } as CSSProperties}>
            {cells.map((f, i) => (
              <button key={f.p.id} className={`ov-c is-${f.bucket}${pick === f.bucket ? ' is-hl' : ''}`} title={`${f.p.name}: ${f.p.stage}`} aria-label={`${f.p.name}, ${BNAME[f.bucket]}`}
                style={settled ? undefined : { transitionDelay: `${Math.min(i * 2, 300)}ms` }} onClick={() => pickBucket(f.bucket)} tabIndex={-1} />
            ))}
            {!all.length && <span className="ov-none">No businesses yet. They arrive with the next /offplate-sync.</span>}
          </div>
          <span className="ov-cap" aria-hidden="true" />
        </div>
        <div className="ov-legend" role="group" aria-label="Where they stand">
          {BUCKETS.map((b) => (
            <button key={b.id} className="ov-lg" aria-pressed={pick === b.id} onClick={() => pickBucket(b.id)}>
              <i className={`ov-sw is-${b.id}`} />{b.name}<em>{inBucket(b.id).length}</em>
            </button>
          ))}
        </div>
        {pick && (
          <div className="ov-picked">
            <ul className="ov-rows">
              {picked.sort((a, b) => a.p.name.localeCompare(b.p.name)).map((f) => <ListRow key={f.p.id} r={{ p: f.p, note: nextText(f.p) || f.p.stage, day: laterOn(f.p, today) }} />)}
              {!picked.length && <li className="empty">None right now.</li>}
            </ul>
          </div>
        )}
      </section>

      <div className="ov-grid">
        <section className="ov-card" aria-label="Since start">
          <div className="ov-shead">
            <h2 className="biz-h">Since start</h2>
            {start && <span className="ov-chip">{new Date(noon(start)).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' })}</span>}
          </div>
          <div className="ov-meters">
            {meters.map((m, i) => {
              if (m === 'gap') return <div key={i} className="ov-gap" />
              const v = m.v ?? m.rows.length
              const scale = m.scale ?? N
              return (
                <button key={m.l} className="ov-m" onClick={() => setList({ title: m.l, rows: m.rows })}>
                  <span className="ov-ml">{m.l}</span>
                  <span className="ov-track">
                    <span className={`ov-fill is-${m.tone}`} style={{ '--s': Math.min(1, v / scale), transitionDelay: `${i * 30}ms` } as CSSProperties} />
                    <span className="ov-seg" style={{ '--u': `${(100 * Math.ceil(scale / 36)) / scale}%` } as CSSProperties} />
                  </span>
                  <span className="ov-mv">{v}</span>
                  <span className="ov-md">{m.last ? `last ${fmtDay(m.last)}` : ''}</span>
                </button>
              )
            })}
          </div>
        </section>

        <div className="ov-side">
          <section className="ov-card" aria-label="This week">
            <div className="ov-shead">
              <h2 className="biz-h">This week</h2>
              <span className="ov-chip">{fmtDay(weekFrom)} to {fmtDay(today)}</span>
            </div>
            <div className="ov-ks">
              {week.map((w) => (
                <button key={w.l} className="ov-k" disabled={!w.rows.length} onClick={() => setList({ title: w.l, rows: w.rows })}>
                  <span>{w.l}{w.rows.length > 0 && <small>{days(w.rows)}</small>}</span><b>{w.rows.length}</b>
                </button>
              ))}
            </div>
          </section>
          <section className="ov-card" aria-label="Next steps">
            <h2 className="biz-h">Next steps</h2>
            <div className="ov-ks">
              {next.map((w) => (
                <button key={w.l} className="ov-k" onClick={() => setList({ title: w.l, rows: w.rows })}>
                  <span>{w.l}{w.rows.some((r) => r.day) && <small>{days(w.rows.slice(0, 4))}</small>}</span><b>{w.rows.length}</b>
                </button>
              ))}
              {!next.length && <div className="empty">Nothing is waiting on you.</div>}
            </div>
          </section>
        </div>
      </div>
      {list && <ListSheet list={list} close={() => setList(null)} />}
    </div>
  )
}
