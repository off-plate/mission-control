/* The real data layer for V2. Same Supabase project and same sign-in as Mission Control V1, so a session
   opened there is already open here (same origin, same storage). The anon key is public by design: the row
   is only readable with a session, scoped to the owner in the database. */
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2.110.8'

const URL_ = 'https://fhfempisopwsdkmvywbt.supabase.co'
const KEY = 'sb_publishable_MDxQPm0SzLHFTnDqg-eyyQ_0yposnES'
const c = createClient(URL_, KEY, { auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: true } })

export async function who() {
  const { data } = await c.auth.getSession()
  const u = data.session?.user
  return u ? { id: u.id, email: u.email } : null
}
export async function sendCode(email) {
  const { error } = await c.auth.signInWithOtp({ email: email.trim(), options: { emailRedirectTo: location.origin + location.pathname } })
  return error ? error.message : null
}
export async function verify(email, code) {
  const { error } = await c.auth.verifyOtp({ email: email.trim(), token: code.replace(/\s+/g, ''), type: 'email' })
  return error ? error.message : null
}
export async function token() { const { data } = await c.auth.getSession(); return data.session ? data.session.access_token : null }
/* The database returns at most 1,000 rows per read. Read page by page, or the rest is silently missing (2026-12-24: 387 businesses were). */
async function allProspects(id) {
  const rows = []
  for (;;) {
    const { data, error } = await c.from('mc_prospects').select('data').eq('owner', id).order('id').range(rows.length, rows.length + 999)
    if (error) return { data: null, error }
    rows.push(...(data || []))
    if (!data || data.length < 1000) return { data: rows, error: null }
  }
}
/* A client sync leaves the whole Sheet as one snapshot. Put it on the cards here, so this app does not wait for the phone app to do it. */
export async function applySheetSnapshot() {
  const me = await who(); if (!me) return
  const { data: s, error } = await c.from('mc_prospect_sheet').select('rows,synced_at').is('applied_at', null).maybeSingle()
  if (error || !s || !Array.isArray(s.rows) || !s.rows.length) return
  const o = await ops()
  const r = await commitBlob((b) => {
    const dead = new Set((b.graveyard || []).filter((t) => t && !t.undone).map((t) => t.k))
    b.prospects = o.m.applySheet(b.prospects || [], s.rows, Date.now(), (id) => dead.has('prospects:' + id)).prospects
  })
  if (r.ok) await c.from('mc_prospect_sheet').update({ applied_at: new Date().toISOString() }).eq('synced_at', s.synced_at)
}
/* The Off-Plate pipeline cards (read only): one row per business, the card is in data. */
export async function loadProspects() {
  const me = await who(); if (!me) return { ok: false, message: 'Signed out' }
  const { data, error } = await allProspects(me.id)
  if (error) return { ok: false, message: error.message }
  return { ok: true, rows: (data || []).map((x) => x.data).filter((p) => p && p.name) }
}
export async function signOut() { try { localStorage.removeItem('mc-money-cache') } catch {} try { await c.auth.signOut() } catch {} }

/* The row as it last was on the server, with its timestamp. Filled by a load and by this window's own save. */
let LAST = null
const limit = (q, ms) => q.abortSignal ? q.abortSignal(AbortSignal.timeout(ms)) : q
async function stampOf(id) { const { data, error } = await limit(c.from('mc_state').select('updated_at').eq('id', id), 12000).maybeSingle(); if (error) throw new Error(error.message); return data ? data.updated_at : null }
export async function stamp() {
  const me = await who(); if (!me) return { ok: false, reason: 'signed-out' }
  try { return { ok: true, stamp: await stampOf(me.id) } } catch (e) { return { ok: false, reason: 'error', message: e.message || String(e) } }
}
/* The client handed to the connector's commit(). Reading the head: when the timestamp still matches the copy held
   here, that copy is used instead of downloading the whole row again. The compare-and-swap on updated_at is
   unchanged, so a write from another device in between still makes commit() read again. */
