/* MyMind (2026-10-28): everything he shares into Mission Control, kept in one
   grid. A link, a photo or a piece of text arrives from the iPhone share sheet
   (Scriptable), the Chrome extension, or is pasted/dropped right here.

   Same rules as Bills: its own table, its own sign-in gate, and nothing in the
   big app-state blob. Previews are private files; signed links are fetched only
   for the cards on screen. Delete moves to trash for 30 days, then goes. */
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { BillsSignIn, useCompassAccount } from './billspage'
import { Sheet } from './modals'
import { Band, Select } from './ui'
import {
  callFunction, deleteMyMind, mymindImageUrls, onMyMindChange, readMyMind, SUPABASE_ENABLED, updateMyMind, type MyMindRow,
} from './supabase'

const TRASH_DAYS = 30
const PAGE = 48

type Sort = 'newest' | 'oldest' | 'source' | 'title'
const SORTS: { id: Sort; label: string }[] = [
  { id: 'newest', label: 'Newest first' }, { id: 'oldest', label: 'Oldest first' },
  { id: 'source', label: 'Source A to Z' }, { id: 'title', label: 'Title A to Z' },
]

type Filter = 'all' | 'instagram' | 'youtube' | 'web' | 'photos' | 'text' | 'done' | 'trash'
const FILTERS: { id: Filter; label: string }[] = [
  { id: 'all', label: 'All' }, { id: 'instagram', label: 'Instagram' }, { id: 'youtube', label: 'YouTube' },
  { id: 'web', label: 'Web' }, { id: 'photos', label: 'Photos' }, { id: 'text', label: 'Text' }, { id: 'done', label: 'Done' }, { id: 'trash', label: 'Trash' },
]

/** Folders from the December cleanup. A row with no folder counts as Unsorted. */
const FOLDERS = ['Claude & AI', 'Design & websites', 'Content & video', 'Business & money', 'Mindset & habits',
  'Health & fitness', 'Travel & places', 'Gifts & shopping', 'Dev & tools', 'Unsorted']
const FOLDER_COLOR: Record<string, string> = {
  'Claude & AI': '#F0956F', 'Design & websites': '#B79CF2', 'Content & video': '#F29CB7', 'Business & money': '#7DD6A0',
  'Mindset & habits': '#FFC94A', 'Health & fitness': '#9BD95B', 'Travel & places': '#7FD8F5', 'Gifts & shopping': '#FF9F7A', 'Dev & tools': '#9DB4C7',
}
const folderOf = (r: MyMindRow) => (r.folder && FOLDERS.includes(r.folder) ? r.folder : 'Unsorted')

const isInstagram = (r: MyMindRow) => /(^|\.)instagram\.com$/.test(r.site)
const isYouTube = (r: MyMindRow) => /youtube\.com$|^youtu\.be$/.test(r.site)

function matches(r: MyMindRow, f: Filter): boolean {
  if (f === 'trash') return !!r.trashed_at
  if (r.trashed_at) return false
  if (f === 'done') return !!r.done_at
  if (r.done_at) return false     // gone through: only the Done list shows it
  if (f === 'instagram') return isInstagram(r)
  if (f === 'youtube') return isYouTube(r)
  if (f === 'web') return r.kind === 'link' && !isInstagram(r) && !isYouTube(r)
  if (f === 'photos') return r.kind === 'image'
  if (f === 'text') return r.kind === 'text'
  return true
}

function ago(iso: string): string {
  const days = Math.floor((Date.now() - new Date(iso).getTime()) / 86400000)
  if (days <= 0) return 'Today'
  if (days === 1) return 'Yesterday'
  if (days < 7) return `${days} days ago`
  return new Date(iso).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: days > 300 ? 'numeric' : undefined })
}

/** A photo from paste or drop, shrunk to a 1600 px JPEG before it travels. */
async function shrink(file: Blob): Promise<string> {
  const bmp = await createImageBitmap(file)
  const k = Math.min(1, 1600 / Math.max(bmp.width, bmp.height))
  const c = document.createElement('canvas')
  c.width = Math.round(bmp.width * k); c.height = Math.round(bmp.height * k)
  c.getContext('2d')!.drawImage(bmp, 0, 0, c.width, c.height)
  const blob: Blob = await new Promise((res, rej) => c.toBlob((b) => (b ? res(b) : rej(new Error('Could not read the image'))), 'image/jpeg', 0.82))
  return await new Promise((res, rej) => {
    const fr = new FileReader()
    fr.onload = () => res(String(fr.result).split(',')[1] ?? '')
    fr.onerror = () => rej(new Error('Could not read the image'))
    fr.readAsDataURL(blob)
  })
}

