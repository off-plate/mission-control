/* MyMind page for V2. Reads the Mission Control MyMind table (mc_mymind) and its private preview bucket only.
   Signed out it shows invented demo items. Changes (done, trash, folder, delete, save) need "Allow saving". */
let X = null
const M = { rows: null, demo: null, loading: false, urls: {}, asked: new Set(), err: '', status: '' }
const FOLDERS = ['Claude & AI', 'Design & websites', 'Content & video', 'Business & money', 'Mindset & habits', 'Health & fitness', 'Travel & places', 'Gifts & shopping', 'Dev & tools', 'Unsorted']
const FCOL = { 'Claude & AI': '#F0956F', 'Design & websites': '#B79CF2', 'Content & video': '#F29CB7', 'Business & money': '#7DD6A0', 'Mindset & habits': '#FFC94A', 'Health & fitness': '#9BD95B', 'Travel & places': '#7FD8F5', 'Gifts & shopping': '#FF9F7A', 'Dev & tools': '#9DB4C7', Unsorted: 'rgba(255,255,255,.55)' }
const FILTERS = [['all', 'All'], ['instagram', 'Instagram'], ['youtube', 'YouTube'], ['web', 'Web'], ['photos', 'Photos'], ['text', 'Text'], ['done', 'Done'], ['trash', 'Trash']]
const SORTS = [['newest', 'Newest first'], ['oldest', 'Oldest first'], ['source', 'Source A to Z'], ['title', 'Title A to Z']]
const PAGE = 48
const folderOf = (r) => (r.folder && FOLDERS.includes(r.folder) ? r.folder : 'Unsorted')
const isIG = (r) => /(^|\.)instagram\.com$/.test(r.site || '')
const isYT = (r) => /youtube\.com$|^youtu\.be$/.test(r.site || '')
function matches(r, f) {
  if (f === 'trash') return !!r.trashed_at
  if (r.trashed_at) return false
  if (f === 'done') return !!r.done_at
  if (r.done_at) return false
  if (f === 'instagram') return isIG(r)
  if (f === 'youtube') return isYT(r)
  if (f === 'web') return r.kind === 'link' && !isIG(r) && !isYT(r)
  if (f === 'photos') return r.kind === 'image'
  if (f === 'text') return r.kind === 'text'
  return true
}
function ago(iso) {
  const days = Math.floor((Date.now() - new Date(iso).getTime()) / 86400000)
  if (days <= 0) return 'Today'
  if (days === 1) return 'Yesterday'
  if (days < 7) return `${days} days ago`
  return new Date(iso).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: days > 300 ? 'numeric' : undefined })
}

/* X posts arrive titled just "X" (the server cannot read the page). X's public embed lookup answers the browser with the
   author and the post's text, so the page fills them in itself and keeps them on the row when saving is allowed. */
const X_POST = /^https?:\/\/(?:www\.|mobile\.)?(?:x|twitter)\.com\/[^/]+(?:\/[^/]+)?\/status\/\d+/i
const isX = (r) => X_POST.test(r.url || '')
const bare = (r) => isX(r) && !r.description && /^(x|x\.com|twitter|twitter\.com)?$/i.test((r.title || '').trim())
const xAsked = new Set()
let xChain = Promise.resolve()
function xFill(list) {
  for (const r of list) {
    if (!bare(r) || xAsked.has(r.id)) continue
    xAsked.add(r.id)
    xChain = xChain.then(async () => {
      const res = await fetch('https://publish.x.com/oembed?omit_script=1&dnt=true&url=' + encodeURIComponent(r.url), { signal: AbortSignal.timeout(8000) })
      if (!res.ok) return
      const j = await res.json(), p = new DOMParser().parseFromString(j.html || '', 'text/html').querySelector('blockquote p')
      if (p) p.querySelectorAll('br').forEach((b) => b.replaceWith(' '))
      const text = (p ? p.textContent : '').replace(/(https?:\/\/t\.co\/\S+|pic\.twitter\.com\/\S+)/g, '').replace(/\s+/g, ' ').trim()
      const who = String(j.author_name || '').replace(/:/g, '').trim() || 'X'
      const patch = { title: text ? `${who}: ${text.length > 100 ? text.slice(0, 97).replace(/\s+\S*$/, '') + '...' : text}` : `Post by ${who}, no text`, description: (text || `Post by ${who} with a picture, video or link only.`).slice(0, 1000) }
      Object.assign(r, patch); X.render()
      if (real() && X.REAL.write) await X.REAL.mod.mymindOp({ t: 'upd', id: r.id, patch })
    }).catch(() => {})
  }
}