const dbc = new Proxy(c, { get(t, k) {
  if (k !== 'from') { const v = t[k]; return typeof v === 'function' ? v.bind(t) : v }
  return (table) => {
    const q = t.from(table); if (table !== 'mc_state') return q
    return {
      select(cols, o) {
        if (!/\bdata\b/.test(cols)) return q.select(cols, o)
        let id = null
        const ch = { eq(col, v) { if (col === 'id') id = v; return ch }, async maybeSingle() {
          if (LAST && LAST.id === id) { const s = await stampOf(id).catch(() => null); if (s && s === LAST.stamp) return { data: { data: structuredClone(LAST.data), updated_at: s }, error: null } }
          const r = await t.from(table).select('data, updated_at').eq('id', id).maybeSingle()
          if (!r.error && r.data?.data) LAST = { id, data: structuredClone(r.data.data), stamp: r.data.updated_at }
          return r } }
        return ch
      },
      update(v) {
        const u = q.update(v); let id = null
        const ch = { eq(col, x) { if (col === 'id') id = x; u.eq(col, x); return ch }, async select() {
          const r = await u.select('id, updated_at')
          if (!r.error && Array.isArray(r.data) && r.data.length === 1 && v.data) LAST = { id, data: structuredClone(v.data), stamp: r.data[0].updated_at }
          return r } }
        return ch
      },
    }
  }
} })

export async function load() {
  let me = await who()
  /* A refresh can lose a race with another tab or with V1 for a moment: look once more before calling it signed out */
  if (!me) { await new Promise((r) => setTimeout(r, 1500)); me = await who() }
  if (!me) return { ok: false, reason: 'signed-out' }
  /* after this window's own save the new row is already here: only its timestamp is asked for */
  if (LAST && LAST.id === me.id) { const s = await stampOf(me.id); if (s && s === LAST.stamp) return { ok: true, data: structuredClone(LAST.data), stamp: s, me } }
  const { data, error } = await limit(c.from('mc_state').select('data,updated_at').eq('id', me.id), 45000).maybeSingle()
  if (error) return { ok: false, reason: 'error', message: error.message }
  if (!data?.data) return { ok: false, reason: 'empty' }
  LAST = { id: me.id, data: structuredClone(data.data), stamp: data.updated_at }
  return { ok: true, data: data.data, stamp: data.updated_at, me }
}

/* Every write goes through the Claude connector's own code (mcops.js, built by tools/build-glass-ops.mjs):
   the same operations and the same compare-and-swap commit(), which stamps savedAt, the per-row
   updatedAt and lastWrite the way V1's merge expects, refuses a change that would wipe a list, and keeps
   the prospects table in step. Loaded on first use. */
let OPS = null
export async function ops() {
  if (OPS) return OPS
  const me = await who(); if (!me) throw new Error('Signed out')
  const m = await import('./mcops.js?v=011257x')
  OPS = { m, uid: me.id, tools: m.makeTools(dbc, me.id) }
  return OPS
}
/* Preload in the background once signed in, so the first tick does not wait for it. */
export function warmOps() { ops().catch(() => {}) }
/* A named connector operation, exactly as Claude would run it: run('tick_habit', { id }) */
export async function run(name, args) {
  try { const o = await ops(); return await o.tools.call(name, args) } catch (e) { return { ok: false, text: e.message || String(e) } }
}
/* A raw change to the blob through the same commit(). fn mutates b in place. `shrink` lets one change
   remove more than one row from a collection, e.g. { tasks: 3 }. */
export async function commitBlob(fn, shrink) {
  try {
    const o = await ops()
    await o.m.commit(dbc, o.uid, (b) => { if (shrink) for (const [k, n] of Object.entries(shrink)) o.m.allowShrink(b, k, n - 1); fn(b); return { text: '' } })
    return { ok: true }
  } catch (e) { return { ok: false, reason: /changing at the same moment/.test(e.message || '') ? 'busy' : 'error', message: e.message || String(e) } }
}
/* Kept for the callers that already use them. */
export async function patchTasks(fn, shrink) {
  let out = null
  const r = await commitBlob((b) => { out = fn(Array.isArray(b.tasks) ? b.tasks.map((t) => ({ ...t })) : []); b.tasks = out }, shrink)
  return r.ok ? { ok: true, tasks: out } : r
}
export async function patchData(fn, shrink) {
  return commitBlob((b) => { Object.assign(b, fn(b)) }, shrink)
}

/* Invoices: the four owner-only tables (supabase/invoices.sql). Read like V1 invoicecloud.ts pull(). */
export async function loadInvoices() {
  const me = await who(); if (!me) return { ok: false, reason: 'signed-out' }
  const res = await Promise.all(['mc_invoices', 'mc_invoice_contacts', 'mc_invoice_accounts', 'mc_invoice_settings'].map((t) => c.from(t).select('*')))
  const bad = res.find((r) => r.error); if (bad) return { ok: false, reason: 'error', message: bad.error.message }
  const [inv, con, acc, set] = res.map((r) => r.data || [])
  return { ok: true, invoices: inv, contacts: con, accounts: acc, settings: set[0] || null }
}
/* Invoice writes the connector has no operation for, done exactly as V1 invoicecloud.ts pushes them:
   rows upserted by id (in V1's row shape), deletes as deleted_at, his profile upserted by owner. */
