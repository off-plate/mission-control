/* Doomscrolling news for V2: the text digest of what the Instagram Reels feed shows, filed by the /doomscrolling-news skill as notes
   in the folder "Doomscrolling news". This page only reads them. Signed out it shows invented demo stories.
   Saving a card to MyMind is the one write, and it needs "Allow saving". Switching a topic fades out what no longer fits and slides
   the rest into the gap (FLIP). */
let X = null
const N = { notes: null, demo: null, loading: false, err: '', saved: null, busy: null }
const real = () => X.REAL.on
const keyOf = (url) => { try { const u = new URL(url); return u.hostname.toLowerCase().replace(/^www\./, '') + u.pathname.replace(/\/+$/, '') } catch { return '' } }
/* MyMind itself says what is saved; this browser's own list only until it has answered, and for links that are not Instagram */
const isSaved = (url) => (N.keys && keyOf(url).startsWith('instagram.com/') ? N.keys.has(keyOf(url)) : N.saved.has(url))
const esc = (s) => X.esc(String(s == null ? '' : s))
const SAVED_KEY = 'doom-saved-v1'
const readSaved = () => { try { return new Set(JSON.parse(localStorage.getItem(SAVED_KEY) || '[]')) } catch { return new Set() } }
const when = (at) => new Date(at).toLocaleString('en-GB', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' })
const EASE = 'cubic-bezier(.23,1,.32,1)'

/* ---------- parse (V1 doom/parse.ts) ---------- */
const safeUrl = (u) => (/^https?:\/\/[^\s]+$/i.test(u.trim()) ? u.trim() : '')
const stat = (line, key) => { const m = line.match(new RegExp(`${key}:\\s*(\\d+)`, 'i')); return m ? Number(m[1]) : null }
export function parseDigest(note) {
  const lines = note.body.split('\n')
  const out = { id: note.id, at: note.updatedAt, scanned: null, kept: null, skipped: null, sections: [] }
  let cur = null
  for (const raw of lines.slice(1)) {
    const line = raw.trim(); if (!line) continue
    if (/^scanned:/i.test(line)) { out.scanned = stat(line, 'scanned'); out.kept = stat(line, 'kept'); out.skipped = stat(line, 'skipped'); continue }
    const h = line.match(/^##\s+(.+)$/); if (h) { cur = { name: h[1].trim(), items: [] }; out.sections.push(cur); continue }
    const it = line.match(/^[-*]\s+(.+)$/); if (!it || !cur) continue
    const parts = it[1].split(' | ').map((s) => s.trim()); if (parts.length < 2) continue
    const title = parts[0].replace(/^\*\*(.+)\*\*$/, '$1')
    const urlish = (x) => !!x && /^[a-z][a-z0-9+.-]*:/i.test(x)
    let end = parts.length; const tail = []
    while (tail.length < 2 && end > 2 && urlish(parts[end - 1])) { tail.unshift(parts[end - 1]); end-- }
    const url = tail[0] ? safeUrl(tail[0]) : ''
    const code = (url.match(/^https?:\/\/(?:www\.)?instagram\.com\/(?:reels?|p)\/([\w-]+)/i) || [])[1]
    const image = tail[1] ? safeUrl(tail[1]) : code ? `https://www.instagram.com/p/${code}/media/?size=l` : ''
    const mid = parts.slice(1, end); const author = mid[0] && mid[0].startsWith('@') ? mid.shift() : ''
    cur.items.push({ title, author, summary: mid.join(' | '), url, image })
  }
  out.sections = out.sections.filter((s) => s.items.length)
  if (out.kept === null) out.kept = out.sections.reduce((n, s) => n + s.items.length, 0)
  return out
}

/* ---------- demo (invented) ---------- */
function demo() {
  const body = `Doomscrolling news, demo\nScanned: 30 | Kept: 9 | Skipped: 21\n\n## AI and tools\n- **A small model that runs on a phone** | @sample.lab | A short walk through a new on-device model and what it can and cannot do yet. | https://example.com/r/1\n- **Prompting is mostly writing clearly** | @notes.daily | Three habits that make any assistant answer better, with before and after examples. | https://example.com/r/2\n- **Automating a weekly report in an hour** | @flow.studio | Pulling numbers from a sheet, writing the summary and sending it on a schedule. | https://example.com/r/3\n\n## Money\n- **Why cash flow beats profit** | @plain.money | A simple example of a business that is profitable on paper and still runs out of cash. | https://example.com/r/4\n- **Pricing a service in three tiers** | @offer.craft | How a middle option makes the top one look reasonable and the bottom one look thin. | https://example.com/r/5\n\n## Fitness\n- **Three gym mistakes that stall progress** | @strong.basics | Too much volume, no plan for progression and skipping sleep. | https://example.com/r/6\n- **A ten minute morning mobility flow** | @move.well | A gentle sequence for stiff hips and shoulders before sitting at a desk. | https://example.com/r/7\n\n## Design\n- **Why spacing beats decoration** | @type.and.space | Before and after pages that look better with only margin and line height changed. | https://example.com/r/8\n- **A calmer inbox in five rules** | @quiet.mail | Batching, filters and one daily pass instead of checking all day. | https://example.com/r/9\n`
  return [{ id: 'demo', body, updatedAt: Date.now() - 3600000 }]
}
function ensure() {
  if (!N.saved) N.saved = readSaved()
  if (!real()) { if (!N.demo) N.demo = demo(); return }
  if (!N.notes && X.REAL.raw) { const raw = X.REAL.raw, ids = new Set((raw.noteFolders || []).filter((f) => f && String(f.name || '').trim().toLowerCase() === 'doomscrolling news').map((f) => f.id)); N.notes = (raw.notes || []).filter((x) => x && ids.has(x.folderId)).map((x) => ({ id: x.id, body: String(x.body || ''), updatedAt: x.updatedAt || 0 })) }
  if (!N.asked && X.REAL.mod && X.REAL.mod.mymindSaved) {
    N.asked = true
    X.REAL.mod.mymindSaved().then((r) => {
      if (!r.ok || N.busy) return
      N.keys = new Set(r.keys)
      X.render()
    }).catch(() => {})
  }
  if (!N.notes && !N.loading) { N.loading = true; Promise.resolve().then(() => X.REAL.mod.loadNews()).then((r) => { N.loading = false; if (r.ok) N.notes = r.notes; else N.err = r.message || r.reason; X.render() }).catch((e) => { N.loading = false; N.err = String((e && e.message) || e); X.render() }) }
}
const NOTES = () => (real() ? N.notes : N.demo)

function model() {
  const digests = [...NOTES()].sort((a, b) => b.updatedAt - a.updatedAt).map(parseDigest)
  const seen = new Set()
  const items = digests.flatMap((d) => d.sections.flatMap((s) => s.items.map((it) => ({ ...it, cat: s.name })))).filter((it) => { const k = it.url || `${it.author}|${it.title}`; if (seen.has(k)) return false; seen.add(k); return true })
  const rows = [...items.reduce((m, it) => m.set(it.cat, (m.get(it.cat) || 0) + 1), new Map())].map(([name, n]) => ({ name, n, pct: Math.round(n / (items.length || 1) * 100) })).sort((a, b) => b.n - a.n)
  return { cur: digests[0], items, rows }
}
/* The longest word of a title gets the marker. */
function title(text) {
  const words = text.split(' '); let best = -1, len = 4
  words.forEach((w, i) => { const l = w.replace(/[^\p{L}\p{N}]/gu, '').length; if (l > len) { len = l; best = i } })
  if (best < 0) return esc(text)
  return esc(words.slice(0, best).join(' ')) + (best ? ' ' : '') + `<mark>${esc(words[best])}</mark>` + (best < words.length - 1 ? ' ' : '') + esc(words.slice(best + 1).join(' '))
}

export function tNews() {
  ensure()
  const S = X.S
  if (!NOTES()) return `<div class="in nx"><section class="card g" style="padding:22px;--i:1"><p class="sub">${N.err ? 'Could not load the digest: ' + esc(N.err) : 'Loading'}</p></section></div>`
  const { cur, items, rows } = model(), cat = S.nc || 'all'
  if (!cur) return `<div class="in nx"><section class="card g" style="padding:22px;--i:1"><p class="sub">No digest yet. Run /doomscrolling-news in Claude Code and it appears here.</p></section></div>`
  if (!items.length) return `<div class="in nx"><section class="card g" style="padding:22px;--i:1"><p class="sub">The latest run found nothing worth your time.</p></section></div>`
  let lead = false
  const cards = items.map((it, i) => {
    const on = cat === 'all' || it.cat === cat, isLead = on && !lead; if (isLead) lead = true
    const saved = !!it.url && isSaved(it.url)
    return `<article class="nc${isLead ? ' lead' : ''}" data-k="${esc(it.url || i)}" data-cat="${esc(it.cat)}" ${on ? '' : 'hidden'} style="--i:${Math.min(i, 10)}">${isLead && it.image ? `<div class="nthumb"><img src="${esc(it.image)}" alt="" loading="lazy" referrerpolicy="no-referrer" onerror="this.parentNode.hidden=true"></div>` : ''}<div class="nmeta">${esc(it.author || it.cat)}<em>${esc(it.cat)}</em></div><h3>${title(it.title)}</h3>${it.summary ? `<p>${esc(it.summary)}</p>` : ''}<div class="nfoot"><span class="ntag">${isLead ? 'Lead story' : ''}</span><span class="nacts"><button class="nib press${saved ? ' on' : ''}" data-act="news_save" data-v="${esc(it.url)}" ${it.url ? '' : 'disabled'} aria-pressed="${saved}" aria-label="${saved ? 'Remove from MyMind' : 'Save to MyMind'}">${X.I('mm', 17)}</button>${it.url ? `<a class="nib go" href="${esc(it.url)}" target="_blank" rel="noopener noreferrer" aria-label="Open reel">${X.I('arrow', 17)}</a>` : ''}</span></div></article>`
  }).join('')
  const HUES = [212, 322, 140, 28, 262, 178, 350, 62, 236, 100, 300, 12]
  const hue = (n) => { const i = rows.findIndex((r) => r.name === n); return HUES[(i < 0 ? 0 : i) % HUES.length] }
  const side = rows.map((r, i) => `<button class="nrow press" style="--h:${hue(r.name)}" data-act="news_cat" data-v="${esc(r.name)}" aria-pressed="${cat === r.name}"><span class="nrp num">${r.pct}<small>%</small></span><span class="nrn">${esc(r.name)}<em>${r.n}</em></span><i class="nbar"><i style="transform:scaleX(${Math.min(1, r.pct / 100)})"></i></i></button>`).join('')
  return `<div class="in nx">${N.err ? `<p class="nerr">${esc(N.err)}</p>` : ''}<div class="nmain"><div class="nsc"><div class="nfeed">${cards}</div></div>
<aside class="nside g" style="--i:2"><h4>Your algorithm</h4><p class="sub">Tap a block to filter, tap it again to go back.</p><div class="nrows">${side}</div><p class="sub nstat">${cur.scanned != null ? `Last run scanned ${cur.scanned}, kept ${cur.kept}.` : `Last run kept ${cur.kept}.`}</p></aside></div></div>`
}
export function slot() {
  const n = NOTES(); if (!n || !n.length) return ''
  return `<span class="g nsync">Last sync ${when(Math.max(...n.map((x) => x.updatedAt)))}</span>`
}

/* ---------- topic switch with FLIP ---------- */
let anims = []
function layout(c) {
  const els = [...document.querySelectorAll('.nc')]; let n = 0
  els.forEach((el) => { const on = c === 'all' || el.dataset.cat === c; el.hidden = !on; el.classList.toggle('lead', on && n === 0); if (on) n++ })
  return els.filter((el) => !el.hidden)
}
function choose(c) {
  const S = X.S; if (c === (S.nc || 'all')) return
  const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches
  anims.forEach((a) => a.cancel()); anims = []
  const feed = document.querySelector('.nfeed')
  if (reduce || !feed) { S.nc = c; X.render(); return }
  const out = feed.animate([{ opacity: 1 }, { opacity: 0 }], { duration: 120, easing: EASE, fill: 'forwards' })
  anims.push(out)
  out.finished.catch(() => null).then(() => {
    S.nc = c; X.render(); out.cancel()
    const sc = document.querySelector('main'); if (sc) sc.scrollTop = 0
    requestAnimationFrame(() => {
      document.querySelectorAll('.nc:not([hidden])').forEach((el, i) => {
        if (i > 9) return
        anims.push(el.animate([{ opacity: 0, transform: 'translateY(12px)' }, { opacity: 1, transform: 'none' }], { duration: 260, delay: i * 28, easing: EASE, fill: 'backwards' }))
      })
    })
  })
}
async function save(url) {
  if (!url || N.busy) return
  const was = isSaved(url), it = model().items.find((x) => x.url === url)
  const local = () => { was ? N.saved.delete(url) : N.saved.add(url); if (N.keys) was ? N.keys.delete(keyOf(url)) : N.keys.add(keyOf(url)); try { localStorage.setItem(SAVED_KEY, JSON.stringify([...N.saved])) } catch {} }
  if (!real()) { local(); X.render(); X.toast(was ? 'Removed from MyMind (demo)' : 'Saved to MyMind (demo)'); return }
  if (!X.REAL.write) { X.toast('Saving is off. Use Allow saving in the bar to save to MyMind.'); return }
  N.busy = url
  const r = was ? await X.REAL.mod.mymindUnsave(url) : await X.REAL.mod.mymindOp({ t: 'save', body: { url, title: it ? it.title : url, description: it ? [it.author, it.summary].filter(Boolean).join('. ') : '', via: 'Doomscrolling news' } })
  N.busy = null
  if (!r.ok) { X.toast('Could not save: ' + r.message); return }
  local(); X.render(); X.toast(was ? 'Removed from MyMind' : 'Saved to MyMind')
}
export function act(a, v) {
  if (a === 'cat') { const cur = X.S.nc || 'all'; choose(cur === v ? 'all' : v); return 'async' }
  if (a === 'save') { save(v); return 'async' }
}
export function initNews(ctx) { X = ctx; if (typeof window !== 'undefined') addEventListener('mc-sync', (e) => { if (e.detail === 'change' && real()) { N.notes = null; N.asked = false } }); return { tNews, slot, act } }
