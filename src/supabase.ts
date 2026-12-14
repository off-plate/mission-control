/* Thin Supabase layer. The whole app state is stored as one JSON row in mc_state,
   owned by the signed-in account. When config is empty this module is inert and the
   app stays on localStorage, so nothing breaks until you paste your keys in config.ts.

   The anon key ships inside the page, which means anything the anon role can read is
   public. So the row is scoped to auth.uid() in the database and every read and write
   here goes out with a session attached. Signed out, this module does nothing and the
   app runs entirely on this device. */

import { createClient, type SupabaseClient } from '@supabase/supabase-js'
import { SUPABASE_ANON_KEY, SUPABASE_ENABLED, SUPABASE_URL } from './config'

const TABLE = 'mc_state'
let client: SupabaseClient | null = null

function db(): SupabaseClient | null {
  if (!SUPABASE_ENABLED) return null
  if (!client) {
    client = createClient(SUPABASE_URL, SUPABASE_ANON_KEY, {
      // The session is what makes the row readable at all, so it has to survive a
      // reload; otherwise every visit would be a fresh login.
      auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: true },
    })
  }
  return client
}

/** Call an Edge Function as the signed-in user. The calendar proxy checks
 *  that session is his (supabase/functions/_shared/owner.ts), so nobody else
 *  can pull his work calendar through it: the function is the only thing holding the feed's secret address, and a
 *  function anyone may call is the same as publishing that address. */
export async function callFunction(
  name: string,
  /* The health sync POSTs a lookback window; the calendar proxy takes nothing
     and stays a GET. Both want the same JWT and the same signed-out answer, so
     they share this rather than growing a second copy of it. */
  opts?: { method: 'POST'; body: Record<string, unknown> },
): Promise<{ ok: true; data: unknown } | { ok: false; reason: 'off' | 'signed-out' | 'error'; message?: string }> {
  const c = db()
  if (!c) return { ok: false, reason: 'off' }
  const me = await currentAccount()
  if (!me) return { ok: false, reason: 'signed-out' }
  try {
    /* supabase-js decides the shape from the response's content-type: JSON comes
       back already parsed, text/plain as a string, anything else as a Blob. So
       the value is handed on as-is and the caller reads what it asked for.
       This used to force everything through a string, which turned a parsed
       object into "[object Object]" the moment the function started answering
       JSON, and the app reported the calendar as unreadable. */
    /* His session goes on the call explicitly. Left to itself supabase-js
       sends the publishable key whenever the session is not ready yet, which
       happens on a cold open while the stored token refreshes; the functions
       only answer his session, so the calendar failed until a reload
       (2026-10-04). A 401 gets one refresh and one retry. */
    const send = (token: string) => (opts
      ? c.functions.invoke(name, { method: 'POST', body: opts.body, headers: { Authorization: `Bearer ${token}` } })
      : c.functions.invoke(name, { method: 'GET', headers: { Authorization: `Bearer ${token}` } }))
    const token = await sessionToken()
    let res = token ? await send(token) : null
    if (!res || (res.error as { context?: Response } | null)?.context?.status === 401) {
      const fresh = (await c.auth.refreshSession()).data.session?.access_token
      if (!fresh) return { ok: false, reason: 'signed-out' }
      res = await send(fresh)
    }
    const { data, error } = res
    if (error) {
      /* On a non-2xx response supabase-js hands back a generic
         "Edge Function returned a non-2xx status code" and throws the real
         body away -- it is sitting on error.context, the raw Response, unread.
         reel-fetch and the health sync both answer a real reason on their
         error paths (422/503 with a JSON message), and that reason is the
         whole point of asking, so it is read here once for every caller
         rather than each one reaching past this wrapper to get it. */
      let message = error.message
      const ctx = (error as { context?: Response }).context
      if (ctx && typeof ctx.json === 'function') {
        try {
          const body = await ctx.clone().json()
          if (typeof body?.message === 'string' && body.message.trim()) message = body.message
        } catch { /* not JSON, or already read -- the generic message stands */ }
      }
      return { ok: false, reason: 'error', message }
    }
    return { ok: true, data }
  } catch (e) {
    return { ok: false, reason: 'error', message: e instanceof Error ? e.message : 'unreachable' }
  }
}