export async function saveToMyMind(body: Record<string, unknown>): Promise<{ ok: boolean; title?: string; duplicate?: boolean; error?: string }> {
  const r = await callFunction('mymind', { method: 'POST', body: { op: 'save', via: 'MyMind page', ...body } })
  if (r.ok) return r.data as { ok: boolean; title?: string; duplicate?: boolean; error?: string }
  return { ok: false, error: r.reason === 'signed-out' ? 'Sign in first' : r.message || 'Could not reach MyMind' }
}

/** How many columns fit. Cards are dealt out row by row (1st left, 2nd next to it...), so the newest
    sit across the top and the order reads left to right, then down, not down each column first. */
function useColumns(): [(el: HTMLDivElement | null) => void, number] {
  /* A state-held element, not a ref: the grid only exists once the page has signed in and loaded, and again after
     every switch between Folders and All items, so the observer has to start whenever the element appears. */
  const [el, setEl] = useState<HTMLDivElement | null>(null)
  const [n, setN] = useState(2)
  useEffect(() => {
    if (!el) return
    const fit = () => {
      const wide = window.matchMedia('(min-width: 640px)').matches
      const min = wide ? 210 : 150, gap = wide ? 14 : 10
      setN(Math.max(1, Math.floor((el.clientWidth + gap) / (min + gap))))
    }
    fit()
    const ro = new ResizeObserver(fit)
    ro.observe(el)
    return () => ro.disconnect()
  }, [el])
  return [setEl, n]
}

