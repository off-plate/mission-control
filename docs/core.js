/* The shared data core for every page module of the glass app.

   One rule: every change is a connector operation (mcops.js, the Claude connector's own code), run
   FIRST on the copy held in this page, so the screen updates at once with exactly what the server
   will compute, and THEN on the server through the same compare-and-swap commit(). After the server
   answers, the page reloads the row so it holds what every other device sees.

   Operations that create a row (add_, create_, repeat_, save_, import_) run on the server first, so
   the id the page shows is the id the server has. Signed out, everything runs on a demo copy only.

   Modules: import { core } from './core.js?v=...' and use
     core.blob()            the live state (his row, or the demo copy)
     core.M                 the connector's pure helpers (null until core.ready)
     core.op(name, args, { server })   run an operation; resolves to { ok, text }
     core.today()           YYYY-MM-DD in Prague
     core.seed(fn)          add demo rows: fn(blob) mutates the demo blob once
     core.onReady(fn)       call fn once the helpers have loaded */
function makeCore() {
let M = null, loading = null, ctx = null, DEMO = null
  const seeds = [], waiters = []
  const CREATE = /^(add_|create_|repeat_|save_|import_|link_people)/
  
  const core0 = {
    get M() { return M },
    get ready() { return !!M },
    get live() { return !!(ctx && ctx.REAL.on) },
    /* A sign-in is saved but his row is not here (still loading, or the load failed): show nothing and
       save nothing. Demo rows are only for a browser with no sign-in at all. */
    get pending() { return !core.live && Object.keys(localStorage).some((k) => /^sb-.*auth-token$/.test(k)) },
    blob() { return core.live ? ctx.REAL.raw : core.pending ? EMPTY : demo() },
    today() { return M ? M.dateKey() : new Intl.DateTimeFormat('sv-SE', { timeZone: 'Europe/Prague' }).format(new Date()) },
    /* never inside the caller's own module evaluation: its later consts do not exist yet and the import would die */
    seed(fn) { seeds.push(fn); if (DEMO) queueMicrotask(() => { sow(fn); ctx && ctx.render() }) },
    onReady(fn) { if (M) fn(); else waiters.push(fn) },
    load,
    op,
  }
  
  function initCore0(c) { ctx = c; load(); setTimeout(() => flush(), 2500); setInterval(() => flush(), 20000); return core }
  
  function load() {
    if (loading) return loading
    loading = import('./mcops.js?v=242327x').then((m) => { M = m; waiters.splice(0).forEach((f) => { try { f() } catch (e) { console.error(e) } }); ctx && ctx.render() })
      .catch((e) => { loading = null; console.error('mcops.js', e) })
    return loading
  }
  
  const shape = () => ({ schema: 'v1', savedAt: 1, tasks: [], projects: [], habits: [], habitLog: [], routines: [], routineLog: [], goals: [], slips: [], countdowns: [], notes: [], noteFolders: [], reminders: [], reminderLists: [], ideaBoard: [], people: [], personContacts: [], personBonds: [], prospects: [], focusSessions: [], gymGoals: [], invoices: [], invoiceClients: [], graveyard: [] })
  const EMPTY = shape()
  const sow = (f) => { try { f(DEMO) } catch (e) { console.error('demo seed', e) } } // one bad seed must not stop the rest
  function demo() {
    if (!DEMO) { DEMO = shape(); seeds.forEach(sow) }
    return DEMO
  }
  
  /* A supabase-js lookalike over one in-page blob: enough for commit()/readHead() and nothing else. */
  function memDb(holder) {
    let stamp = 'local-' + Date.now()
    const q = (table) => {
      const st = { table, op: 'select', vals: null }
      const res = () => {
        if (table !== 'mc_state') return { data: null, error: { message: 'no table here' }, count: 0 }
        if (st.op === 'update') { holder.blob = st.vals.data; stamp = st.vals.updated_at; return { data: [{ id: 'me' }], error: null } }
        return { data: { data: holder.blob, updated_at: stamp }, error: null }
      }
      const chain = {
        select() { return chain }, eq() { return chain }, order() { return chain }, limit() { return chain }, in() { return chain },
        update(v) { st.op = 'update'; st.vals = v; return chain },
        upsert() { return chain }, delete() { return chain },
        maybeSingle() { return Promise.resolve(res()) }, single() { return Promise.resolve(res()) },
        then(ok, bad) { return Promise.resolve(res()).then(ok, bad) },
      }
      return chain
    }
    return { from: q, noHeadCache: true }
  }
  
  /* one at a time: two ticks in a row would otherwise both start from the same copy and the first would vanish */
  let localChain = Promise.resolve()
  function runLocal(name, args) { const p = localChain.then(() => runLocalNow(name, args)); localChain = p.catch(() => {}); return p }
  async function runLocalNow(name, args) {
    await load()
    const holder = { blob: structuredClone(core.blob()) }
    const r = await M.makeTools(memDb(holder), 'me').call(name, args)
    if (r.ok) {
      if (core.live) ctx.REAL.raw = holder.blob; else DEMO = holder.blob
    }
    return r
  }
  
  /* Server calls run one after another, in the order he made them. Without a connection a change is
     kept in this browser (localStorage mc-outbox) and sent, in order, when the connection is back or on the
     next open. A refusal from the server is shown and dropped; a network failure is kept. */
  let chain = Promise.resolve(), pending = 0, refreshT = 0
  const OUTK = 'mc-outbox'
  const outbox = () => { try { return JSON.parse(localStorage.getItem(OUTK) || '[]') } catch { return [] } }
  const setOutbox = (a) => { try { localStorage.setItem(OUTK, JSON.stringify(a)) } catch {} }
  const netFail = (t) => /failed to fetch|networkerror|load failed|network request failed|fetch failed|timed? ?out/i.test(t || '')
  let refused = '' // why the server said no to the last change; stays on the button until a save works again
  const barMsg = () => { const n = outbox().length; ctx.REAL.msg = n ? `Offline, ${n} ${n === 1 ? 'change' : 'changes'} held here` : (pending ? 'saving' : ''); ctx.REAL.refused = refused; ctx.setBar && ctx.setBar() }
  function hold(name, args) { const a = outbox(); a.push({ name, args, at: Date.now() }); setOutbox(a); barMsg(); return { ok: true, held: true, text: 'Held until the connection is back' } }
  /* keep=false: the caller holds the text itself (Notes) and tries again, so nothing goes to the outbox */
  function serverRun(name, args, keep = true) {
    if (typeof navigator !== 'undefined' && navigator.onLine === false) return Promise.resolve(keep ? hold(name, args) : { ok: false, net: true, text: 'You are offline' })
    pending++
    barMsg()
    /* held changes were made earlier, so they go first; if they still cannot go, this one waits behind them */
    const p = chain.then(async () => { if (outbox().length) { await drain(); if (outbox().length) return { ok: false, text: 'Failed to fetch' } } return ctx.REAL.mod.run(name, args) }).then((r) => {
      pending--
      if (!r.ok && netFail(r.text) && !keep) { barMsg(); return { ok: false, net: true, text: 'No connection' } }
      if (!r.ok && netFail(r.text)) { hold(name, args); return { ok: true, held: true, text: r.text } }
      if (r.ok) refused = ''
      else { ctx.REAL.stamp = null; if (keep) { refused = String(r.text || 'The server refused the change').slice(0, 160); ctx.toast('Not saved: ' + r.text) } } // no stamp: the refresh below puts the server's copy back
      barMsg()
      clearTimeout(refreshT); refreshT = setTimeout(() => { if (!pending) ctx.refresh() }, r.ok ? 900 : 0)
      return r
    })
    chain = p.catch(() => {})
    return p
  }
  async function drain() {
    let a = outbox()
    while (a.length) {
      const it = a[0]
      const r = await ctx.REAL.mod.run(it.name, it.args)
      if (!r.ok && netFail(r.text)) return
      if (!r.ok) ctx.toast('A held change was not saved: ' + r.text)
      a = outbox().slice(1); setOutbox(a)
    }
  }
  let flushing = null
  function flush() {
    if (flushing) return flushing
    if (!core.live || (typeof navigator !== 'undefined' && navigator.onLine === false) || !outbox().length) return Promise.resolve()
    const p = chain.then(drain)
    chain = p.catch(() => {})
    flushing = p.catch(() => {}).then(() => { flushing = null; barMsg(); return ctx.refresh() })
    return flushing
  }
  if (typeof window !== 'undefined') { addEventListener('online', () => flush()); addEventListener('offline', () => barMsg())
    /* closing the tab while a save is on its way would lose it: let the browser ask */
    addEventListener('beforeunload', (e) => { if (pending) { e.preventDefault(); e.returnValue = '' } }) }
  core0.flush = flush
  core0.held = () => outbox().length

  async function op(name, args = {}, o = {}) {
    if (core.pending) { const text = 'Your data is not loaded yet, so nothing was changed.'; ctx && ctx.toast(text); return { ok: false, text } }
    if (core.live && (o.server || CREATE.test(name))) {
      const r = await serverRun(name, args, o.hold !== false)
      if (r.ok && !r.held) {
        /* a refresh is skipped while another save is on its way, and this change would stay off the screen */
        for (let i = 0; i < 5 && pending; i++) await chain
        await ctx.refresh(); ctx.render() }
      else if (r.held) ctx.toast('No connection. Kept here, it will be added when you are back online.')
      return r
    }
    const r = await runLocal(name, args)
    if (!r.ok) { ctx.toast(r.text); return r }
    ctx.render()
    if (core.live) serverRun(name, args)
    return r
  }
  
  /* held changes count: re-reading the server before they are sent would take them off his screen */
  core0.pendingWrites = () => pending + outbox().length
  core0.initCore = initCore0
  
  const core = core0
  return core
}
/* One core per page, whatever version string a module imported it with. */
export const core = globalThis.__mcCore || (globalThis.__mcCore = makeCore())
export const initCore = (c) => core.initCore(c)
export const pendingWrites = () => core.pendingWrites()