/* ---------- demo (invented) ---------- */
function demoRows() {
  const now = Date.now(), items = [
    ['link', 'How a small studio plans a year of work', 'studio-notes.example.com', 'Design & websites'], ['link', 'Ten quiet habits that stick', 'habits.example.com', 'Mindset & habits'],
    ['link', 'Reel: three gym mistakes', 'instagram.com', 'Health & fitness'], ['link', 'Reel: a 5 minute pasta', 'instagram.com', 'Unsorted'], ['link', 'Building a tiny CRM in a weekend', 'youtube.com', 'Dev & tools'],
    ['link', 'Why cash flow beats profit', 'money.example.com', 'Business & money'], ['text', 'Idea: weekly review on Sunday evening', '', 'Mindset & habits'], ['text', 'Gift for Sam: a good notebook', '', 'Gifts & shopping'],
    ['link', 'Prompting patterns that work', 'ai-notes.example.com', 'Claude & AI'], ['link', 'Lisbon in four days', 'travel.example.com', 'Travel & places'], ['link', 'Cutting a short video in one pass', 'youtube.com', 'Content & video'],
    ['image', 'Poster layout reference', 'Photo', 'Design & websites'], ['link', 'A calmer inbox', 'mail.example.com', 'Unsorted'], ['link', 'Reel: desk setup tour', 'instagram.com', 'Design & websites'], ['text', 'Quote: small steps, every day', '', 'Mindset & habits'],
    ['link', 'Pricing a service in three tiers', 'money.example.com', 'Business & money'], ['link', 'Git tricks for tidy history', 'dev.example.com', 'Dev & tools'], ['link', 'Stretching for desk workers', 'health.example.com', 'Health & fitness'],
  ]
  return items.map(([kind, title, site, folder], i) => ({ id: 'd' + i, kind, url: kind === 'link' ? 'https://' + site + '/p' + i : null, title: kind === 'text' ? title : title, site, description: '', body: kind === 'text' ? title + '. A longer note about it, kept as text.' : '', note: '', image_path: null, via: 'demo', created_at: new Date(now - i * 86400000 * 1.7).toISOString(), trashed_at: i === 16 ? new Date(now - 86400000).toISOString() : null, done_at: i === 12 ? new Date(now - 3600000).toISOString() : null, folder }))
}

/* ---------- data ---------- */
const real = () => X.REAL.on
function ensure() {
  if (!real()) { if (!M.demo) M.demo = demoRows(); return }
  if (!M.cached) { M.cached = true; try { const c = JSON.parse(localStorage.getItem('mm-cache-v2') || 'null'); if (c && c.length && !M.rows) M.rows = c } catch {} }
  if (!M.fresh && !M.loading) { M.loading = true; X.REAL.mod.loadMyMind().then((r) => { M.loading = false; if (r.ok) { M.rows = r.rows; M.fresh = true; try { localStorage.setItem('mm-cache-v2', JSON.stringify(r.rows.slice(0, 300))) } catch {} } else if (!M.rows) M.err = r.message || r.reason; X.render() }) }
}
export function warm() { if (X && real()) ensure() }
const ROWS = () => (real() ? M.rows : M.demo)
function need(list) {
  xFill(list)
  if (!real()) return
  const p = list.map((r) => r.image_path).filter((x) => x && !M.asked.has(x)); if (!p.length) return
  p.forEach((x) => M.asked.add(x))
  X.REAL.mod.mymindUrls(p).then((m) => { Object.assign(M.urls, m); X.render() })
}
async function write(op, local, msg) {
  if (!real()) { local(); X.render(); if (msg) X.toast(msg); return true }
  if (!X.REAL.write) { X.toast('Saving is off. Use Allow saving in the bar to change MyMind.'); return false }
  const r = await X.REAL.mod.mymindOp(op)
  if (!r.ok) { X.toast('Could not save: ' + r.message); return false }
  if (op.t === 'save') { const l = await X.REAL.mod.loadMyMind(); if (l.ok) M.rows = l.rows } else local()
  X.render(); if (msg) X.toast(r.duplicate ? 'Already saved, moved to the top' : msg); return true
}

