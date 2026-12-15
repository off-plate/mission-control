/* Why this file exists: the state syncs as ONE blob, and twice in one weekend a
   staler copy of it overwrote a newer one, taking a finished routine and an
   evening of focus with it. A phone tab left open since the afternoon saves
   once, and the night's work is gone, remotely at once and locally on the next
   boot, because boot hydrated the remote blob over localStorage wholesale.

   The rule: WORK IS NEVER THE LOSER.

   The first version of this file united the dated LOGS and let everything else
   follow the side that saved last. That was still wholesale for tasks, habits,
   goals, routines and notes: add a task on the phone, add another on the
   laptop, and whichever saved second replaced the other's whole list. Two tabs
   of one browser did it to each other just as happily. So every collection is
   now merged ROW BY ROW, by its own identity.

   Which raises the only hard question a mergeable store has: if both sides are
   united, how does anything ever get deleted? A row missing from one side is
   indistinguishable from a row the other side has not seen yet. So deletion is
   recorded rather than inferred. The graveyard carries the key of everything
   deliberately deleted, it survives the merge like any other fact, and a buried
   key is dropped from both sides. Undo digs it back up.

   What still loses: two devices editing the SAME row. That row is one thing and
   the later edit wins it. Nothing else here is a conflict.

   Notes are the exception, because a note is not a field he can retype: see
   resolveNote, where a body that loses is kept on the note instead of dropped. */

export type Row = Record<string, unknown>

/** How many past bodies a note remembers. One entry per keystroke, so this is
 *  a few seconds of fast typing, not a few edits. It is a backstop now rather
 *  than the main defence: see the device check in resolveNote. */
export const HIST = 60

/** This install, so a note can tell its own earlier self from another device.
 *  Stable for the life of the browser profile; a fresh profile is genuinely a
 *  different device and should be treated as one. */
const DEVICE_KEY = 'mc-device'
let cachedDevice: string | null = null
export function deviceId(): string {
  if (cachedDevice) return cachedDevice
  try {
    const found = localStorage.getItem(DEVICE_KEY)
    if (found) return (cachedDevice = found)
    const made = `d${Date.now().toString(36)}${Math.random().toString(36).slice(2, 8)}`
    localStorage.setItem(DEVICE_KEY, made)
    return (cachedDevice = made)
  } catch {
    // Private mode with no storage: one id for this session is still better
    // than none, since it is stable for as long as the tab is open.
    return (cachedDevice = 'd-session')
  }
}

/** A human name for this device, so the other ones can say where a change came
 *  from. Derived, never asked for: a setting he has to fill in is a setting that
 *  stays empty, and then the indicator says "from unknown" forever.
 *
 *  Coarse on purpose. "iPhone" is the whole of what he needs to know; parsing a
 *  user agent for a model number is a losing game and tells him nothing extra. */
export function deviceName(): string {
  try {
    const ua = navigator.userAgent
    if (/iPhone/.test(ua)) return 'iPhone'
    if (/iPad/.test(ua)) return 'iPad'
    if (/Android/.test(ua)) return 'Android'
    if (/Macintosh/.test(ua)) return 'the Mac'
    if (/Windows/.test(ua)) return 'Windows'
    return 'another device'
  } catch { return 'another device' }
}

/** Who wrote the copy of the state you are holding. Stamped on every save and
 *  read by every OTHER device, which is the only thing it is for. It rides in
 *  the blob rather than in a table because there is no table: the whole app is
 *  one row, and this is one more field on it. */
export interface LastWrite { dev: string; name: string; at: number }

/** What happened to a key, and when. `undone` is an un-delete: a tombstone can
 *  only ever be ADDED across devices, so without a dated opposite an undo on
 *  this device is overturned the moment another device that still holds the
 *  tombstone saves anything at all. Latest word per key wins. */
export interface Tomb { k: string; at: number; undone?: boolean }

interface BlobState {
  savedAt?: number
  schema?: string
  records?: Record<string, number>
  removedSeeds?: string[]
  graveyard?: Tomb[]
  twoLives?: Record<string, string>
  reels?: string[]
  [k: string]: unknown
}

/** Identity per dated log, so the union never duplicates what both sides agree
 *  on. These rows are the record of what he actually did. */