/** The signed-in session's access token, for the one caller that cannot go
 *  through functions.invoke: the Z.ai relay streams, invoke buffers. */
export async function sessionToken(): Promise<string | null> {
  const c = db()
  if (!c) return null
  const { data } = await c.auth.getSession()
  return data.session?.access_token ?? null
}

export interface Account { id: string; email: string }

/** The signed-in account, or null. Null also covers "sync is not configured". */
export async function currentAccount(): Promise<Account | null> {
  const c = db()
  if (!c) return null
  try {
    const { data } = await c.auth.getSession()
    const u = data.session?.user
    return u ? { id: u.id, email: u.email ?? '' } : null
  } catch { return null }
}

/** Fires whenever the account changes, including when a magic link lands. */
export function onAccountChange(fn: (a: Account | null) => void): () => void {
  const c = db()
  if (!c) return () => {}
  const { data } = c.auth.onAuthStateChange((_e, session) => {
    const u = session?.user
    fn(u ? { id: u.id, email: u.email ?? '' } : null)
  })
  return () => data.subscription.unsubscribe()
}

/* Sign-in is a code typed back in, not a link clicked.

   The Supabase project is shared with his other apps, and its email template is
   the one Compass wrote: it sends a numeric code rather than a confirmation URL.
   Rather than fight over a template several apps depend on, take the code. It
   also sidesteps the redirect allow-list entirely, and a link still works if the
   template ever changes, because the client reads one out of the URL by itself. */

/* Supabase phrases its refusals for developers. These are the ones he can
   actually hit, said plainly. Anything else is passed through as-is rather than
   swallowed, because a message I did not anticipate is worth seeing. */
function plainly(msg: string): string {
  const m = msg.toLowerCase()
  if (m.includes('signups not allowed')) return 'That address has no account here. Use the one your other apps sign in with.'
  if (m.includes('invalid') || m.includes('expired')) return 'That code did not work. They expire after an hour, so ask for a new one.'
  if (m.includes('rate limit') || m.includes('too many')) return 'Too many tries. Wait a minute and ask again.'
  if (m.includes('failed to fetch') || m.includes('network')) return 'No connection. The app keeps working on this device.'
  return msg
}

/** Email a one-time sign-in code. Returns an error message, or null on success. */
export async function sendSignInCode(email: string): Promise<string | null> {
  const c = db()
  if (!c) return 'Sync is not configured in this build.'
  const { error } = await c.auth.signInWithOtp({
    email: email.trim(),
    options: { emailRedirectTo: location.origin + location.pathname },
  })
  return error ? plainly(error.message) : null
}

/** Exchange the emailed code for a session. Returns an error message, or null. */
export async function signInWithCode(email: string, code: string): Promise<string | null> {
  const c = db()
  if (!c) return 'Sync is not configured in this build.'
  const { error } = await c.auth.verifyOtp({
    email: email.trim(),
    token: code.replace(/\s+/g, ''),
    type: 'email',
  })
  return error ? plainly(error.message) : null
}

export async function signOutAccount(): Promise<void> {
  const c = db()
  if (!c) return
  try { await c.auth.signOut() } catch { /* nothing to do */ }
}

/** Drops the magic-link fragment once the session is stored, so a live token is
 *  not left sitting in the address bar or in browser history. */
export function clearAuthFragment(): void {
  if (typeof location === 'undefined') return
  if (!/access_token=|error_description=/.test(location.hash)) return
  history.replaceState(null, '', location.pathname + location.search)
}

/* A read has three outcomes, and collapsing them to null was a bug waiting to
   happen: "no row yet" and "the network is down" are opposites. The first means
   this device's copy is the only copy and should be written; the second means we
   know nothing and must not write anything, or an offline laptop would overwrite
   a phone's good data with its own stale blob the moment one packet got through. */
export type Head =
  | { ok: true; json: string | null; stamp: string | null }
  | { ok: false; reason: 'offline' | 'signed-out' | 'error'; message?: string }

/* The last server row this device KNOWS (its updated_at and its JSON), set by
   every full read and by every save. A save or a poll whose stamp matches it
   needs no download at all. Without this, every save read the whole row first
   (~465 KB to 1.7 MB) and the next poll read it again: 32,000 saves, and the
   18 Nov 2026 free-plan egress cap (5.99 of 5 GB, 402 on every request). */