/* ---------- derived ---------- */
function view() {
  const S = X.S, rows = ROWS() || [], f = S.mmfilter || 'all', fol = S.mmfolder || null, v = S.mmv || 'folders', q = (S.mmq || '').trim().toLowerCase(), sort = S.mmsort || 'newest'
  const byDate = (a, b) => (a.created_at < b.created_at ? -1 : a.created_at > b.created_at ? 1 : 0)
  const txt = (r, k) => ((r[k] || r.title || r.site) + '').toLowerCase()
  const list = rows.filter((r) => matches(r, f) && (v !== 'folders' || !fol || folderOf(r) === fol) && (!q || `${r.title} ${r.site} ${r.description} ${r.body}`.toLowerCase().includes(q)))
  if (sort === 'oldest') list.sort(byDate); else if (sort === 'source') list.sort((a, b) => txt(a, 'site').localeCompare(txt(b, 'site')) || byDate(b, a)); else if (sort === 'title') list.sort((a, b) => txt(a, 'title').localeCompare(txt(b, 'title'))); else list.sort((a, b) => byDate(b, a))
  const tiles = {}; for (const r of rows) if (matches(r, 'all')) (tiles[folderOf(r)] ||= []).push(r)
  for (const k of Object.keys(tiles)) tiles[k].sort((a, b) => (a.created_at < b.created_at ? 1 : -1))
  return { rows, list, tiles, f, fol, v, q, sort, showTiles: v === 'folders' && !fol && !q, count: rows.filter((r) => !r.trashed_at && !r.done_at).length }
}