const LOG_KEYS: Record<string, (r: Row) => string> = {
  focusSessions: (r) => `focusSessions:${r.id}`,
  ledger: (r) => `ledger:${r.id}`,
  habitLog: (r) => `habitLog:${r.habitId}|${r.day}|${r.src ?? ''}`,
  routineLog: (r) => `routineLog:${r.routineId}|${r.periodKey}|${r.run ?? 0}|${r.day}`,
  stepLog: (r) => `stepLog:${r.routineId}|${r.stepId}|${r.at ?? r.day}`,
  stepTicks: (r) => `stepTicks:${r.routineId}|${r.stepId}|${r.day}`,
  slips: (r) => `slips:${r.habitId}|${r.day}`,
  /* One sealed tally per day. Was newer-blob-wins, so a device saving later
     without a day's row deleted it everywhere (audit 2026-10-04). */
  dayLog: (r) => `dayLog:${r.date}`,
}

/** Identity per collection of things he made. Everything here is created with a
 *  unique id, so the id IS the identity and two sides can be united safely. */
const ENTITY_KEYS: Record<string, (r: Row) => string> = {
  tasks: (r) => `tasks:${r.id}`,
  habits: (r) => `habits:${r.id}`,
  goals: (r) => `goals:${r.id}`,
  routines: (r) => `routines:${r.id}`,
  projects: (r) => `projects:${r.id}`,
  ideas: (r) => `ideas:${r.id}`,
  notes: (r) => `notes:${r.id}`,
  ideaBoard: (r) => `ideaBoard:${r.id}`,
  reminders: (r) => `reminders:${r.id}`,
  reminderLists: (r) => `reminderLists:${r.id}`,
  prompts: (r) => `prompts:${r.id}`,
  people: (r) => `people:${r.id}`,
  personBonds: (r) => `personBonds:${r.id}`,
  personContacts: (r) => `personContacts:${r.id}`,
  prospects: (r) => `prospects:${r.id}`,
  gymGoals: (r) => `gymGoals:${r.id}`,
  countdowns: (r) => `countdowns:${r.id}`,
  invoices: (r) => `invoices:${r.id}`,
  invoiceClients: (r) => `invoiceClients:${r.id}`,
  invoiceProfile: (r) => `invoiceProfile:${r.id}`,
  noteFolders: (r) => `noteFolders:${r.id}`,
  coachSessions: (r) => `coachSessions:${r.id}`,
  assistantLog: (r) => `assistantLog:${r.id}`,
}

const ALL_KEYS: Record<string, (r: Row) => string> = { ...LOG_KEYS, ...ENTITY_KEYS }

/** FNV-1a over a body, short and stable. Not security, just identity: two
 *  devices must agree on the hash of the same text without exchanging it. */
export function bodyHash(s: string): string {
  let h = 0x811c9dc5
  for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 0x01000193) }
  return (h >>> 0).toString(36)
}

/* A note is the one row where "the newer side wins" is not good enough. Every
   other row is a handful of fields he can retype in seconds; a note is the
   paragraph he wrote on the train, and losing it silently is the whole reason
   this file exists.

   The hard part is telling apart two cases that look identical in a blob:
   this device simply has not received the other's edit yet, and both devices
   edited since they last agreed. Declaring a conflict on the first would put a
   scary banner on a note every time an ordinary save propagates. So each note
   carries the hashes of the bodies it has already had. If the losing body is
   one of the winner's ancestors, the loser is merely behind, and the newer
   text stands alone. If it is not, they genuinely diverged, and the loser's
   body is kept on the note rather than thrown away. */