let known: { stamp: string; json: string } | null = null

/** The row's JSON if its stamp is the one this device already holds, else null. */
export function knownRemote(stamp: string | null): string | null {
  return stamp && known && known.stamp === stamp ? known.json : null
}

/* Prospects live in their own table (mc_prospects, 2026-12-14): they were 65% of the 2.2 MB row, and every task
   tick re-wrote them. The app still holds ONE state object, so the split happens only here: a read joins the
   rows back into `prospects`, a save writes the main row without them and only the prospect rows that changed.
   The stamp is the main row's updated_at plus the newest prospect update and their count, so a prospect edited
   on another device is noticed by the same cheap poll. */
const PTABLE = 'mc_prospects'
type PSig = Map<string, string>
let knownProspects: PSig = new Map()
/* jsonb hands keys back in its own order, so a plain JSON.stringify would call every row changed on every save. */
const canon = (v: unknown): unknown => Array.isArray(v) ? v.map(canon) : v && typeof v === 'object'
  ? Object.fromEntries(Object.keys(v as object).sort().map((k) => [k, canon((v as Record<string, unknown>)[k])])) : v
const psig = (r: unknown): string => JSON.stringify(canon(r))
const mainStamp = (stamp: string): string => stamp.split('|')[0]

async function prospectStamp(c: NonNullable<ReturnType<typeof db>>, uid: string): Promise<string | null> {
  const { data, count, error } = await c.from(PTABLE).select('updated_at', { count: 'exact' }).eq('owner', uid)
    .order('updated_at', { ascending: false }).limit(1)
  if (error) return null
  return `${(data as { updated_at?: string }[] | null)?.[0]?.updated_at ?? '-'}:${count ?? 0}`
}

export async function loadRemoteHead(): Promise<Head> {
  const c = db()
  if (!c) return { ok: false, reason: 'signed-out' }
  const me = await currentAccount()
  if (!me) return { ok: false, reason: 'signed-out' }
  try {
    const [main, pr, ps] = await Promise.all([
      c.from(TABLE).select('data,updated_at').eq('id', me.id).maybeSingle(),
      c.from(PTABLE).select('id,data').eq('owner', me.id),
      prospectStamp(c, me.id),
    ])
    if (main.error) return { ok: false, reason: 'error', message: main.error.message }
    if (pr.error || ps === null) return { ok: false, reason: 'error', message: pr.error?.message ?? 'prospects unreachable' }
    const row = main.data as { data?: Record<string, unknown>; updated_at?: string } | null
    let json: string | null = null
    if (row?.data) {
      const rows = (pr.data ?? []) as { id: string; data: unknown }[]
      const full: Record<string, unknown> = { ...row.data }
      /* A row written before the split still carries its prospects inside; the table wins once it has any. */
      if (rows.length || !Array.isArray(full.prospects)) full.prospects = rows.map((r) => r.data)
      knownProspects = new Map(rows.map((r) => [r.id, psig(r.data)]))
      json = JSON.stringify(full)
    }
    const stamp = row?.updated_at ? `${row.updated_at}|${ps}` : null
    known = json && stamp ? { stamp, json } : null
    return { ok: true, json, stamp }
  } catch (e) {
    // Thrown, rather than returned as an error, is what a dead connection looks like.
    return { ok: false, reason: 'offline', message: e instanceof Error ? e.message : String(e) }
  }
}

/** Just the row's updated_at (a few bytes), so a poll can tell "unchanged"
 *  without downloading the whole ~465 KB state. null = unknown, so the caller
 *  must fall back to the full read. Added 2026-11-07, shipped 2026-11-18: the
 *  60 s pull was ~600 MB a day of egress. */
export async function loadRemoteStamp(): Promise<string | null> {
  const c = db()
  if (!c) return null
  const me = await currentAccount()
  if (!me) return null
  try {
    const [m, ps] = await Promise.all([c.from(TABLE).select('updated_at').eq('id', me.id).maybeSingle(), prospectStamp(c, me.id)])
    if (m.error || ps === null) return null
    const u = (m.data as { updated_at?: string } | null)?.updated_at
    return u ? `${u}|${ps}` : null
  } catch {
    return null
  }
}

/** The saved state as a JSON string, or null if none / signed out / unreachable. */
export async function loadRemoteState(): Promise<string | null> {
  const head = await loadRemoteHead()
  return head.ok ? head.json : null
}