export function MyMindPage() {
  const signedIn = useCompassAccount()
  const [rows, setRows] = useState<MyMindRow[] | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [filter, setFilter] = useState<Filter>('all')
  const [view, setViewState] = useState<'folders' | 'all'>(() => (localStorage.getItem('mm-view') === 'all' ? 'all' : 'folders'))
  const setView = (v: 'folders' | 'all') => { setViewState(v); setFolder(null); try { localStorage.setItem('mm-view', v) } catch { /* private mode */ } }
  const [folder, setFolder] = useState<string | null>(null)   // the folder that is open (Folders view only)
  const [q, setQ] = useState('')
  const [sort, setSort] = useState<Sort>('newest')
  const [shown, setShown] = useState(PAGE)
  const [urls, setUrls] = useState<Record<string, string>>({})
  const [open, setOpen] = useState<string | null>(null)
  const [adding, setAdding] = useState('')
  const [status, setStatus] = useState<string | null>(null)
  const [drag, setDrag] = useState(false)
  const asked = useRef<Set<string>>(new Set())
  const [gridRef, cols] = useColumns()

  const load = useCallback(async () => {
    try {
      const all = await readMyMind()
      if (!all) return
      /* Trash older than 30 days is gone for good. */
      const cutoff = Date.now() - TRASH_DAYS * 86400000
      const stale = all.filter((r) => r.trashed_at && new Date(r.trashed_at).getTime() < cutoff)
      for (const r of stale) { try { await deleteMyMind(r) } catch { /* try again next time */ } }
      setRows(all.filter((r) => !stale.includes(r)))
      setError(null)
    } catch (e) { setError(e instanceof Error ? e.message : 'Could not load') }
  }, [])
  useEffect(() => { if (signedIn) void load(); else setRows(null) }, [signedIn, load])

  /* Stays current on its own: the live feed pushes a save the moment it lands; coming back to the tab reloads;
     a slow poll covers a dropped connection (a phone that slept, a laptop that woke). */
  useEffect(() => {
    if (!signedIn) return
    let t: number | undefined
    const soon = () => { window.clearTimeout(t); t = window.setTimeout(() => void load(), 250) }
    const off = onMyMindChange(soon)
    const visible = () => { if (document.visibilityState === 'visible') soon() }
    document.addEventListener('visibilitychange', visible)
    window.addEventListener('focus', visible)
    const poll = window.setInterval(visible, 30000)
    return () => { off(); document.removeEventListener('visibilitychange', visible); window.removeEventListener('focus', visible); window.clearInterval(poll); window.clearTimeout(t) }
  }, [signedIn, load])

  const list = useMemo(() => {
    const needle = q.trim().toLowerCase()
    const out = (rows ?? []).filter((r) => matches(r, filter) && (view !== 'folders' || !folder || folderOf(r) === folder) && (!needle ||
      `${r.title} ${r.site} ${r.description} ${r.body}`.toLowerCase().includes(needle)))
    const byDate = (a: MyMindRow, b: MyMindRow) => (a.created_at < b.created_at ? -1 : a.created_at > b.created_at ? 1 : 0)
    const text = (r: MyMindRow, k: 'site' | 'title') => (r[k] || r.title || r.site).toLowerCase()
    if (sort === 'oldest') out.sort(byDate)
    else if (sort === 'source') out.sort((a, b) => text(a, 'site').localeCompare(text(b, 'site')) || byDate(b, a))
    else if (sort === 'title') out.sort((a, b) => text(a, 'title').localeCompare(text(b, 'title')))
    else out.sort((a, b) => byDate(b, a))
    return out
  }, [rows, filter, folder, q, sort])
  useEffect(() => { setShown(PAGE) }, [filter, folder, q, sort])
  /* Folder tiles: how many live items each holds, and its three newest titles as the sheets peeking out. */
  const tiles = useMemo(() => {
    const m: Record<string, MyMindRow[]> = {}
    for (const r of rows ?? []) if (matches(r, 'all')) (m[folderOf(r)] ||= []).push(r)
    for (const k of Object.keys(m)) m[k].sort((a, b) => (a.created_at < b.created_at ? 1 : -1))
    return FOLDERS.filter((f) => m[f]?.length).map((f) => ({ name: f, items: m[f] }))
  }, [rows])
  const showTiles = view === 'folders' && !folder && !q.trim()
  const visible = list.slice(0, shown)

  /* Signed preview links for just the cards on screen. */
  useEffect(() => {
    const need = visible.map((r) => r.image_path).filter((p): p is string => !!p && !asked.current.has(p))
    if (!need.length) return
    need.forEach((p) => asked.current.add(p))
    void mymindImageUrls(need).then((m) => setUrls((u) => ({ ...u, ...m })))
  }, [visible])

  const flash = (t: string) => { setStatus(t); window.setTimeout(() => setStatus((s) => (s === t ? null : s)), 3200) }

  const addLink = useCallback(async (text: string) => {
    const v = text.trim()
    if (!v) return
    flash('Saving...')
    const isUrl = /^https?:\/\//i.test(v)
    const r = await saveToMyMind(isUrl ? { url: v } : { text: v })
    if (!r.ok) { flash(r.error ?? 'Could not save'); return }
    flash(r.duplicate ? 'Already saved, moved to the top' : 'Saved')
    await load()
  }, [load])

  const addFile = useCallback(async (f: Blob) => {
    flash('Saving photo...')
    try {
      const r = await saveToMyMind({ image_b64: await shrink(f) })
      if (!r.ok) { flash(r.error ?? 'Could not save'); return }
      flash('Saved'); await load()
    } catch (e) { flash(e instanceof Error ? e.message : 'Could not save') }
  }, [load])

  /* Paste anywhere on the page (not into a field): a copied link, text or image. */
  useEffect(() => {
    if (!signedIn) return
    const onPaste = (e: ClipboardEvent) => {
      const t = e.target as HTMLElement | null
      if (t && (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA' || t.isContentEditable)) return
      const img = [...(e.clipboardData?.items ?? [])].find((i) => i.type.startsWith('image/'))?.getAsFile()
      if (img) { e.preventDefault(); void addFile(img); return }
      const txt = e.clipboardData?.getData('text')
      if (txt?.trim()) { e.preventDefault(); void addLink(txt) }
    }
    window.addEventListener('paste', onPaste)
    return () => window.removeEventListener('paste', onPaste)
  }, [signedIn, addFile, addLink])

  const onDrop = (e: React.DragEvent) => {
    e.preventDefault(); setDrag(false)
    const f = [...e.dataTransfer.files].find((x) => x.type.startsWith('image/'))
    if (f) { void addFile(f); return }
    const u = e.dataTransfer.getData('text/uri-list') || e.dataTransfer.getData('text/plain')
    if (u) void addLink(u.split('\n')[0])
  }

  if (!SUPABASE_ENABLED) return <div className="page mm-page"><Band title="MyMind" /><div className="mm-empty">Sync is off in this build, so MyMind has nothing to read.</div></div>
  if (signedIn === null) return <div className="page mm-page"><Band title="MyMind" /></div>
  if (!signedIn) return <div className="page bills-page"><Band title="MyMind" /><BillsSignIn /></div>

  const current = open ? (rows ?? []).find((r) => r.id === open) ?? null : null
  const count = (rows ?? []).filter((r) => !r.trashed_at && !r.done_at).length

  return (
    <div className={`page mm-page${drag ? ' is-drag' : ''}`}
      onDragOver={(e) => { e.preventDefault(); setDrag(true) }} onDragLeave={(e) => { if (e.currentTarget === e.target) setDrag(false) }} onDrop={onDrop}>
      <Band title="MyMind" metrics={rows ? [{ v: String(count), k: 'to go through' }] : undefined} />

      <div className="mm-tools">
        <input className="mm-field" type="search" placeholder="Search what you saved" aria-label="Search MyMind" value={q} onChange={(e) => setQ(e.target.value)} />
        <input className="mm-field" type="url" inputMode="url" placeholder="Paste a link and press Enter" aria-label="Save a link"
          value={adding} onChange={(e) => setAdding(e.target.value)}
          onKeyDown={(e) => { if (e.key === 'Enter') { void addLink(adding); setAdding('') } }} />
        <Select className="mm-sort" ariaLabel="Sort by" value={sort} onChange={setSort} options={SORTS.map((s) => ({ value: s.id, label: s.label }))} />
      </div>
      <div className="mm-chips mm-views" role="group" aria-label="View">
        <button className={`mm-chip${view === 'folders' ? ' is-on' : ''}`} aria-pressed={view === 'folders'} onClick={() => setView('folders')}>Folders</button>
        <button className={`mm-chip${view === 'all' ? ' is-on' : ''}`} aria-pressed={view === 'all'} onClick={() => setView('all')}>All items</button>
      </div>
      {!showTiles && (
      <div className="mm-chips" role="group" aria-label="Show">
        {FILTERS.map((f) => (
          <button key={f.id} className={`mm-chip${filter === f.id ? ' is-on' : ''}`} aria-pressed={filter === f.id} onClick={() => setFilter(f.id)}>{f.label}</button>
        ))}
      </div>
      )}
      {view === 'folders' && folder && !q.trim() && (
        <div className="mm-crumb"><button className="mm-chip" onClick={() => setFolder(null)}>All folders</button><h2>{folder}</h2><span className="mm-n">{list.length}</span></div>
      )}
      {status && <div className="mm-status" role="status">{status}</div>}

      {error && <div className="mm-empty">Could not load MyMind: {error}</div>}
      {!error && !rows && <div className="mm-empty">Loading...</div>}
      {rows && !list.length && !error && (
        <div className="mm-empty">{q ? 'Nothing matches. Try fewer words.' : filter === 'trash' ? 'Trash is empty.' : filter === 'done' ? 'Nothing marked done yet.' : 'Nothing here yet. Share a link from your phone, or paste one on this page.'}</div>
      )}

      {showTiles && rows && (
        <div className="mm-folderwall">
          {tiles.map((t) => {
            const top = t.items.slice(0, 3)
            return (
              <div key={t.name} className={`folder${t.name === 'Unsorted' ? ' f-unsorted' : ''}`}
                style={t.name === 'Unsorted' ? undefined : { ['--mark' as string]: FOLDER_COLOR[t.name], ['--back' as string]: `color-mix(in oklab, ${FOLDER_COLOR[t.name]} 76%, #3a3a3a)` }}>
                <button className="folder-open" onClick={() => setFolder(t.name)} aria-label={`Open ${t.name}`} />
                <div className="f-back" aria-hidden="true" />
                {top.map((r, i) => <div key={r.id} className={`f-paper p${i + 1 + 3 - top.length}`} aria-hidden="true">{r.title || r.site}</div>)}
                <div className="f-front" aria-hidden="true">
                  <h3>{t.name}</h3>
                  <div className="proj-stats"><span><b>{t.items.length}</b> items</span></div>
                </div>
              </div>
            )
          })}
        </div>
      )}

      {!showTiles && <div className="mm-grid" ref={gridRef}>
        {Array.from({ length: cols }, (_, c) => (
          <div className="mm-col" key={c}>
            {visible.filter((_, i) => i % cols === c).map((r) => (
              <button key={r.id} className="mm-card" onClick={() => setOpen(r.id)}>
                {r.image_path && urls[r.image_path]
                  ? <img className="mm-img" src={urls[r.image_path]} alt="" loading="lazy" />
                  : <div className={`mm-img mm-ph${r.kind === 'text' ? ' is-text' : ''}`}>{r.kind === 'text' ? r.body.slice(0, 120) : r.site || 'Photo'}</div>}
                <div className="mm-tx">
                  <div className="mm-tt">{r.title || r.site}</div>
                  <div className="mm-mt">{r.kind === 'link' ? r.site : r.kind === 'image' ? 'Photo' : 'Text'} / {ago(r.created_at)}</div>
                </div>
              </button>
            ))}
          </div>
        ))}
      </div>}
      {!showTiles && list.length > shown && <button className="btn mm-more" onClick={() => setShown((n) => n + PAGE)}>Show more ({list.length - shown})</button>}

      {current && (
        <Sheet title="MyMind" onClose={() => setOpen(null)}>
          <Detail row={current} url={current.image_path ? urls[current.image_path] : undefined}
            onChange={(patch) => setRows((rs) => (rs ?? []).map((r) => (r.id === current.id ? { ...r, ...patch } : r)))}
            onClose={() => setOpen(null)}
            onGone={() => { setRows((rs) => (rs ?? []).filter((r) => r.id !== current.id)); setOpen(null) }}
            onError={flash} />
        </Sheet>
      )}
    </div>
  )
}

function Detail({ row, url, onChange, onClose, onGone, onError }: {
  row: MyMindRow; url?: string; onChange: (p: Partial<MyMindRow>) => void; onClose: () => void; onGone: () => void; onError: (m: string) => void
}) {
  const [sure, setSure] = useState(false)
  const run = async (fn: () => Promise<void>) => { try { await fn() } catch (e) { onError(e instanceof Error ? e.message : 'Something went wrong') } }
  const patch = (p: Partial<Pick<MyMindRow, 'trashed_at' | 'done_at' | 'folder'>>) => run(async () => { await updateMyMind(row.id, p); onChange(p); onClose() })
  return (
    <div className="mm-detail">
      <div className="mm-actions">
        {row.url && <a className="btn btn-primary" href={row.url} target="_blank" rel="noreferrer">Open original</a>}
        {!row.trashed_at && !row.done_at && <button className="btn" onClick={() => void patch({ done_at: new Date().toISOString() })}>Mark done</button>}
        {!row.trashed_at && row.done_at && <button className="btn" onClick={() => void patch({ done_at: null })}>Back to the list</button>}
        {!row.trashed_at && !sure && <button className="btn mm-danger" onClick={() => setSure(true)}>Move to trash</button>}
        {!row.trashed_at && sure && <button className="btn mm-danger is-sure" onClick={() => void patch({ trashed_at: new Date().toISOString() })}>Yes, trash it (kept {TRASH_DAYS} days)</button>}
        {row.trashed_at && <button className="btn btn-primary" onClick={() => void patch({ trashed_at: null })}>Restore</button>}
        {row.trashed_at && !sure && <button className="btn mm-danger" onClick={() => setSure(true)}>Delete forever</button>}
        {row.trashed_at && sure && <button className="btn mm-danger is-sure" onClick={() => void run(async () => { await deleteMyMind(row); onGone() })}>Yes, delete forever</button>}
      </div>
      {!row.trashed_at && (
        <Select className="mm-folder" ariaLabel="Move to folder" value={folderOf(row)}
          onChange={(f: string) => void run(async () => { await updateMyMind(row.id, { folder: f }); onChange({ folder: f }) })}
          options={FOLDERS.map((f) => ({ value: f, label: f }))} />
      )}
      {url && (row.url
        ? <a className="mm-biglink" href={row.url} target="_blank" rel="noreferrer" aria-label="Open original"><img className="mm-big" src={url} alt="" /></a>
        : <img className="mm-big" src={url} alt="" />)}
      <h3 className="mm-dt">{row.url ? <a href={row.url} target="_blank" rel="noreferrer">{row.title || row.site}</a> : (row.title || row.site)}</h3>
      <div className="mm-mt">{row.kind === 'link' ? row.site : row.kind === 'image' ? 'Photo' : 'Text'} / saved {ago(row.created_at)}{row.via ? ` / via ${row.via}` : ''}</div>
      {row.kind === 'text' && <p className="mm-body">{row.body}</p>}
    </div>
  )
}
