/* Reading and writing his state row, safely.

   The state is ONE jsonb row (mc_state, id = his user id) and every device saves
   by reading it, merging its copy in, and writing it back (src/supabase.ts
   saveRemoteState). A second writer that is not careful loses work, which is the
   one thing this app is built never to do (src/sync-merge.ts: "WORK IS NEVER THE
   LOSER").

   So this writer is a COMPARE-AND-SWAP: read the row and its updated_at, apply
   the change to that copy, and write only if updated_at is still what was read.
   If another device saved in between, nothing is written and the change is
   re-applied to the fresh row. A change can therefore never overwrite an edit it
   did not see.

   One race remains that no server can close: a device that read the row BEFORE
   this write and saves AFTER it merges its own older copy, and for a row both
   copies hold the newer-saved copy wins. This writer stamps savedAt, as the
   Obsidian sync job does, so it counts as the newer side. It is the same window
   every phone and laptop already share.

   The db is any object shaped like a supabase-js client, so the tests can hand
   it a fake. */

import { McError, shrinkAllowance, type Blob } from './ops.ts'

export interface Db { from(table: string): any }
const TABLE = 'mc_state'

export interface Head { data: Blob; updated_at: string; split?: boolean; pstamp?: string }

/* The blob was ~2 MB and every tool call downloaded all of it, so a few calls in a row (ticking three tasks)
   saturated the database and ran past the app's 20 s limit (2026-12-14). A warm instance keeps the last copy it
   read and asks only for two tiny stamps; the copy is reused while they are unchanged.
   Every writer sets updated_at, and commit() writes only where it still matches, so a stale copy cannot be saved.
   Prospects live in their own table (mc_prospects) once it holds rows: joined back into data.prospects here, and
   split out again in commit(), so every operation still sees one blob. */
const headCache = new Map<string, Head>()
const PTABLE = 'mc_prospects'
const canon = (v: unknown): unknown => Array.isArray(v) ? v.map(canon) : v && typeof v === 'object'
  ? Object.fromEntries(Object.keys(v as object).sort().map((k) => [k, canon((v as Record<string, unknown>)[k])])) : v
const psig = (r: unknown): string => JSON.stringify(canon(r))

async function prospectStamp(db: Db, uid: string): Promise<string | null> {
  try {
    const { data, count, error } = await db.from(PTABLE).select('updated_at', { count: 'exact' }).eq('owner', uid).order('updated_at', { ascending: false }).limit(1)
    if (error) return null // no such table yet (before the migration), or unreachable: the blob is then the whole truth
    return `${data?.[0]?.updated_at ?? '-'}:${count ?? 0}`
  } catch { return null }
}

export async function readHead(db: Db, uid: string): Promise<Head | null> {
  const hit = (db as { noHeadCache?: boolean }).noHeadCache ? undefined : headCache.get(uid) // tests edit the fake row in place
  if (hit) {
    const [{ data: s, error: se }, ps] = await Promise.all([db.from(TABLE).select('updated_at').eq('id', uid).maybeSingle(), prospectStamp(db, uid)])
    if (!se && s && String(s.updated_at) === hit.updated_at && (ps ?? undefined) === hit.pstamp) return { ...hit, data: structuredClone(hit.data) as Blob }
  }
  const { data, error } = await db.from(TABLE).select('data, updated_at').eq('id', uid).maybeSingle()
  if (error) throw new McError(`Could not read Mission Control: ${error.message}`)
  if (!data?.data || typeof data.data !== 'object') { headCache.delete(uid); return null }
  const head: Head = { data: data.data as Blob, updated_at: String(data.updated_at) }
  const ps = await prospectStamp(db, uid)
  if (ps && !ps.endsWith(':0')) {
    const { data: rows, error: pe } = await db.from(PTABLE).select('id, data').eq('owner', uid)
    if (pe) throw new McError(`Could not read the prospects: ${pe.message}`)
    ;(head.data as Record<string, unknown>).prospects = (rows ?? []).map((r: { data: unknown }) => r.data)
    head.split = true; head.pstamp = ps
  }
  headCache.set(uid, { ...head, data: structuredClone(head.data) as Blob })
  return head
}

/** For reads. Never writes. */
export async function readState(db: Db, uid: string): Promise<Blob> {
  const head = await readHead(db, uid)
  if (!head) throw new McError('No Mission Control data is saved for this account yet. Open the app once so it can sync, then ask again.')
  return head.data
}

/** The only invariant that matters: an operation here removes at most ONE row
 *  from a collection, and never drops a collection. A bug in an operation that
 *  would wipe a list stops here, before anything is written. */