import { mergeStates } from './sync-merge'

export type SaveResult =
  | { ok: true; merged: string }
  | { ok: false; reason: 'offline' | 'signed-out' | 'error'; message?: string }

/** Upsert the state against the signed-in account. NEVER blind: the remote head
 *  is read first and the dated logs of both sides are united, so a save from a
 *  stale tab can no longer erase work a fresher one already banked.
 *
 *  If the head cannot be READ, this refuses to write and says so. The caller
 *  retries later. Writing anyway is how an offline device silently wins. */
/** The main row's data (no prospects) and the prospects, from one merged state. */
function splitState(merged: string): { main: Record<string, unknown>; prospects: { id: string; data: unknown }[] } {
  const all = JSON.parse(merged) as Record<string, unknown>
  const list = Array.isArray(all.prospects) ? (all.prospects as Record<string, unknown>[]) : []
  const { prospects: _drop, ...main } = all
  return { main, prospects: list.filter((p) => p && typeof p.id === 'string').map((p) => ({ id: p.id as string, data: p })) }
}

/** Writes only the prospect rows that changed since this device last saw the table, and removes the ones that
 *  are gone. A save that would remove many at once is refused rather than trusted: that is never an edit. */
async function writeProspects(c: NonNullable<ReturnType<typeof db>>, uid: string, rows: { id: string; data: unknown }[]): Promise<string | null> {
  const next: PSig = new Map(rows.map((r) => [r.id, psig(r.data)]))
  const changed = rows.filter((r) => knownProspects.get(r.id) !== next.get(r.id))
  const gone = [...knownProspects.keys()].filter((id) => !next.has(id))
  if (gone.length > Math.max(5, knownProspects.size * 0.1)) return `Refused to remove ${gone.length} prospects in one save`
  const now = new Date().toISOString()
  for (let n = 0; n < changed.length; n += 100) {
    const { error } = await c.from(PTABLE).upsert(changed.slice(n, n + 100).map((r) => ({ id: r.id, owner: uid, data: r.data, updated_at: now })), { onConflict: 'owner,id' })
    if (error) return error.message
  }
  for (let n = 0; n < gone.length; n += 100) {
    const { error } = await c.from(PTABLE).delete().eq('owner', uid).in('id', gone.slice(n, n + 100))
    if (error) return error.message
  }
  knownProspects = next
  return null
}

export async function saveRemoteState(json: string): Promise<SaveResult> {
  const c = db()
  if (!c) return { ok: false, reason: 'signed-out' }
  const me = await currentAccount()
  if (!me) return { ok: false, reason: 'signed-out' }

  /* Cheap path: the server rows still carry the stamp this device last saw,
     so merge against the copy in memory and write only if the main row's stamp STILL
     matches (one atomic UPDATE ... WHERE updated_at = stamp). Zero rows back
     means someone else wrote in between: fall through to the full read. */
  try {
    const stamp = await loadRemoteStamp()
    const base = knownRemote(stamp)
    if (stamp && base) {
      const merged = mergeStates(json, base)
      const next = new Date().toISOString()
      const parts = splitState(merged)
      const { data: hit, error } = await c.from(TABLE)
        .update({ data: parts.main, updated_at: next }).eq('id', me.id).eq('updated_at', mainStamp(stamp))
        .select('updated_at')
      if (!error && hit && hit.length) {
        const perr = await writeProspects(c, me.id, parts.prospects)
        if (perr) { known = null; return { ok: false, reason: 'error', message: perr } }
        const ps = await prospectStamp(c, me.id)
        known = ps ? { stamp: `${(hit[0] as { updated_at: string }).updated_at}|${ps}`, json: merged } : null
        return { ok: true, merged }
      }
    }
  } catch { /* fall through to the full path, which reports offline properly */ }

  const seen = known // what this device last saw, captured BEFORE the read below replaces it
  const head = await loadRemoteHead()
  if (!head.ok) return { ok: false, reason: head.reason, message: head.message }

  try {
    /* Someone else wrote since this device last saw the row: merge three-way against what it last
       saw, so rows and fields this device did not touch take the server's newer version (a stale
       background tab must not undo work done elsewhere). */
    const merged = head.json ? mergeStates(json, head.json, seen && seen.stamp !== head.stamp ? seen.json : null) : json
    const parts = splitState(merged)
    const { data: row, error } = await c.from(TABLE)
      .upsert({ id: me.id, owner: me.id, data: parts.main, updated_at: new Date().toISOString() }).select('updated_at')
    if (error) return { ok: false, reason: 'error', message: error.message }
    const perr = await writeProspects(c, me.id, parts.prospects)
    if (perr) { known = null; return { ok: false, reason: 'error', message: perr } }
    const u = (row?.[0] as { updated_at?: string } | undefined)?.updated_at
    const ps = await prospectStamp(c, me.id)
    known = u && ps ? { stamp: `${u}|${ps}`, json: merged } : null
    return { ok: true, merged }
  } catch (e) {
    return { ok: false, reason: 'offline', message: e instanceof Error ? e.message : String(e) }
  }
}