const INV_TABLES = ['mc_invoices', 'mc_invoice_contacts', 'mc_invoice_accounts']
export async function invoiceUpsert(table, rows) {
  if (!INV_TABLES.includes(table)) return { ok: false, message: 'Not an invoice table' }
  const { error } = await c.from(table).upsert(rows, { onConflict: 'id' })
  return error ? { ok: false, message: error.message } : { ok: true }
}
export async function invoiceDelete(table, ids) {
  if (!INV_TABLES.includes(table)) return { ok: false, message: 'Not an invoice table' }
  const now = new Date().toISOString()
  const { error } = await c.from(table).update({ deleted_at: now, updated_at: now }).in('id', ids)
  return error ? { ok: false, message: error.message } : { ok: true }
}
export async function invoiceSettings(profile) {
  const { error } = await c.from('mc_invoice_settings').upsert({ profile, updated_at: new Date().toISOString() }, { onConflict: 'owner' })
  return error ? { ok: false, message: error.message } : { ok: true }
}

/* ---------- Money (Compass tables + Revolut statement, same project) ---------- */
const COMPASS = ['compass_profile', 'compass_debts', 'compass_recurring', 'compass_transactions', 'compass_planned', 'compass_cycle_income']
export async function loadCompass() {
  const me = await who(); if (!me) return { ok: false, reason: 'signed-out' }
  const res = await Promise.all(COMPASS.map((t) => c.from(t).select('*')))
  const bad = res.find((r) => r.error); if (bad) return { ok: false, reason: 'error', message: bad.error.message }
  const [p, d, r, t, pl, ci] = res.map((x) => x.data || [])
  return { ok: true, data: { profile: p[0] || null, debts: d, recurring: r, transactions: t, planned: pl, cycleIncome: ci } }
}
export async function loadRevolut(fromDay) {
  const me = await who(); if (!me) return { ok: false, reason: 'signed-out' }
  const [bal, sync] = await Promise.all([c.rpc('revolut_balances'), c.from('mc_revolut_sync').select('synced_at, rows_total, range_to, current_displayed, pockets').maybeSingle()])
  const toRow = (r) => ({ day: String(r.day), started: String(r.started), product: String(r.product), amount: Number(r.amount), balance: r.balance === null ? null : Number(r.balance), category: String(r.category), internal: !!r.internal, state: String(r.state), description: String(r.description) })
  const page = (i) => c.from('mc_revolut_tx').select('day, started, product, amount, balance, category, internal, state, description').gte('day', fromDay).order('started', { ascending: true }).order('seq', { ascending: true }).order('id', { ascending: true }).range(i, i + 999)
  const rows = []
  for (let i = 0; i < 20000; i += 5000) {
    const res = await Promise.all([0, 1, 2, 3, 4].map((k) => page(i + k * 1000))); let full = true
    for (const { data, error } of res) { if (error) return { ok: false, reason: 'error', message: error.message }; for (const r of data || []) rows.push(toRow(r)); if (!data || data.length < 1000) full = false }
    if (!full) break
  }
  const pk = sync.data && sync.data.pockets && sync.data.pockets.length ? sync.data.pockets.map((p) => ({ name: p.name, balance: Number(p.balance) })) : ['Current', 'Savings', 'Deposit'].map((n) => (bal.data || []).find((b) => b.product === n)).filter(Boolean).map((b) => ({ name: b.product, balance: Number(b.balance) }))
  return { ok: true, rows, sync: sync.data || null, pockets: pk }
}
/* One write at a time into the Compass tables, only these tables. Callers gate it behind "Allow saving". */
export async function moneyOp(op) {
  const me = await who(); if (!me) return { ok: false, message: 'Signed out' }
  if (op.table && !COMPASS.includes(op.table)) return { ok: false, message: 'Table not allowed' }
  try {
    if (op.t === 'ins') { const { data, error } = await c.from(op.table).insert({ ...op.row, user_id: me.id }).select().single(); if (error) return { ok: false, message: error.message }; return { ok: true, row: data } }
    if (op.t === 'upd') { const { error } = await c.from(op.table).update(op.patch).eq('id', op.id); if (error) return { ok: false, message: error.message }; return { ok: true } }
    if (op.t === 'del') { const { error } = await c.from(op.table).delete().eq('id', op.id); if (error) return { ok: false, message: error.message }; return { ok: true } }
    if (op.t === 'settings') {
      const cur = await c.from('compass_profile').select('settings').eq('user_id', me.id).maybeSingle()
      if (cur.error) return { ok: false, message: cur.error.message }
      const { error } = await c.from('compass_profile').upsert({ user_id: me.id, settings: (() => { const o = (cur.data && cur.data.settings) || {}, m = { ...o, ...op.patch }; for (const k of ['skips', 'carryover', 'salaryFrom', 'quarterTasks', 'challenges']) if (op.patch[k]) m[k] = { ...(o[k] || {}), ...op.patch[k] }; return m })(), updated_at: new Date().toISOString() })
      if (error) return { ok: false, message: error.message }; return { ok: true }
    }
  } catch (e) { return { ok: false, message: String(e.message || e) } }
  return { ok: false, message: 'Unknown op' }
}

