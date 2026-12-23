/* Notes and Ideas as full pages (opened from the expand button in their side panes). Read only on live data, like the panes:
   nothing here writes. Signed out they show the same invented sample content as the panes. */
let X = null
const esc = (s) => X.esc(String(s == null ? '' : s))
const real = () => X.REAL.on
const md = (t) => esc(t).replace(/\*\*([^*\n]+)\*\*/g, '<b>$1</b>').replace(/^#{1,6}\s*(.+)$/gm, '<strong class="mh">$1</strong>').replace(/(https?:\/\/[^\s<]+)/g, '<a href="$1" target="_blank" rel="noopener noreferrer">$1</a>')
const when = (at) => (at ? new Date(at).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' }) : '')
const first = (x) => ((x.b.split('\n').map((l) => l.trim()).filter(Boolean).filter((l) => l !== (x.t || '').trim())[0]) || 'No text').replace(/^#+\s*/, '').slice(0, 120)

/* ---------- Notes ---------- */
function noteData() {
  const L = real() ? X.REAL.notes : X.S.notes.map((n) => ({ id: n.id, t: n.t, b: n.b, f: 'all', u: 0, pin: false }))
  const folders = real() ? (X.REAL.nf || []) : []
  return { L, folders }
}
export function tNotes() {
  const S = X.S, { L, folders } = noteData()
  const fsel = S.nfo || 'all', q = (S.nq || '').trim().toLowerCase()
  const inF = (n) => fsel === 'all' || n.f === fsel
  const list = L.filter(inF).filter((n) => !q || (n.t || '').toLowerCase().includes(q) || n.b.toLowerCase().includes(q))
  const cur = L.find((n) => n.id === S.nsel) || list[0]
  const cnt = (id) => (id === 'all' ? L.length : L.filter((n) => n.f === id).length)
  const fl = [{ id: 'all', name: 'All notes' }, ...folders].map((f) => `<button class="pxf press" data-act="px_folder" data-v="${esc(f.id)}" aria-pressed="${fsel === f.id}"><span>${esc(f.name)}</span><small class="num">${cnt(f.id)}</small></button>`).join('')
  const rows = list.map((n, i) => `<button class="pxn press" data-act="px_note" data-v="${esc(n.id)}" aria-pressed="${cur && cur.id === n.id}" style="--i:${Math.min(i, 12)}"><b>${esc(n.t || 'Untitled')}</b><span>${esc(first(n))}</span>${n.u ? `<small>${when(n.u)}</small>` : ''}</button>`).join('')
  let rest = ''
  if (cur) rest = cur.b.replace(/^\s*[^\n]*\n?/, (m) => (m.trim() === (cur.t || '').trim() ? '' : m)).trim()
  const reader = cur ? `<h2>${esc(cur.t || 'Untitled')}</h2>${cur.u ? `<p class="sub">Updated ${when(cur.u)}</p>` : ''}<div class="pxb">${md(rest) || '<i>No more text.</i>'}</div>` : '<p class="sub">No note selected.</p>'
  return `<div class="in px"><section class="card g pxcol pxfold" style="--i:1"><div class="ch"><h3>Notes</h3></div><div class="pxfl">${fl}</div></section>
<section class="card g pxcol pxlist" style="--i:2"><label class="psearch pxq">${X.I('search', 16)}<input id="pxQ" value="${esc(S.nq || '')}" placeholder="Search notes" autocomplete="off"></label><div class="pxsc">${rows || '<p class="sub" style="padding:8px 4px">Nothing here.</p>'}</div></section>
<section class="card g pxcol pxread" style="--i:3"><div class="pxsc pxrd">${reader}</div></section></div>`
}
export function slotNotes() { return `<span class="g pxnote">${real() ? 'Live data, read only' : 'Sample notes'}</span>` }

/* ---------- Ideas ---------- */
export function tIdeas() {
  const S = X.S, L = real() ? X.REAL.ideas : X.S.ideas, q = (S.iq || '').trim().toLowerCase()
  const list = L.filter((x) => !q || (x.t || '').toLowerCase().includes(q) || (x.b || '').toLowerCase().includes(q))
  const open = S.iopen2 && L.find((x) => x.id === S.iopen2)
  const w = Math.max(...list.map((x) => (x.x || 0) + 200), 600), h = Math.max(...list.map((x) => (x.y || 0) + 190), 400)
  const cards = list.map((x, i) => `<button class="pxi press" data-act="px_idea" data-v="${esc(x.id)}" style="left:${x.x || 0}px;top:${x.y || 0}px;--r:${x.r || 0}deg;background:${x.c};--i:${Math.min(i, 14)}"><b>${esc(x.t || 'Untitled')}</b>${x.b ? `<span>${esc(x.b)}</span>` : ''}</button>`).join('')
  const sheet = open ? `<div class="pxm" data-px="bg"><article class="pxs" style="background:${open.c}"><button class="pxx press" data-act="px_idea" data-v="" aria-label="Close">${X.I('x', 17)}</button><h2>${esc(open.t || 'Untitled')}</h2>${open.d ? `<p class="pxdt">Added ${esc(open.d)}</p>` : ''}<div class="pxb2">${md(open.b || '')}</div></article></div>` : ''
  return `<div class="in pxid"><section class="card g pxboard" style="--i:1"><div class="ch"><h3>Ideas</h3><span class="x sub num">${list.length}</span><label class="psearch pxq">${X.I('search', 16)}<input id="pxIQ" value="${esc(S.iq || '')}" placeholder="Search ideas" autocomplete="off"></label></div><div class="pxcv"><div class="pxplane" style="width:${w}px;height:${h}px">${cards || '<p class="sub" style="padding:8px 4px">No ideas.</p>'}</div></div></section>${sheet}</div>`
}
export function slotIdeas() { return `<span class="g pxnote">${real() ? 'Live data, read only' : 'Sample ideas'}</span>` }

export function act(a, v) {
  const S = X.S
  if (a === 'folder') { S.nfo = v; S.nsel = null }
  else if (a === 'note') S.nsel = v
  else if (a === 'idea') S.iopen2 = v || null
}
export function initPages2(ctx) {
  X = ctx
  document.addEventListener('input', (e) => {
    const q = e.target.closest && e.target.closest('#pxQ,#pxIQ'); if (!q) return
    const pos = q.selectionStart; if (q.id === 'pxQ') X.S.nq = q.value; else X.S.iq = q.value
    X.render(); const n = document.getElementById(q.id); if (n) { n.focus(); try { n.setSelectionRange(pos, pos) } catch {} }
  })
  document.addEventListener('keydown', (e) => { if (e.key === 'Escape' && X.S.p === 'ideas' && X.S.iopen2) { X.S.iopen2 = null; X.render(); e.stopPropagation() } }, true)
  document.addEventListener('click', (e) => { if (X.S.p === 'ideas' && X.S.iopen2 && e.target.dataset && e.target.dataset.px === 'bg') { X.S.iopen2 = null; X.render() } })
  return { tNotes, tIdeas, slotNotes, slotIdeas, act }
}