/* ---------- views ---------- */
const esc = (s) => X.esc(String(s == null ? '' : s))
function card(r, i) {
  const img = r.image_path && M.urls[r.image_path]
  const post = isX(r) && !img && r.description, ph = r.kind === 'text' ? esc((r.body || '').slice(0, 140)) : post ? esc(r.description.slice(0, 180) + (r.description.length > 180 ? '...' : '')) : esc(r.site || 'Photo')
  return `<button class="mmc" data-act="mm_open" data-v="${r.id}" data-k="c${r.id}" style="--i:${Math.min(i, 14)}">${img ? `<img class="mmi" src="${img}" alt="" loading="lazy">` : `<div class="mmi ph${r.kind === 'text' || post ? ' tx' : ''}">${ph}</div>`}<div class="mmt"><b>${esc(post ? r.title.split(':')[0] : r.title || r.site)}</b><small>${r.kind === 'link' ? esc(r.site) : r.kind === 'image' ? 'Photo' : 'Text'}, ${ago(r.created_at)}</small></div></button>`
}
function cols() { const m = document.querySelector('main'), w = (m ? m.clientWidth : 1000) - 68; return Math.max(1, Math.floor((w + 14) / (234 * (window.__u || 1)))) }
function tMM() {
  ensure()
  const S = X.S
  if (!ROWS()) return `<div class="in mmx"><section class="card g" style="padding:22px;--i:1"><p class="sub">${M.err ? 'Could not load MyMind: ' + esc(M.err) : 'Loading'}</p></section></div>`
  const v = view(), shown = S.mmshown || PAGE, vis = v.list.slice(0, shown), n = cols()
  need(vis)
  const chips = FILTERS.map(([k, l]) => `<button class="pill ${v.f === k ? 'w' : 'm'} press" data-act="mm_filter" data-v="${k}">${l}</button>`).join('')
  const sortBtn = `<div class="mmsel"><button class="pill m press" data-act="mm_sorto" aria-haspopup="listbox" aria-expanded="${!!S.mmso}">${SORTS.find((s) => s[0] === v.sort)[1]}${X.I('down', 14)}</button>${S.mmso ? `<div class="mmlb g" role="listbox">${SORTS.map(([k, l]) => `<button role="option" class="press" data-act="mm_sort" data-v="${k}" aria-selected="${v.sort === k}">${l}</button>`).join('')}</div>` : ''}</div>`
  const bar = `<div class="mmbar"><label class="g psearch mmadd">${X.I('plus', 16)}<input id="mmAdd" placeholder="Paste a link and press Enter" autocomplete="off"></label><label class="g psearch mmadd">${X.I('search', 16)}<input id="mmQ" value="${esc(S.mmq || '')}" placeholder="Search what you saved" autocomplete="off"></label><span class="mmcount">${v.count} to go through</span>${v.showTiles ? '' : sortBtn}${v.showTiles ? '' : `<div class="mmchips">${chips}</div>`}</div>`
  let body
  if (v.showTiles) {
    const names = FOLDERS.filter((f) => v.tiles[f] && v.tiles[f].length)
    body = `<div class="mmwall mmsc">${names.map((f, i) => { const it = v.tiles[f]; return `<button class="g mmf press" data-act="mm_folder" data-v="${esc(f)}" data-k="f${i}" style="--mark:${FCOL[f]};--i:${i}"><i class="mark"></i><span class="mpaper">${it.slice(0, 5).map((r) => `<em>${esc(r.title || r.site)}</em>`).join('')}</span><h3>${esc(f)}</h3><small><b class="num">${it.length}</b> ${it.length===1?"item":"items"}</small></button>` }).join('') || '<p class="mn-empty">Nothing saved yet.</p>'}</div>`
  } else {
    const crumb = v.v === 'folders' && v.fol && !v.q ? `<div class="mmcrumb"><button class="pill m press" data-act="mm_folder" data-v="">All folders</button><h2>${esc(v.fol)}</h2><span class="sub">${v.list.length}</span></div>` : ''
    const colsHtml = Array.from({ length: n }, (_, c) => `<div class="mmcol">${vis.filter((_, i) => i % n === c).map((r) => card(r, vis.indexOf(r))).join('')}</div>`).join('')
    body = `${crumb}<div class="mmsc" id="mmsc">${v.list.length ? `<div class="mmgrid">${colsHtml}</div>${v.list.length > shown ? `<div class="mmmore"><button class="pill m press" data-act="mm_more">Show more (${v.list.length - shown})</button></div>` : ''}` : `<p class="mn-empty">${v.q ? 'Nothing matches. Try fewer words.' : v.f === 'trash' ? 'Trash is empty.' : v.f === 'done' ? 'Nothing marked done yet.' : 'Nothing here yet. Share a link from your phone, or paste one above.'}</p>`}</div>`
  }
  return `<div class="in mmx">${bar}${body}${sheet(v)}</div>`
}
function sheet(v) {
  const id = X.S.mmopen; if (!id) return ''
  const r = v.rows.find((x) => x.id === id); if (!r) return ''
  const img = r.image_path && M.urls[r.image_path], arm = X.S.mmarm === r.id
  const acts = r.trashed_at
    ? `<button class="pill w press" data-act="mm_do" data-v="restore">Restore</button><button class="pill press pdel${arm ? ' arm' : ''}" data-act="mm_do" data-v="forever">${arm ? 'Tap again to delete forever' : 'Delete forever'}</button>`
    : `${r.url ? `<a class="pill w press" href="${esc(r.url)}" target="_blank" rel="noreferrer">Open original</a>` : ''}${r.done_at ? `<button class="pill m press" data-act="mm_do" data-v="undone">Back to the list</button>` : `<button class="pill m press" data-act="mm_do" data-v="done">Mark done</button>`}<button class="pill press pdel${arm ? ' arm' : ''}" data-act="mm_do" data-v="trash">${arm ? 'Tap again to trash (kept 30 days)' : 'Move to trash'}</button>`
  const fol = r.trashed_at ? '' : `<div class="plabel">Folder</div><div class="pchs">${FOLDERS.map((f) => `<button class="pill ${folderOf(r) === f ? 'w' : 'm'} press" data-act="mm_folderset" data-v="${esc(f)}">${esc(f)}</button>`).join('')}</div>`
  return `<div class="msh-bg" data-mm="1"><div class="msh mmd g" role="dialog" aria-label="MyMind item"><div class="pd"><div class="t"><h2>${esc(r.title || r.site)}</h2><small>${r.kind === 'link' ? esc(r.site) : r.kind === 'image' ? 'Photo' : 'Text'}, saved ${ago(r.created_at)}${r.via ? ', via ' + esc(r.via) : ''}</small></div><button class="x press" data-act="mm_close" aria-label="Close">${X.I('x', 16)}</button></div>${img ? `<img class="mmbig" src="${img}" alt="">` : ''}${r.kind === 'text' ? `<p class="mmbody">${esc(r.body)}</p>` : r.description ? `<p class="mmbody">${esc(r.description)}</p>` : ''}<div class="pchs" style="margin:12px 0">${acts}</div>${fol}</div></div>`
}