/* ---------- MyMind (mc_mymind rows, private preview bucket, `mymind` edge function) ---------- */
const MM_COLS = 'id,kind,url,title,site,description,body,note,image_path,via,created_at,trashed_at,done_at,folder'
export async function loadMyMind() {
  const me = await who(); if (!me) return { ok: false, reason: 'signed-out' }
  const { data, error } = await c.from('mc_mymind').select(MM_COLS).order('created_at', { ascending: false }).limit(5000)
  if (error) return { ok: false, reason: 'error', message: error.message }
  return { ok: true, rows: data || [] }
}
export async function mymindUrls(paths) {
  if (!paths.length) return {}
  const { data, error } = await c.storage.from('mymind').createSignedUrls(paths, 3600)
  if (error || !data) return {}
  const out = {}; for (const d of data) if (d.path && d.signedUrl) out[d.path] = d.signedUrl
  return out
}
/* Only done_at, trashed_at and folder change, and a row can be deleted for good. Nothing else is written from here. */
export async function mymindOp(op) {
  const me = await who(); if (!me) return { ok: false, message: 'Signed out' }
  try {
    if (op.t === 'upd') {
      const patch = {}; for (const k of ['done_at', 'trashed_at', 'folder', 'title', 'description']) if (k in op.patch) patch[k] = op.patch[k]
      const { error } = await c.from('mc_mymind').update(patch).eq('id', op.id); return error ? { ok: false, message: error.message } : { ok: true }
    }
    if (op.t === 'del') {
      const { error } = await c.from('mc_mymind').delete().eq('id', op.id); if (error) return { ok: false, message: error.message }
      if (op.path) await c.storage.from('mymind').remove([op.path]); return { ok: true }
    }
    if (op.t === 'save') {
      const { data: s } = await c.auth.getSession(); const token = s.session && s.session.access_token; if (!token) return { ok: false, message: 'Signed out' }
      const { data, error } = await c.functions.invoke('mymind', { method: 'POST', body: { op: 'save', via: 'Mission Control V2', ...op.body }, headers: { Authorization: `Bearer ${token}` } })
      if (error) return { ok: false, message: error.message }
      return data && data.ok ? { ok: true, duplicate: !!data.duplicate } : { ok: false, message: (data && data.error) || 'Could not save' }
    }
  } catch (e) { return { ok: false, message: String(e.message || e) } }
  return { ok: false, message: 'Unknown op' }
}

/* An Instagram link is a page, not a video: the server downloads it once and the address is kept (src/timeline/reel.tsx). */
export async function reelFetch(url) {
  const { data: s } = await c.auth.getSession(); const token = s.session && s.session.access_token; if (!token) return { ok: false, message: 'Sign in to fetch Instagram reels.' }
  const { data, error } = await c.functions.invoke('reel-fetch', { method: 'POST', body: { url }, headers: { Authorization: `Bearer ${token}` } })
  if (error) { let m = ''; try { m = (await error.context.clone().json()).message } catch {} return { ok: false, message: m || 'Could not reach the downloader.' } }
  return data && data.fileUrl ? { ok: true, fileUrl: data.fileUrl } : { ok: false, message: 'Could not reach the downloader.' }
}