export function guard(before: Blob, after: Blob): void {
  const allow = shrinkAllowance(after) // a cascading operation declares exactly how many extra rows it removes
  for (const [k, v] of Object.entries(before)) {
    if (!Array.isArray(v)) continue
    const now = after[k]
    if (!Array.isArray(now)) throw new McError(`Safety stop: "${k}" would have been removed. Nothing was written.`)
    if (now.length < v.length - 1 - (allow[k] ?? 0)) throw new McError(`Safety stop: "${k}" would have shrunk from ${v.length} to ${now.length}. Nothing was written.`)
  }
}

export async function commit<T>(
  db: Db, uid: string, mutate: (b: Blob) => T,
  opts: { tries?: number; sleep?: (ms: number) => Promise<void> } = {},
): Promise<T> {
  const tries = opts.tries ?? 5
  const sleep = opts.sleep ?? ((ms: number) => new Promise<void>((r) => setTimeout(r, ms)))
  for (let n = 0; n < tries; n++) {
    const head = await readHead(db, uid)
    if (!head) throw new McError('No Mission Control data is saved for this account yet. Open the app once so it can sync, then try again. (This connector never creates your data from nothing.)')
    const work = structuredClone(head.data) as Blob
    const result = mutate(work) // a McError here propagates: nothing is written
    /* Tasks, ideas, goals, projects carry a changed-at stamp (src/sync-merge.ts stampRows): a row whose content
       changed in this write gets now, so a stale device cannot beat it later. Same signature as the app's. */
    const stampedAt = Date.now()
    const sig = (r: Record<string, unknown>) => JSON.stringify({ ...r, updatedAt: undefined })
    for (const field of ['tasks', 'ideas', 'goals', 'projects']) {
      const was = (head.data as Record<string, unknown>)[field], rows = (work as Record<string, unknown>)[field]
      if (!Array.isArray(rows)) continue
      const prev = new Map<string, string>()
      for (const r of (Array.isArray(was) ? was : []) as Record<string, unknown>[]) if (r && typeof r === 'object') prev.set(String(r.id), sig(r))
      ;(work as Record<string, unknown>)[field] = rows.map((r: Record<string, unknown>) => (r && typeof r === 'object' && prev.get(String(r.id)) !== sig(r) ? { ...r, updatedAt: stampedAt } : r))
    }
    guard(head.data, work)
    const now = Date.now()
    work.lastWrite = { dev: 'claude-mcp', name: 'Claude', at: now } // so the app can say "Updated from Claude"
    work.savedAt = now // the merge picks the newer blob by this field; this write genuinely is the newest
    /* Split mode: the main row is written without prospects; afterwards only the prospect rows that changed. */
    let mainData: Blob = work
    let pChanged: { id: string; data: unknown }[] = [], pGone: string[] = []
    if (head.split) {
      const { prospects, ...rest } = work as Record<string, unknown>
      mainData = rest as Blob
      const before = new Map<string, string>(((head.data as Record<string, unknown>).prospects as { id: string }[] ?? []).map((r) => [r.id, psig(r)]))
      const after = new Map<string, unknown>((Array.isArray(prospects) ? prospects as { id: string }[] : []).filter((r) => r && typeof r.id === 'string').map((r) => [r.id, r]))
      pChanged = [...after].filter(([id, r]) => before.get(id) !== psig(r)).map(([id, r]) => ({ id, data: r }))
      pGone = [...before.keys()].filter((id) => !after.has(id))
    }
    const { data, error } = await db.from(TABLE)
      .update({ data: mainData, updated_at: new Date().toISOString() })
      .eq('id', uid).eq('updated_at', head.updated_at)
      .select('id')
    if (error) { headCache.delete(uid); throw new McError(`Could not save to Mission Control: ${error.message}`) }
    headCache.delete(uid) // this write changed the row: never serve the copy from before it, even inside one millisecond
    if (Array.isArray(data) && data.length === 1) {
      if (head.split) {
        const stamp = new Date().toISOString()
        for (let k = 0; k < pChanged.length; k += 100) {
          const { error: pe } = await db.from(PTABLE).upsert(pChanged.slice(k, k + 100).map((r) => ({ id: r.id, owner: uid, data: r.data, updated_at: stamp })), { onConflict: 'owner,id' })
          if (pe) throw new McError(`Saved, but the prospects could not be written: ${pe.message}. Try the same change again.`)
        }
        if (pGone.length) {
          const { error: de } = await db.from(PTABLE).delete().eq('owner', uid).in('id', pGone)
          if (de) throw new McError(`Saved, but removed prospects could not be deleted: ${de.message}. Try the same change again.`)
        }
        headCache.delete(uid)
      }
      return result
    }
    // Someone saved between the read and the write: take their copy and apply the change again.
    await sleep(60 * (n + 1))
  }
  throw new McError('Mission Control was changing at the same moment and the change could not be saved safely. Nothing was changed. Try again.')
}