/** Read rows from another app's tables in this same project (Compass). Returns
 *  null when signed out or unconfigured, which every caller must handle as
 *  "no data", never as zero. */
export async function readRows<T>(table: string, columns: string): Promise<T[] | null> {
  const c = db()
  const me = await currentAccount()
  if (!c || !me) return null
  const { data, error } = await c.from(table).select(columns)
  if (error) throw new Error(error.message)
  return (data ?? []) as T[]
}

/* Write access into the same other-app tables (Compass), for Bills living in
   Mission Control's own header rather than a page of its own. Same shape as
   Compass's own insert/update/remove in its useStore.ts: user_id is stamped
   on insert, RLS is what actually stops anyone touching a row that isn't
   theirs (there's no need to filter update/delete by user_id client-side,
   Compass's own store doesn't either). Throwing on error rather than
   swallowing it is deliberate -- a silent failure on real bill data reads as
   "it saved" when it didn't. */
export async function insertRow<T>(table: string, row: Record<string, unknown>): Promise<T> {
  const c = db()
  const me = await currentAccount()
  if (!c || !me) throw new Error('Not signed in')
  const { data, error } = await c.from(table).insert({ ...row, user_id: me.id }).select().single()
  if (error) throw new Error(error.message)
  return data as T
}

export async function updateRow<T>(table: string, id: string, patch: Record<string, unknown>): Promise<T> {
  const c = db()
  const me = await currentAccount()
  if (!c || !me) throw new Error('Not signed in')
  const { data, error } = await c.from(table).update(patch).eq('id', id).select().single()
  if (error) throw new Error(error.message)
  return data as T
}

export async function deleteRow(table: string, id: string): Promise<void> {
  const c = db()
  const me = await currentAccount()
  if (!c || !me) throw new Error('Not signed in')
  const { error } = await c.from(table).delete().eq('id', id)
  if (error) throw new Error(error.message)
}

/** compass_profile is keyed by user_id, not id -- its own upsert shape.
 *  settings is merged one level deep against the CALLER's own copy, same as
 *  Compass's own saveProfile: two concurrent callers can race and clobber
 *  each other's settings write, which is Compass's real behavior today, not
 *  a bug introduced here. */
export async function upsertCompassProfile<T>(currentSettings: Record<string, unknown>, patch: Record<string, unknown> & { settings?: Record<string, unknown> }): Promise<T> {
  const c = db()
  const me = await currentAccount()
  if (!c || !me) throw new Error('Not signed in')
  const mergedSettings = patch.settings ? { settings: { ...currentSettings, ...patch.settings } } : {}
  const { data, error } = await c.from('compass_profile')
    .upsert({ user_id: me.id, ...patch, ...mergedSettings, updated_at: new Date().toISOString() })
    .select().single()
  if (error) throw new Error(error.message)
  return data as T
}

/** Outreach emails the Gmail sync stored and the app has not applied yet
 *  (mc_outreach_events). Null when signed out or unconfigured. */
export async function readOutreachEvents<T>(): Promise<T[] | null> {
  const c = db()
  const me = await currentAccount()
  if (!c || !me) return null
  const { data, error } = await c.from('mc_outreach_events')
    .select('id,kind,via,step,domain,day,counterpart,subject,body').is('applied_at', null).order('day').limit(500)
  if (error) throw new Error(error.message)
  return (data ?? []) as T[]
}