/* ---------- Jar (momentum is replayed from the log, nothing is stored) ---------- */
/* The slow half of the Jar: prospects, the watch and Compass. The page draws from the row the app already holds and fills these in as they arrive. */
export async function loadJarExtras() {
  const me = await who(); if (!me) return { ok: false, reason: 'signed-out' }
  const since = new Date(Date.now() - 200 * 86400000).toISOString().slice(0, 10)
  const [pr, we, ac, cp] = await Promise.all([
    allProspects(me.id),
    c.from('zepp_wellness').select('day,sleep_secs,steps').gte('day', since).order('day', { ascending: true }).limit(1000),
    c.from('zepp_activities').select('start_date,start_date_local,moving_time').gte('start_date', since).order('start_date', { ascending: true }).limit(1000),
    loadCompass(),
  ])
  const touches = []
  for (const x of pr.data || []) for (const t of (x.data && x.data.touches) || []) if (t && t.day) touches.push({ day: t.day })
  const byDay = {}
  if (cp.ok) for (const t of cp.data.transactions) { if (t.kind === 'income') continue; const row = (byDay[t.occurred_on] ||= { paid: 0, saved: 0, spent: 0 }); if (t.kind === 'debt_payment') row.paid += Number(t.amount); else if (t.kind === 'saving') row.saved += Number(t.amount); else row.spent += Number(t.amount) }
  const debts = cp.ok ? cp.data.debts.filter((x) => x.status === 'active') : []
  const paidOn = (x) => cp.data.transactions.filter((t) => t.kind === 'debt_payment' && t.debt_id === x.id && t.occurred_on >= x.start_on).reduce((q, t) => q + Number(t.amount), 0)
  const left = (x) => Math.max(0, Number(x.principal_start) - paidOn(x))
  const baseline = cp.ok ? debts.reduce((a, x) => a + Number(x.original_amount ?? x.principal_start), 0) : 0
  const owed = cp.ok ? debts.reduce((a, x) => a + left(x), 0) : null
  const open = cp.ok ? debts.filter((x) => left(x) > 0) : []
  return {
    ok: true, prospects: (pr.data || []).length > 0, outreach: touches, body: we.data || [], sessions: ac.data || [],
    money: cp.ok ? { byDay, owed: Math.round(owed), openDebts: open.length, pct: baseline > 0 ? Math.round(Math.max(0, baseline - owed) / baseline * 100) : 100, monthly: open.reduce((a, x) => a + Number(x.monthly_payment), 0) } : null,
  }
}
export async function loadJar() {
  const r = await load(); if (!r.ok) return r
  const x = await loadJarExtras(); const d = r.data
  return { ok: true, habits: d.habits || [], habitLog: d.habitLog || [], tasks: d.tasks || [], focusSessions: d.focusSessions || [], reminders: d.reminders || [], goals: d.goals || [], routines: d.routines || [], routineLog: d.routineLog || [], slips: d.slips || [], reels: d.reels || [], reelFiles: d.reelFiles || {}, twoLives: d.twoLives || {}, outreach: x.ok ? x.outreach : [], body: x.ok ? x.body : [], sessions: x.ok ? x.sessions : [], money: x.ok ? x.money : null }
}

/* ---------- Doomscrolling news: ordinary notes in the folder "Doomscrolling news" (read only) ---------- */
export async function loadNews() {
  const r = await load(); if (!r.ok) return r
  const ids = new Set((r.data.noteFolders || []).filter((f) => f && String(f.name || '').trim().toLowerCase() === 'doomscrolling news').map((f) => f.id))
  return { ok: true, notes: (r.data.notes || []).filter((n) => n && ids.has(n.folderId)).map((n) => ({ id: n.id, body: String(n.body || ''), updatedAt: n.updatedAt || 0 })) }
}
/* Saving a reel to MyMind: one write each way, both gated by "Allow saving" in the page. Same table and function as the MyMind page. */
const keyOf = (url) => { const u = new URL(url); return u.hostname.toLowerCase().replace(/^www\./, '') + u.pathname.replace(/\/+$/, '') }
/* the Instagram pages in MyMind now, so a story saved from another device or by Claude shows as saved on the News page */
export async function mymindSaved() {
  const me = await who(); if (!me) return { ok: false }
  const { data, error } = await c.from('mc_mymind').select('url_key').eq('owner', me.id).is('trashed_at', null).like('url_key', 'instagram.com/%').order('created_at', { ascending: false }).limit(1000)
  return error ? { ok: false } : { ok: true, keys: (data || []).map((r) => r.url_key) }
}
export async function mymindUnsave(url) {
  const me = await who(); if (!me) return { ok: false, message: 'Signed out' }
  try {
    const f = await c.from('mc_mymind').select('id').eq('owner', me.id).eq('url_key', keyOf(url)).maybeSingle()
    if (f.error) return { ok: false, message: f.error.message }
    if (!f.data) return { ok: true }
    const { error } = await c.from('mc_mymind').update({ trashed_at: new Date().toISOString() }).eq('id', f.data.id)
    return error ? { ok: false, message: error.message } : { ok: true }
  } catch (e) { return { ok: false, message: String(e.message || e) } }
}