function resolveNote(a: Row, b: Row): Row {
  const at = (r: Row) => (typeof r.updatedAt === 'number' ? r.updatedAt : 0)
  const [win, lose] = at(b) > at(a) ? [b, a] : [a, b]
  const wb = String(win.body ?? '')
  const lb = String(lose.body ?? '')
  const hist = [...new Set([...(lose.hist as string[] ?? []), ...(win.hist as string[] ?? [])])].slice(-HIST)
  const out: Row = { ...win, hist }
  /* A conflict already on either side outlives this merge: it is unanswered
     work, and only he closes it. */
  const kept = (win.conflict ?? lose.conflict) as { body: string; at: number } | undefined
  if (kept) out.conflict = kept
  if (wb === lb || !lb) return out

  /* The banner says "another device". So one device can never conflict with
     ITSELF, and this is the check that makes that true.

     It was reported as a note raising the banner seconds after it was first
     typed, on a note that had never been opened anywhere else, and it was
     real. Every save pushes to Supabase, and every push merges the pushed
     copy against the remote head, which on a single device is that same
     device's own push from a moment ago. The ancestor test below should have
     recognised it, but `hist` records one entry per KEYSTROKE and is capped,
     so typing a sentence between two pushes rolls the older body off the end
     of its own history. The merge then sees an unfamiliar body and calls it
     divergence. */
  if (win.dev && lose.dev && win.dev === lose.dev) return out

  // The loser is an ancestor of the winner: ordinary propagation, nothing lost.
  if (hist.includes(bodyHash(lb))) return out
  /* Or it is one, without the hash to prove it: pure appending, which is what
     writing a note IS. Covers notes written before devices were stamped, and
     any history that has rolled over. */
  if (wb.startsWith(lb)) return out
  // Two lineages. Keep the newer text as the note and the older text beside it.
  if (!kept || kept.body !== lb) out.conflict = { body: lb, at: at(lose) }
  return out
}

/* Row stamps (2026-12-14). Tasks, ideas, goals and projects carried no "changed at", so a stale device that
   saved later beat a row completed elsewhere. `stampRows` gives a row a stamp only when its content changed.
   `trust` = the rows just arrived from somewhere else (or this is the first look): keep the stamp they carry
   and never invent "now" for work this device did not do. */
export interface StampEntry { sig: string; at: number }
const stampSig = (r: Row): string => JSON.stringify({ ...r, updatedAt: undefined })
export function stampRows(prev: Map<string, StampEntry>, rows: Row[], keyOf: (r: Row) => string, now: number, trust: boolean): { rows: Row[]; next: Map<string, StampEntry> } {
  const next = new Map<string, StampEntry>()
  const out = rows.map((r) => {
    if (!r || typeof r !== 'object') return r
    const k = keyOf(r), sig = stampSig(r), had = prev.get(k)
    const carried = typeof r.updatedAt === 'number' ? r.updatedAt : 0
    const at = had && had.sig === sig ? Math.max(had.at, carried) : trust ? carried : now
    next.set(k, { sig, at })
    return at === carried ? r : { ...r, updatedAt: at }
  })
  return { rows: out, next }
}

/** Fields where being on the newer side is not enough to win outright. */
/* A habit row from a device that slept through a week seal. `history` is not
 *  an authored field, it is a twelve-week cache of habitLog that roll() appends
 *  to ONCE and then stamps lastRollDay so it can never seal that week again. So
 *  a stale row winning this merge deletes a sealed week permanently, even though
 *  the ticks it was counted from are still right there in habitLog. The side
 *  that has sealed more weeks knows more, whichever side saved last, and the
 *  week strip is the union: a day either side saw kept, was kept. */
function resolveHabit(win: Row, lose: Row, buried?: Set<string>): Row {
  const out = { ...win }
  const wh = Array.isArray(win.history) ? (win.history as number[]) : []
  const lh = Array.isArray(lose.history) ? (lose.history as number[]) : []
  if (lh.length > wh.length) out.history = lh
  const wd = Array.isArray(win.days) ? (win.days as boolean[]) : []
  const ld = Array.isArray(lose.days) ? (lose.days as boolean[]) : []
  /* `days` is a seven-day CACHE of habitLog, and the union below is why an
     untick would not stick: whichever side still held the day kept handing it
     back, so unticking could never win no matter which device saved last.

     The union still earns its place. A device that slept through a day would
     otherwise drop a tick it never saw. So the union stands EXCEPT where the
     day has been buried: a tombstone is him saying "I did not do this", which
     is a fact, and it outranks a stale cache on the other side. */
  if (wd.length === 7 && ld.length === 7) {
    out.days = wd.map((v, i) => {
      if (v) return true
      if (!ld[i]) return false
      const day = dayOfWeekKeyFor(i)
      return buried?.has(`habitLog:${String(win.id)}|${day}|`) ? false : true
    })
  }
  return out
}

/** Mon=0..Sun=6 to the date of that day in the current ISO week, matching the
 *  key habitLog rows are written under. Kept here rather than imported so this
 *  file stays free of app state and can be tested on its own. */