/* ---------- header, actions ---------- */
function slot() {
  const { I, S } = X, v = S.mmv || 'folders'
  const seg = `<div class="seg g hseg" data-seg role="tablist">${[['folders', 'Folders', 'mm'], ['all', 'All items', 'notes']].map(([k, l, ic]) => `<button class="press" role="tab" data-act="mm_view" data-v="${k}" aria-pressed="${v === k}" aria-label="${l}" title="${l}">${I(ic, 19)}<span>${l}</span></button>`).join('')}<i class="lens g"></i></div>`
  return seg
}
function act(a, v) {
  const S = X.S, rows = ROWS() || []
  if (a === 'view') { S.mmv = v; S.mmfolder = null; S.mmshown = PAGE; return }
  if (a === 'filter') { S.mmfilter = v; S.mmshown = PAGE; return }
  if (a === 'folder') { S.mmfolder = v || null; S.mmfilter = 'all'; S.mmshown = PAGE; return }
  if (a === 'sorto') { S.mmso = !S.mmso; return }
  if (a === 'sort') { S.mmsort = v; S.mmso = false; return }
  if (a === 'more') { S.mmshown = (S.mmshown || PAGE) + PAGE; return }
  if (a === 'open') { S.mmopen = v; S.mmarm = null; return }
  if (a === 'close') { S.mmopen = null; S.mmarm = null; return }
  const r = rows.find((x) => x.id === S.mmopen); if (!r) return
  if (a === 'folderset') { write({ t: 'upd', id: r.id, patch: { folder: v } }, () => { r.folder = v }); return 'async' }
  if (a === 'do') {
    const done = (p, msg) => write({ t: 'upd', id: r.id, patch: p }, () => Object.assign(r, p), msg).then((ok) => { if (ok) { S.mmopen = null; S.mmarm = null; X.render() } })
    if (v === 'done') done({ done_at: new Date().toISOString() }, 'Marked done')
    else if (v === 'undone') done({ done_at: null }, 'Back in the list')
    else if (v === 'restore') done({ trashed_at: null }, 'Restored')
    else if ((v === 'trash' || v === 'forever') && S.mmarm !== r.id) { S.mmarm = r.id; return }
    else if (v === 'trash') done({ trashed_at: new Date().toISOString() }, 'Moved to trash')
    else if (v === 'forever') write({ t: 'del', id: r.id, path: r.image_path }, () => { const L = ROWS(); const i = L.findIndex((x) => x.id === r.id); if (i >= 0) L.splice(i, 1) }, 'Deleted').then((ok) => { if (ok) { S.mmopen = null; S.mmarm = null; X.render() } })
    return 'async'
  }
}
async function addLink(text) {
  const t = text.trim(); if (!t) return
  const isUrl = /^https?:\/\//i.test(t)
  if (!real()) { const L = ROWS(); L.unshift({ id: 'n' + Date.now(), kind: isUrl ? 'link' : 'text', url: isUrl ? t : null, title: isUrl ? t.replace(/^https?:\/\//, '').slice(0, 60) : t.slice(0, 60), site: isUrl ? new URL(t).hostname.replace(/^www\./, '') : '', description: '', body: isUrl ? '' : t, note: '', image_path: null, via: 'demo', created_at: new Date().toISOString(), trashed_at: null, done_at: null, folder: null }); X.render(); X.toast('Saved'); return }
  await write({ t: 'save', body: isUrl ? { url: t } : { text: t } }, () => {}, 'Saved')
}
export function initMyMind(ctx) {
  X = ctx
  if (typeof document !== 'undefined') {
    let at = 0
    addEventListener('mc-sync', (e) => { const k = e.detail; if (!real() || k === 'change' || M.loading || (X.S.p !== 'mm' && k !== 'force') || (k === 'tick' && Date.now() - at < 180000)) return; at = Date.now(); M.fresh = false; ensure() })
    document.addEventListener('input', (e) => { const q = e.target.closest && e.target.closest('#mmQ'); if (q) { X.S.mmq = q.value; X.S.mmshown = PAGE; X.render() } })
    document.addEventListener('keydown', (e) => {
      if (e.key === 'Enter' && e.target.id === 'mmAdd') { const v = e.target.value; e.target.value = ''; addLink(v) }
      if (e.key === 'Escape' && X.S.p === 'mm' && (X.S.mmopen || X.S.mmso)) { X.S.mmopen = null; X.S.mmso = false; X.render(); e.stopPropagation() }
    }, true)
    document.addEventListener('click', (e) => {
      if (X.S.p !== 'mm') return
      if (X.S.mmopen && e.target.classList && e.target.classList.contains('msh-bg') && e.target.dataset.mm) { X.S.mmopen = null; X.render() }
      else if (X.S.mmso && !(e.target.closest && e.target.closest('.mmsel'))) { X.S.mmso = false; X.render() }
    })
    document.addEventListener('paste', (e) => {
      if (X.S.p !== 'mm') return; const t = e.target
      if (t && (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA' || t.isContentEditable)) return
      const txt = e.clipboardData && e.clipboardData.getData('text'); if (txt && txt.trim()) { e.preventDefault(); addLink(txt) }
    })
    let rt; window.addEventListener('resize', () => { clearTimeout(rt); rt = setTimeout(() => { if (X.S.p === 'mm') X.render() }, 200) })
  }
  return { tMM, slot, act, warm }
}