/** Mark events as applied so no device applies them twice. */
export async function stampOutreachEvents(ids: string[]): Promise<void> {
  const c = db()
  const me = await currentAccount()
  if (!c || !me || !ids.length) return
  const { error } = await c.from('mc_outreach_events').update({ applied_at: new Date().toISOString() }).in('id', ids)
  if (error) throw new Error(error.message)
}

/** What the iPhone shortcuts sent (2026-10-17): "add" puts a task on the to-do
 *  list, "done" finishes one with the time it took. The shortcut function only
 *  queues them in mc_inbox; the app applies them through its own actions, so a
 *  shortcut can never collide with a save. */
export interface InboxItem { id: string; op: 'add' | 'done'; title: string | null; space: 'personal' | 'work' | null; task_id: string | null; actual_min: number | null }

/** Claim what is waiting and hand it back, in ONE update: only rows still
 *  unclaimed are stamped, and the database gives each row to exactly one caller.
 *  Reading first and stamping after let three overlapping pulls (open, wake,
 *  the minute timer) all read the same row, and one shortcut task landed three
 *  times (2026-10-17). */
export async function claimInbox(): Promise<InboxItem[] | null> {
  const c = db()
  const me = await currentAccount()
  if (!c || !me) return null
  const { data, error } = await c.from('mc_inbox')
    .update({ applied_at: new Date().toISOString() }).is('applied_at', null)
    .select('id,op,title,space,task_id,actual_min,created_at')
  if (error) throw new Error(error.message)
  return ((data ?? []) as (InboxItem & { created_at: string })[]).sort((a, b) => a.created_at.localeCompare(b.created_at))
}

/** The Off-Plate Prospects Sheet as /eco-sync last sent it (mc_prospect_sheet),
 *  or null when it is already applied, signed out or unconfigured. */
export async function readProspectSheet<T>(): Promise<{ rows: T[]; synced_at: string } | null> {
  const c = db()
  const me = await currentAccount()
  if (!c || !me) return null
  const { data, error } = await c.from('mc_prospect_sheet').select('rows,synced_at').is('applied_at', null).maybeSingle()
  if (error) throw new Error(error.message)
  return (data as { rows: T[]; synced_at: string } | null) ?? null
}

/** Mark that snapshot applied, so no device applies it twice. Matched on
 *  synced_at: a newer snapshot that landed meanwhile stays unapplied. */
export async function stampProspectSheet(syncedAt: string): Promise<void> {
  const c = db()
  const me = await currentAccount()
  if (!c || !me) return
  const { error } = await c.from('mc_prospect_sheet').update({ applied_at: new Date().toISOString() }).eq('synced_at', syncedAt)
  if (error) throw new Error(error.message)
}

/** Clear the saved state (used by Reset). */
export async function deleteRemoteState(): Promise<void> {
  const c = db()
  const me = await currentAccount()
  if (!c || !me) return
  try { await c.from(PTABLE).delete().eq('owner', me.id); await c.from(TABLE).delete().eq('id', me.id) } catch (e) { console.warn('supabase delete failed', e) }
}

/* Sourced leads (mc_leads/mc_lead_offers) were read and written from here --
   deleted 2026-09-09, on his instruction, along with the rest of the Contacts
   CRM pipeline (store.tsx, contactspage.tsx, leadstore.ts). Hunterpart still
   writes to those two tables directly; nothing here reads them back into
   Mission Control anymore. */


/* MyMind (2026-10-28): what he shares into Mission Control. Rows live in
   mc_mymind under row level security (owner = auth.uid()), previews in the
   private `mymind` bucket. Saving goes through the `mymind` edge function so
   the link cleaning and duplicate check live in one place. */
export interface MyMindRow {
  id: string
  kind: 'link' | 'image' | 'text'
  url: string | null
  title: string
  site: string
  description: string
  body: string
  note: string
  image_path: string | null
  via: string
  created_at: string
  trashed_at: string | null
  /** Went through it and acted on it: leaves every list and lives under Done. */
  done_at: string | null
  /** Cleanup folder (2026-12-03). Null = not sorted yet, shown as Unsorted. */
  folder: string | null
}
const MYMIND_COLS = 'id,kind,url,title,site,description,body,note,image_path,via,created_at,trashed_at,done_at,folder'