function dayOfWeekKeyFor(i: number, now = new Date()): string {
  const d = new Date(now)
  d.setDate(d.getDate() - ((d.getDay() + 6) % 7) + i)
  const p = (n: number) => String(n).padStart(2, '0')
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`
}

/* A person or a link edited on two devices: the edit made last stands, not the
   one on whichever device happened to save last. */
const byUpdatedAt = (a: Row, b: Row): Row => (Number(b.updatedAt ?? 0) > Number(a.updatedAt ?? 0) ? b : a)
const RESOLVE: Record<string, (a: Row, b: Row, buried?: Set<string>) => Row> = { notes: resolveNote, reminders: byUpdatedAt, tasks: byUpdatedAt, ideas: byUpdatedAt, goals: byUpdatedAt, projects: byUpdatedAt, habits: resolveHabit, people: byUpdatedAt, personBonds: byUpdatedAt, prospects: byUpdatedAt, gymGoals: byUpdatedAt, countdowns: byUpdatedAt, invoices: byUpdatedAt, invoiceClients: byUpdatedAt, invoiceProfile: byUpdatedAt }

/** The key a row is buried under, so the store can bury or dig up the same
 *  thing this file will look for. */
export function rowKey(field: string, row: Row): string {
  const f = ALL_KEYS[field]
  return f ? f(row) : `${field}:${String(row.id)}`
}

/** Merge two serialized states. Every collection is the union of both sides by
 *  row identity, a row both sides hold takes the newer side's version, and
 *  anything in either graveyard is dropped. Falls back to `a` when anything is
 *  off, because a merge that cannot be trusted must not be the one that wins. */
/* Three-way merge (2026-11-22). `base` is the copy the saving device (side a) last SAW from the
   server. Without it, the newer savedAt wins every row and scalar, and a device stamps savedAt when it
   SAVES, so a stale device (a background tab that never pulled) became "newer" and undid work done
   elsewhere: his ticks and running focus, written from the sidebar through the connector, vanished.
   With a base: whatever side a did not change since base takes side b's version. Real conflicts (both
   changed it) still go to the newer save, as before. No base = the two-way merge, unchanged. */
export function mergeStates(a: string, b: string, base?: string | null): string {
  const two = mergeTwo(a, b)
  if (!base) return two
  try {
    const A = JSON.parse(a) as BlobState, B = JSON.parse(b) as BlobState, O = JSON.parse(base) as BlobState
    const out = JSON.parse(two) as BlobState
    if (!A || !B || !O || !out || A.schema !== B.schema || O.schema !== A.schema) return two
    const same = (x: unknown, y: unknown) => JSON.stringify(x) === JSON.stringify(y)
    // keyed rows: a row side a left as it was in base takes side b's row
    for (const [field, keyOf] of Object.entries(ALL_KEYS)) {
      if (!Array.isArray(out[field]) || !Array.isArray(B[field])) continue
      const inA = new Map(((A[field] as Row[]) ?? []).filter((r) => r && typeof r === 'object').map((r) => [keyOf(r), r]))
      const inO = new Map(((O[field] as Row[]) ?? []).filter((r) => r && typeof r === 'object').map((r) => [keyOf(r), r]))
      const inB = new Map(((B[field] as Row[]) ?? []).filter((r) => r && typeof r === 'object').map((r) => [keyOf(r), r]))
      out[field] = (out[field] as Row[]).map((r) => {
        const k = keyOf(r), b = inB.get(k)
        return b && inA.has(k) && inO.has(k) && same(inA.get(k), inO.get(k)) ? b : r
      })
    }
    // plain fields (activeFocus and the like): unchanged on side a since base = side b's value
    const skip = new Set([...Object.keys(ALL_KEYS), 'schema', 'savedAt', 'lastWrite', 'graveyard', 'removedSeeds', 'records', 'twoLives'])
    for (const f of new Set([...Object.keys(B), ...Object.keys(O)])) {
      if (skip.has(f)) continue
      if (same(A[f], O[f]) && !same(A[f], B[f])) { if (B[f] === undefined) delete out[f]; else out[f] = B[f] }
    }
    return JSON.stringify(out)
  } catch { return two }
}

function mergeTwo(a: string, b: string): string {
  /* Each side is parsed on its own, so one unreadable blob leaves the readable
     one standing instead of taking it down with it. */
  const read = (j: string): BlobState | null => {
    try { const o = JSON.parse(j) as BlobState; return o && typeof o === 'object' ? o : null } catch { return null }
  }
  try {
    const A = read(a)
    const B = read(b)
    if (!A) return B ? b : a
    if (!B) return a
    // Different schemas cannot be merged row-wise; the newer one stands alone.
    if (A.schema !== B.schema) return (A.savedAt ?? 0) >= (B.savedAt ?? 0) ? a : b
    const newer = (A.savedAt ?? 0) >= (B.savedAt ?? 0) ? A : B
    const older = newer === A ? B : A
    const out: BlobState = { ...newer }

    /* The graveyard is itself a fact each side may know only half of, and the
       last word about a key is the one that counts: deleted, or dug back up. */
    const word = new Map<string, Tomb>()
    for (const t of [...(older.graveyard ?? []), ...(newer.graveyard ?? [])]) {
      if (!t || typeof t.k !== 'string') continue
      const prev = word.get(t.k)
      if (!prev || (t.at ?? 0) >= (prev.at ?? 0)) word.set(t.k, t)
    }
    out.graveyard = [...word.values()].slice(-900)
    const buried = new Set([...word.values()].filter((t) => !t.undone).map((t) => t.k))

    for (const [field, keyOf] of Object.entries(ALL_KEYS)) {
      // Absent on both sides stays absent, rather than becoming an empty list.
      if (newer[field] === undefined && older[field] === undefined) continue
      const resolve = RESOLVE[field]
      const seen = new Map<string, Row>()
      /* The newer side goes in first, so whatever is already in the map came
         from it and the row in hand came from the older one. */
      for (const row of [...((newer[field] as Row[]) ?? []), ...((older[field] as Row[]) ?? [])]) {
        if (!row || typeof row !== 'object') continue
        const k = keyOf(row)
        if (buried.has(k)) continue
        const have = seen.get(k)
        if (!have) seen.set(k, row)
        else if (resolve) seen.set(k, resolve(have, row, buried))
      }
      out[field] = [...seen.values()]
    }

    /* days[] is a cache of this week's habitLog, so after the merge it is
       rebuilt from the merged log, as a load does. The row-wise union above
       could only add ticks, which kept a stale Monday from an earlier week
       alive on every sync (his report, 2026-09-28: three habits ticked that
       he never touched, with no log row behind any of them). */
    if (Array.isArray(out.habits) && Array.isArray(out.habitLog)) {
      const week = Array.from({ length: 7 }, (_, i) => dayOfWeekKeyFor(i))
      const kept = new Set((out.habitLog as Row[]).map((t) => `${String(t.habitId)}|${String(t.day)}`))
      out.habits = (out.habits as Row[]).map((h) =>
        Array.isArray(h.days) && h.days.length === 7 ? { ...h, days: week.map((d) => kept.has(`${String(h.id)}|${d}`)) } : h)
    }

    /* Seeds he has deleted: a tombstone list already, so it unions. Losing an
       entry here brings a deleted seed back on the next boot. */
    out.removedSeeds = [...new Set([...(older.removedSeeds ?? []), ...(newer.removedSeeds ?? [])])]

    /* All-time bests: the best is the best, whichever side remembers it. */
    const records: Record<string, number> = { ...(older.records ?? {}), ...(newer.records ?? {}) }
    for (const [k, v] of Object.entries(older.records ?? {})) {
      if (typeof v === 'number' && typeof records[k] === 'number') records[k] = Math.max(records[k], v)
    }
    out.records = records

    /* The Two Lives links union rather than following the newer blob whole: a
       link added on the phone must survive a laptop save that never saw it, and
       when both sides hold the same key the newer side's link wins. */
    if (older.twoLives || newer.twoLives) out.twoLives = { ...(older.twoLives ?? {}), ...(newer.twoLives ?? {}) }

    /* THE REEL LIBRARY UNIONS, and it unions by string rather than by clip
       identity, because this file must not know what a YouTube URL is. The
       screen de-duplicates by identity when it reads the pool. Fifty links
       pasted on the phone survive a laptop save that never saw them, which a
       newer-wins field would have thrown away. */
    /* Tunes are the same kind of pasted list. Both bury a removed link as
       `reels:<url>` / `tunes:<url>`, or a removal would never stick. */
    for (const k of ['reels', 'tunes'] as const) {
      const a2 = older[k] as string[] | undefined
      const b2 = newer[k] as string[] | undefined
      if (!a2 && !b2) continue
      const seen = new Set<string>()
      out[k] = [...(b2 ?? []), ...(a2 ?? [])].filter((u) => {
        if (typeof u !== 'string' || !u || seen.has(u) || buried.has(`${k}:${u}`)) return false
        seen.add(u); return true
      })
    }

    /* The daily review's two once-a-day flags are dates, and the later date is
       the true one whichever side is carrying it. Letting them follow the newer
       blob meant a laptop that had been open since yesterday could save at nine
       and re-offer a review he had already walked on his phone at eight. */
    for (const k of ['dailyDone', 'dailySkipped'] as const) {
      const a2 = typeof older[k] === 'string' ? (older[k] as string) : ''
      const b2 = typeof newer[k] === 'string' ? (newer[k] as string) : ''
      const best = a2 > b2 ? a2 : b2
      if (best) out[k] = best
    }

    /* The same rule for the rollover watermark, and for the same reason in
       reverse: roll() walks from lastRollDay and seals every week it crosses.
       Let an older watermark win and the next boot re-seals weeks that were
       already sealed, appending a second count for each to every habit's
       history. Later date wins, so a seal happens exactly once. */
    {
      const a2 = typeof older.lastRollDay === 'string' ? older.lastRollDay : ''
      const b2 = typeof newer.lastRollDay === 'string' ? newer.lastRollDay : ''
      const best = a2 > b2 ? a2 : b2
      if (best) out.lastRollDay = best
    }

    /* `plan` and `review` are objects, not collections, so they were never in
       ALL_KEYS and fell through to the wholesale `{ ...newer }` above. That is
       how a phone asleep for a week wiped both by waking up and saving once.

       `review.reflections` is the worst thing in the store to lose: it is prose
       he typed, with no dated log behind it to rebuild from. It carries ids, so
       it unions like any other collection.

       `plan.returnedOn/Count/Ids` is the record of what this morning's rollover
       swept back to the list, and it is what draws the banner offering to put
       yesterday's unfinished work back on today. It belongs to the most recent
       roll, so it moves as one block or not at all: taking the ids from one day
       and the count from another would describe a morning that never happened. */
    const obj = (v: unknown): Row => (v && typeof v === 'object' && !Array.isArray(v) ? (v as Row) : {})
    const nRev = obj(newer.review)
    const oRev = obj(older.review)
    if (newer.review !== undefined || older.review !== undefined) {
      const byId = new Map<string, Row>()
      for (const r of [...((nRev.reflections as Row[]) ?? []), ...((oRev.reflections as Row[]) ?? [])]) {
        if (!r || typeof r !== 'object') continue
        const k = String(r.id ?? '')
        if (!k || buried.has(`review.reflections:${k}`)) continue
        if (!byId.has(k)) byId.set(k, r)
      }
      const lastA = typeof oRev.lastDoneDate === 'string' ? oRev.lastDoneDate : ''
      const lastB = typeof nRev.lastDoneDate === 'string' ? nRev.lastDoneDate : ''
      const last = lastA > lastB ? lastA : lastB
      out.review = {
        ...nRev,
        ...(byId.size ? { reflections: [...byId.values()] } : {}),
        ...(last ? { lastDoneDate: last } : {}),
      }
    }
    const nPlan = obj(newer.plan)
    const oPlan = obj(older.plan)
    if (newer.plan !== undefined || older.plan !== undefined) {
      const nOn = typeof nPlan.returnedOn === 'string' ? nPlan.returnedOn : ''
      const oOn = typeof oPlan.returnedOn === 'string' ? oPlan.returnedOn : ''
      const from = oOn > nOn ? oPlan : nPlan
      out.plan = {
        ...nPlan,
        returnedOn: from.returnedOn,
        returnedCount: from.returnedCount,
        returnedIds: from.returnedIds,
      }
    }
    return JSON.stringify(out)
  } catch {
    return a
  }
}