export async function readMyMind(): Promise<MyMindRow[] | null> {
  const c = db()
  const me = await currentAccount()
  if (!c || !me) return null
  const { data, error } = await c.from('mc_mymind').select(MYMIND_COLS).order('created_at', { ascending: false }).limit(5000)
  if (error) throw new Error(error.message)
  return (data ?? []) as MyMindRow[]
}

/** Calls back whenever a row in mc_mymind is added, changed or removed (RLS keeps it to his own). */
export function onMyMindChange(fn: () => void): () => void {
  const c = db()
  if (!c) return () => {}
  const ch = c.channel('mc-mymind-live')
    .on('postgres_changes', { event: '*', schema: 'public', table: 'mc_mymind' }, () => fn())
    .subscribe()
  return () => { void c.removeChannel(ch) }
}

export async function updateMyMind(id: string, patch: Partial<Pick<MyMindRow, 'note' | 'title' | 'trashed_at' | 'done_at' | 'folder'>>): Promise<void> {
  const c = db()
  if (!c) throw new Error('Not signed in')
  const { error } = await c.from('mc_mymind').update(patch).eq('id', id)
  if (error) throw new Error(error.message)
}

/** Forever: the row and its preview file. */
export async function deleteMyMind(row: Pick<MyMindRow, 'id' | 'image_path'>): Promise<void> {
  const c = db()
  if (!c) throw new Error('Not signed in')
  const { error } = await c.from('mc_mymind').delete().eq('id', row.id)
  if (error) throw new Error(error.message)
  if (row.image_path) await c.storage.from('mymind').remove([row.image_path])
}

/** Saves a link straight into MyMind as him, no edge function: the row policy lets him write his own rows, and the
    function only answers the phone script and the extension (it sends no CORS headers a browser would accept).
    A link he already saved comes back to the top. No preview file: the bucket takes uploads from the function only. */
export async function unsaveLinkFromMyMind(url: string): Promise<void> {
  const c = db()
  if (!c) throw new Error('Not signed in')
  const me = await currentAccount()
  if (!me) throw new Error('Not signed in')
  const u = new URL(url)
  const key = u.hostname.toLowerCase().replace(/^www\./, '') + u.pathname.replace(/\/+$/, '')
  /* Same as Delete on the MyMind page: to the trash for 30 days, not gone at once. */
  const { error } = await c.from('mc_mymind').update({ trashed_at: new Date().toISOString() }).eq('owner', me.id).eq('url_key', key)
  if (error) throw new Error(error.message)
}

export async function saveLinkToMyMind(link: { url: string; title: string; description: string; via: string }): Promise<void> {
  const c = db()
  if (!c) throw new Error('Not signed in')
  const me = await currentAccount()
  if (!me) throw new Error('Not signed in')
  const u = new URL(link.url)
  const key = u.hostname.toLowerCase().replace(/^www\./, '') + u.pathname.replace(/\/+$/, '')
  const found = await c.from('mc_mymind').select('id').eq('owner', me.id).eq('url_key', key).maybeSingle()
  if (found.error) throw new Error(found.error.message)
  if (found.data) {
    const up = await c.from('mc_mymind').update({ created_at: new Date().toISOString(), trashed_at: null }).eq('id', found.data.id)
    if (up.error) throw new Error(up.error.message)
    return
  }
  const { error } = await c.from('mc_mymind').insert({
    id: crypto.randomUUID(), owner: me.id, kind: 'link', url: u.toString(), url_key: key,
    title: link.title.slice(0, 300), site: u.hostname.replace(/^www\./, ''), description: link.description.slice(0, 1000), via: link.via.slice(0, 40),
  })
  if (error) throw new Error(error.message)
}

/** Short-lived links to the private previews, path -> url. */
export async function mymindImageUrls(paths: string[]): Promise<Record<string, string>> {
  const c = db()
  if (!c || !paths.length) return {}
  const { data, error } = await c.storage.from('mymind').createSignedUrls(paths, 3600)
  if (error || !data) return {}
  const out: Record<string, string> = {}
  for (const d of data) if (d.path && d.signedUrl) out[d.path] = d.signedUrl
  return out
}

export { SUPABASE_ENABLED }

/** The signed-in client, for modules that own their own tables (invoicecloud.ts). Null with sync off. */
export const dbClient = (): SupabaseClient | null => db()
