/* Notes and Ideas, fully editable on his real data (V1 parity: src/notes.tsx, src/notes/editor.tsx,
   src/richtext.ts, src/ideaboard.tsx, src/dictation.ts).

   Every change is a connector operation through core.op: add_note, replace_note, edit_note,
   set_note_done, move_note, delete_note, add/rename/delete_note_folder, add_task, add_idea,
   edit_idea, delete_idea. Nothing here writes the blob.

   Typing: the editor's DOM is the source of what he sees. Each keystroke turns it into markdown
   and puts it in PEND (also kept in localStorage), and a debounced save sends replace_note with
   the whole body. One save per note is in flight at a time; anything typed meanwhile is sent
   after it. A failed save keeps the text on screen and on this device and says so.

   The app re-renders with a keyed DOM morph, so the editor is rendered with its own live
   innerHTML while he is in it: the morph then finds nothing to change and the caret stays. */
let X = null
const esc = (s) => X.esc(String(s == null ? '' : s))
const C = () => X.core
const ready = () => { const c = C(); return !!(c && c.ready) && X.REAL.state !== 'demo' }
const B = () => C().blob()
const today = () => C().today()
const LOADING = '<div class="in"><section class="card g" style="padding:22px"><p class="sub">Loading</p></section></div>'
const ls = { get(k, d) { try { const v = localStorage.getItem(k); return v == null ? d : v } catch { return d } }, set(k, v) { try { localStorage.setItem(k, v) } catch {} } }

/* ======================================================================= markdown <-> html */
const hx = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;')
const INLINE = /(\*\*[^*\n]+\*\*|\*[^*\n]+\*|`[^`\n]+`|https?:\/\/[^\s]+|#[\p{L}\d_/-]+)/gu
function inlineToHtml(text) {
  return text.split(INLINE).map((p) => {
    if (!p) return ''
    if (/^\*\*[^*]+\*\*$/.test(p)) return `<strong>${hx(p.slice(2, -2))}</strong>`
    if (/^\*[^*]+\*$/.test(p)) return `<em>${hx(p.slice(1, -1))}</em>`
    if (/^`[^`]+`$/.test(p)) return `<code>${hx(p.slice(1, -1))}</code>`
    if (/^https?:\/\//.test(p)) return `<a data-u="1" href="${hx(p)}" target="_blank" rel="noreferrer">${hx(p)}</a>`
    if (/^#/.test(p)) return `<span class="tag">${hx(p)}</span>`
    return hx(p)
  }).join('') || '<br>'
}
export function mdToHtml(md) {
  const lines = md.split('\n'), out = [], open = [], hasLi = []
  const closeTo = (d) => { while (open.length > d) { if (hasLi[open.length - 1]) out.push('</li>'); out.push('</ul>'); open.pop(); hasLi.pop() } }
  const shut = () => closeTo(0)
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i].replace(/\s+$/, '')
    if (/^\s*\|.*\|\s*$/.test(line) && /^\s*\|[\s:|-]+\|\s*$/.test(lines[i + 1] ?? '')) {
      shut()
      const rows = []
      const cells = (l) => l.trim().replace(/^\|/, '').replace(/(?<!\\)\|$/, '').split(/(?<!\\)\|/).map((c) => c.trim().replace(/\\\|/g, '|'))
      const head = cells(line)
      i += 1
      while (i + 1 < lines.length && /^\s*\|/.test(lines[i + 1] ?? '')) {
        i += 1
        let row = lines[i].replace(/\s+$/, '')
        while (!/\|$/.test(row) && i + 1 < lines.length) { i += 1; row += `<br>${lines[i].replace(/\s+$/, '')}` }
        rows.push(cells(row))
      }
      const width = Math.max(head.length, ...rows.map((r) => r.length), 1)
      const cellHtml = (t) => t.split(/<br\s*\/?>/i).map((x) => inlineToHtml(x.trim())).join('<br>')
      const cellsOf = (r, tag) => Array.from({ length: width }, (_, c) => `<${tag}>${cellHtml(r[c] ?? '')}</${tag}>`).join('')
      out.push(`<table><thead><tr>${cellsOf(head, 'th')}</tr></thead><tbody>${rows.map((r) => `<tr>${cellsOf(r, 'td')}</tr>`).join('')}</tbody></table>`)
      continue
    }
    if (/^\s*(-{3,}|\*{3,}|_{3,})\s*$/.test(line)) { shut(); out.push('<hr>'); continue }
    const item = line.match(/^(\s*)[-*]\s+(\[([ xX])\]\s?)?(.*)$/)
    if (item) {
      const d = Math.floor(item[1].replace(/\t/g, '  ').length / 2)
      const todo = item[2] ? (item[3] === ' ' ? '0' : '1') : null
      const kind = todo === null ? 'ul' : 'todo'
      closeTo(d + 1)
      if (open.length === d + 1 && open[d].kind !== kind) closeTo(d)
      if (open.length === d + 1) { if (hasLi[d]) { out.push('</li>'); hasLi[d] = false } }
      else while (open.length < d + 1) { out.push(`<ul${kind === 'todo' ? ' class="todo"' : ''}>`); open.push({ kind }); hasLi.push(false) }
      out.push(`<li${todo === null ? '' : ` data-done="${todo}"`}>${inlineToHtml(item[4])}`)
      hasLi[d] = true
      continue
    }
    shut()
    const h = line.match(/^(#{1,3})\s+(.*)$/)
    if (h) { out.push(`<h${h[1].length + 2}>${inlineToHtml(h[2])}</h${h[1].length + 2}>`); continue }
    const q = line.match(/^>\s?(.*)$/)
    if (q) { out.push(`<blockquote>${inlineToHtml(q[1])}</blockquote>`); continue }
    out.push(`<p>${line.trim() ? inlineToHtml(line) : '<br>'}</p>`)
  }
  shut()
  return out.join('') || '<p><br></p>'
}
function inlineToMd(node) {
  if (node.nodeType === 3) return (node.nodeValue ?? '').replace(/\u200b/g, '')
  if (node.nodeType !== 1) return ''
  const el = node, kids = () => [...el.childNodes].map(inlineToMd).join('')
  switch (el.tagName) {
    case 'STYLE': case 'SCRIPT': case 'META': case 'TITLE': case 'COLGROUP': return ''
    case 'BR': return '\n'
    case 'STRONG': case 'B': { const t = kids(); return t.trim() ? `**${t}**` : t }
    case 'EM': case 'I': { const t = kids(); return t.trim() ? `*${t}*` : t }
    case 'CODE': { const t = kids(); return t.trim() ? `\`${t}\`` : t }
    case 'A': return el.dataset.u ? kids() : el.getAttribute('href') || kids() // our own link shows its address, so an edited address is the text
    default: return kids()
  }
}
export function htmlToMd(root) {
  const out = [], push = (s) => out.push(...s.split('\n'))
  const list = (ul, depth) => {
    for (const li of [...ul.children]) {
      if (li.tagName === 'UL' || li.tagName === 'OL') { list(li, depth + 1); continue }
      if (li.tagName !== 'LI') continue
      const done = li.dataset.done
      const mark = done === undefined ? '-' : `- [${done === '1' ? 'x' : ' '}]`
      const own = [...li.childNodes].filter((n) => !(n.nodeType === 1 && (n.tagName === 'UL' || n.tagName === 'OL')))
      push(`${'  '.repeat(depth)}${mark} ${own.map(inlineToMd).join('').trim()}`)
      for (const kid of [...li.children]) if (kid.tagName === 'UL' || kid.tagName === 'OL') list(kid, depth + 1)
    }
  }
  const cellMd = (c) => {
    const parts = []
    const walk = (n) => {
      if (n.nodeType === 1 && /^(P|DIV|LI|H[1-6]|BLOCKQUOTE)$/.test(n.tagName)) {
        parts.push('\n'); if (n.tagName === 'LI') parts.push('• ')
        for (const k of [...n.childNodes]) walk(k)
        parts.push('\n'); return
      }
      if (n.nodeType === 1 && /^(UL|OL)$/.test(n.tagName)) { for (const k of [...n.childNodes]) walk(k); return }
      parts.push(inlineToMd(n))
    }
    for (const k of [...c.childNodes]) walk(k)
    return parts.join('').split('\n').map((l) => l.trim()).filter(Boolean).join('<br>').replace(/\|/g, '\\|')
  }
  const BLOCKY = 'TABLE, UL, OL, P, DIV, H1, H2, H3, H4, H5, H6, BLOCKQUOTE, HR'
  const block = (el) => {
    switch (el.tagName) {
      case 'H1': case 'H2': case 'H3': push(`# ${inlineToMd(el).trim()}`); return
      case 'H4': push(`## ${inlineToMd(el).trim()}`); return
      case 'H5': case 'H6': push(`### ${inlineToMd(el).trim()}`); return
      case 'BLOCKQUOTE': push(`> ${inlineToMd(el).trim()}`); return
      case 'HR': push('---'); return
      case 'TABLE': {
        const rows = [...el.querySelectorAll('tr')]
        if (!rows.length) return
        const cellsOf = (tr) => [...tr.children].map((c) => cellMd(c) || ' ')
        const width = Math.max(...rows.map((r) => r.children.length), 1)
        const pad = (r) => Array.from({ length: width }, (_, i) => r[i] ?? ' ')
        push(`| ${pad(cellsOf(rows[0])).join(' | ')} |`)
        push(`|${' --- |'.repeat(width)}`)
        for (const r of rows.slice(1)) push(`| ${pad(cellsOf(r)).join(' | ')} |`)
        return
      }
      case 'UL': case 'OL': list(el, 0); return
      case 'STYLE': case 'SCRIPT': case 'META': case 'TITLE': return
    }
    if (el.querySelector(BLOCKY)) {
      for (const node of [...el.childNodes]) {
        if (node.nodeType === 3) { const t = (node.nodeValue ?? '').trim(); if (t) push(t); continue }
        if (node.nodeType === 1) block(node)
      }
      return
    }
    push(inlineToMd(el).replace(/\u00a0/g, ' ').replace(/\s+$/, ''))
  }
  for (const node of [...root.childNodes]) {
    if (node.nodeType === 3) { const t = node.nodeValue ?? ''; if (t.trim()) push(t); continue }
    if (node.nodeType !== 1) continue
    block(node)
  }
  while (out.length && !out[out.length - 1].trim()) out.pop()
  return out.join('\n')
}
const headOf = (body) => (body.split('\n')[0] ?? '').replace(/^\s*#{1,3}\s+/, '')
const restOf = (body) => body.split('\n').slice(1).join('\n')
const join = (head, rest) => (rest ? `${head}\n${rest}` : head)
const plain = (line) => line.replace(/^\s*#{1,3}\s+/, '').replace(/^\s*>\s?/, '').replace(/^\s*[-*]\s+(\[[ xX]\]\s*)?/, '').replace(/\*\*([^*]+)\*\*/g, '$1').replace(/\*([^*]+)\*/g, '$1').replace(/`([^`]+)`/g, '$1').trim()
const TAG_RE = /#[\p{L}\d_/-]+/gu
const tagsOf = (t) => (t.match(TAG_RE) ?? []).map((x) => x.toLowerCase())
const flat = (s) => String(s).normalize('NFD').replace(/\p{Diacritic}/gu, '').toLowerCase()

/* ======================================================================= note colours, sticky colours */
const NOTE_COLORS = [['amber', '#f6ead0', 'Amber'], ['coral', '#f3d8cd', 'Coral'], ['green', '#dbe4d1', 'Green'], ['blue', '#d3dde6', 'Blue'], ['clay', '#e4d8cb', 'Clay'], ['paper', '#fbf8f1', 'Paper']]
const IDEA_COLORS = [['amber', '#f6e3b0', 'Amber'], ['coral', '#f3cbbd', 'Coral'], ['green', '#d3e2c3', 'Green'], ['blue', '#c8d8e8', 'Blue'], ['clay', '#e6d5c2', 'Clay']]
const ideaBg = (id) => (IDEA_COLORS.find((c) => c[0] === id) || (/^#/.test(id || '') ? [0, id] : IDEA_COLORS[0]))[1]

/* ======================================================================= saving notes */
const PKEY = 'mc-nts-unsaved'
const PEND = new Map()      // id -> { body, base, at, err, held }   text not yet on the server
const ALIAS = new Map()     // draft id -> real id, once add_note answered
const inflight = new Set(), again = new Set(), timers = {}
let draftN = 0
const isDraft = (id) => /^draft-/.test(id)
const real = (id) => ALIAS.get(id) || id
function persist() {
  if (!(C() && C().live)) return // demo text never outlives the tab
  const o = {}
  for (const [id, p] of PEND) if (p.body.trim()) o[id] = { body: p.body, base: p.base ?? null, at: p.at, folder: p.folder || null, space: p.space || null }
  ls.set(PKEY, JSON.stringify(o))
}
function storedNote(id) { return (B().notes || []).find((n) => n && n.id === id) }
function bodyOf(id) { const p = PEND.get(id); if (p) return p.body; const n = storedNote(id); return n ? String(n.body ?? '') : '' }
const DRAWN = new Map()     // id -> the text the open editor was drawn from: what his typing is based on
function setBody(id, body) {
  id = real(id)
  const was = PEND.get(id)
  const n = storedNote(id)
  PEND.set(id, { ...(was || {}), body, base: was ? was.base : DRAWN.has(id) ? DRAWN.get(id) : (n ? String(n.body ?? '') : null), at: was ? was.at : Date.now(), err: null, held: false })
  persist(); schedule(id); statusUp()
}
function schedule(id, ms = 650) {
  clearTimeout(timers[id])
  const p = PEND.get(id)
  if (p && Date.now() - p.at > 3000) { flush(id); return }
  timers[id] = setTimeout(() => flush(id), ms)
}
async function flush(id) {
  clearTimeout(timers[id])
  if (inflight.has(id)) { again.add(id); return }
  const p = PEND.get(id); if (!p || p.held) return
  const body = p.body
  if (!body.trim()) { p.err = 'empty'; statusUp(); return }
  if (!ready()) { timers[id] = setTimeout(() => flush(id), 800); return }
  inflight.add(id); statusUp()
  let r
  try {
    if (isDraft(id)) {
      const before = new Set((B().notes || []).map((n) => n && n.id))
      /* the answer to the last try may have been lost on the way: then the note is already there */
      const there = p.tried ? (B().notes || []).find((n) => n && String(n.body ?? '') === p.tried && dkey(n.updatedAt) === today()) : null
      r = there ? { ok: true } : await C().op('add_note', { body, space: p.space || 'personal', even_if_exists: true }, { hold: false })
      if (!r.ok && r.net) p.tried = body
      if (r.ok) {
        const made = there || (B().notes || []).find((n) => n && !before.has(n.id))
        if (made) {
          ALIAS.set(id, made.id)
          if (X.S.x_nts_sel === id) X.S.x_nts_sel = made.id
          if (X.S.x_nts_pn === id) X.S.x_nts_pn = made.id
          for (const k in MINE) if (MINE[k].id === id) MINE[k].id = made.id
          document.querySelectorAll(`[data-note="${id}"]`).forEach((el) => { el.dataset.note = made.id })
          if (p.folder && !/^nf-space-/.test(p.folder)) await C().op('move_note', { id: made.id, folder_id: p.folder }, { server: true })
          inflight.delete(id)
          const now = PEND.get(id); PEND.delete(id)
          if (now && now.body !== String(made.body ?? '')) PEND.set(made.id, { ...now, tried: null, base: String(made.body ?? ''), at: Date.now(), err: null })
          persist(); X.render()
          if (PEND.has(made.id)) schedule(made.id, 50)
          return
        }
      }
    } else {
      const n = storedNote(id)
      if (!n) r = { ok: false, text: 'This note is no longer there (deleted on another device?)' }
      else if (String(n.body ?? '') === body) r = { ok: true, text: 'same' }
      else r = await C().op('save_note', { id, body, base: p.base ?? null }, { server: true, hold: false })
    }
  } catch (e) { r = { ok: false, text: String(e && e.message || e) } }
  inflight.delete(id)
  const now = PEND.get(id)
  if (r && r.ok) {
    /* the overlay goes only once the page holds the saved text; dropping it earlier drew the old note back over his words */
    const got = storedNote(id)
    DRAWN.set(id, body) // from here on his typing is based on what was just saved
    if (now && now.body === body && (isDraft(id) || !got || String(got.body ?? '') === body)) PEND.delete(id)
    else if (now) { now.base = body; now.err = null }
  } else if (now && /NOTE-CHANGED/.test((r && r.text) || '')) { now.held = true; now.err = null }
  else if (now) now.err = (r && r.text) || 'The save did not go through'
  persist(); statusUp(); X.render()
  if (PEND.has(id) && !PEND.get(id).err && !PEND.get(id).held) schedule(id, r && r.ok && PEND.get(id).body === body ? 1200 : 50)
  else if (again.has(id)) { again.delete(id); if (PEND.has(id)) schedule(id, 50) }
  else if (PEND.has(id) && PEND.get(id).err && PEND.get(id).err !== 'empty') { clearTimeout(timers[id]); timers[id] = setTimeout(() => { const q = PEND.get(id); if (q && q.err) { q.err = null; flush(id) } }, 15000) }
}
function restorePending() {
  let o = {}
  try { o = JSON.parse(ls.get(PKEY, '{}')) || {} } catch {}
  for (const [id, v] of Object.entries(o)) if (v && typeof v.body === 'string' && !PEND.has(id)) PEND.set(id, { body: v.body, base: v.base, at: v.at || Date.now(), folder: v.folder, space: v.space, held: true, err: null })
}
/* Text kept from an earlier visit: saved by itself only when the note on the server is still what it was based on. */
function checkRestored() {
  for (const [id, p] of PEND) {
    if (!p.held) continue
    if (isDraft(id)) { p.held = false; schedule(id, 300); continue }
    const n = storedNote(id)
    if (!n) continue
    if (String(n.body ?? '') === p.body) { PEND.delete(id); continue }
    if (p.base != null && String(n.body ?? '') === p.base) { p.held = false; schedule(id, 300) }
  }
  persist()
}
function noteState(id) {
  id = real(id)
  const p = PEND.get(id)
  if (!p) return { k: 'ok', t: 'Saved' }
  if (p.held) return { k: 'held', t: 'Not saved yet' }
  if (p.err === 'empty') return { k: 'err', t: 'Empty notes are not saved' }
  if (p.err) return { k: 'err', t: 'Not saved' }
  if (inflight.has(id)) return { k: 'busy', t: 'Saving' }
  return { k: 'busy', t: 'Editing' }
}
function statusUp() { document.querySelectorAll('[data-nst]').forEach((el) => { const s = noteState(el.dataset.nst); el.textContent = s.t; el.dataset.k = s.k }) }

/* ======================================================================= notes data */
function DN(b) { return new Set((b.noteFolders || []).filter((f) => f && String(f.name || '').trim().toLowerCase() === 'doomscrolling news').map((f) => f.id)) }
function notesAll() {
  const b = B(), dn = DN(b)
  const rows = (b.notes || []).filter((n) => n && n.id && !dn.has(n.folderId)).map((n) => ({ ...n, body: PEND.has(n.id) ? PEND.get(n.id).body : String(n.body ?? '') }))
  for (const [id, p] of PEND) if (isDraft(id) && !ALIAS.has(id)) rows.unshift({ id, body: p.body, title: headOf(p.body), folderId: p.folder || 'nf-space-personal', space: p.space || 'personal', when: today(), updatedAt: p.at, draft: true })
  return rows
}
function foldersAll() { const b = B(), dn = DN(b); return (b.noteFolders || []).filter((f) => f && f.id && !dn.has(f.id)).sort((a, c) => (a.space === c.space ? 0 : a.space === 'personal' ? -1 : 1) || (a.order ?? 0) - (c.order ?? 0)) }
const dkey = (ms) => new Intl.DateTimeFormat('sv-SE', { timeZone: 'Europe/Prague' }).format(new Date(ms || 0))
function bucketOf(day) {
  const t = today()
  if (day >= t) return 'Today'
  const d = new Date(`${day}T12:00:00`), ref = new Date(`${t}T12:00:00`), days = Math.round((ref - d) / 864e5)
  if (days === 1) return 'Yesterday'
  if (days <= 7) return 'Previous 7 days'
  if (days <= 30) return 'Previous 30 days'
  if (d.getFullYear() === ref.getFullYear()) return d.toLocaleDateString('en-GB', { month: 'long' })
  return String(d.getFullYear())
}
function fmtWhen(day) {
  const t = today()
  if (day === t) return 'Today'
  const d = new Date(`${day}T12:00:00`), ref = new Date(`${t}T12:00:00`), days = Math.round((ref - d) / 864e5)
  if (days === 1) return 'Yesterday'
  if (days > 1 && days < 7) return d.toLocaleDateString('en-GB', { weekday: 'long' })
  return d.toLocaleDateString('en-GB', d.getFullYear() === ref.getFullYear() ? { day: 'numeric', month: 'short' } : { day: 'numeric', month: 'short', year: 'numeric' })
}
function snippet(n, q) {
  const head = headOf(n.body)
  const lines = restOf(n.body).split('\n').map(plain).filter(Boolean).filter((l) => l !== head)
  if (q && q.trim()) { const hit = lines.find((l) => flat(l).includes(flat(q.trim()))); if (hit) return hit.slice(0, 160) }
  return (lines[0] ?? '').slice(0, 160)
}
const SORT_LABEL = { edited: 'Date edited', created: 'Date created', title: 'Title' }
const pref = {
  get hideDone() { return ls.get('mc:notes-hidedone', '1') !== '0' }, set hideDone(v) { ls.set('mc:notes-hidedone', v ? '1' : '0') },
  get sort() { const v = ls.get('mc:notes-sort', 'edited'); return SORT_LABEL[v] ? v : 'edited' }, set sort(v) { ls.set('mc:notes-sort', v) },
  get pinShut() { return ls.get('mc:notes-pinshut', '0') === '1' }, set pinShut(v) { ls.set('mc:notes-pinshut', v ? '1' : '0') },
  get present() { return ls.get('mc:notes-only', '0') === '1' }, set present(v) { ls.set('mc:notes-only', v ? '1' : '0') },
}
function listView(opt = {}) {
  const S = X.S, all = notesAll(), q = (opt.q ?? S.x_nts_q ?? '').trim(), tag = opt.tag === undefined ? S.x_nts_tag : opt.tag, fo = opt.fo ?? (S.x_nts_fo || 'all')
  const hide = pref.hideDone, sort = pref.sort
  const rows = all.filter((n) => (!hide || !n.done) && (fo === 'all' || n.folderId === fo) && (!tag || tagsOf(n.body).includes(tag)) && (!q || flat(n.body).includes(flat(q))))
  const by = sort === 'title' ? (a, b) => (headOf(a.body) || 'Untitled').localeCompare(headOf(b.body) || 'Untitled')
    : sort === 'created' ? (a, b) => (b.when > a.when ? 1 : b.when < a.when ? -1 : 0)
      : (a, b) => (b.updatedAt || 0) - (a.updatedAt || 0)
  rows.sort((a, b) => Number(!!b.draft) - Number(!!a.draft) || Number(!!b.pinned) - Number(!!a.pinned) || by(a, b))
  const groups = []
  for (const n of rows) {
    const head = n.pinned ? 'Pinned' : sort === 'title' ? (headOf(n.body) || 'U').slice(0, 1).toUpperCase() : bucketOf(sort === 'created' ? (n.when || dkey(n.updatedAt)) : dkey(n.updatedAt))
    const last = groups[groups.length - 1]
    if (last && last.head === head) last.rows.push(n); else groups.push({ head, rows: [n] })
  }
  return { all, rows, groups, q, tag, fo, sort, hide }
}

/* ======================================================================= the editor */
const MINE = {} // editor id -> { id, md } : the markdown this editor last produced, so a re-render never rewrites under the caret
// Make the live editor DOM equal to what its own innerHTML parses back to, so the render morph changes
// nothing in it. Element.normalize() drops the empty text node Chrome keeps the caret in, which moved the
// caret to another line, so this keeps the selection on every merge and removal.
function safeNormalize(root) {
  const sel = getSelection()
  let fn = sel && sel.rangeCount ? sel.focusNode : null, fo = fn ? sel.focusOffset : 0, moved = false
  const walk = (el) => {
    let k = el.firstChild
    while (k) {
      const next = k.nextSibling
      if (k.nodeType === 3) {
        if (!k.nodeValue) {
          if (fn === k) { fn = el; fo = [...el.childNodes].indexOf(k); moved = true }
          k.remove()
        } else if (next && next.nodeType === 3) {
          if (fn === next) { fn = k; fo += k.nodeValue.length; moved = true }
          else if (fn === el) { const i = [...el.childNodes].indexOf(next); if (fo > i) { fo -= 1; moved = true } }
          k.nodeValue += next.nodeValue; next.remove(); continue
        }
      } else if (k.nodeType === 1) walk(k)
      k = next
    }
    if (/^(P|LI|H[1-6]|BLOCKQUOTE|TD|TH|DIV)$/.test(el.tagName) && el !== root && !el.firstChild) {
      el.append(document.createElement('br'))
      if (fn === el) { fo = 0; moved = true }
    }
  }
  walk(root)
  if (moved && fn && root.contains(fn)) { try { const r = document.createRange(); r.setStart(fn, Math.min(fo, fn.nodeType === 3 ? fn.nodeValue.length : fn.childNodes.length)); r.collapse(true); sel.removeAllRanges(); sel.addRange(r) } catch {} }
}
function edHtml(edId, id, rest, full) {
  const el = document.getElementById(edId), m = MINE[edId]
  if (el && el.dataset.note === id && m && m.id === id && (m.md === rest || document.activeElement === el)) { const ti = document.activeElement; if (m.md === rest && !(ti && /^ntTi/.test(ti.id) && ti.value !== headOf(full))) DRAWN.set(id, full); safeNormalize(el); return el.innerHTML }
  DRAWN.set(id, full)
  MINE[edId] = { id, md: rest }
  return mdToHtml(rest)
}
function editorHtml(edId, n) {
  const rest = restOf(n.body)
  return `<div class="nt-ed" id="${edId}" contenteditable="true" role="textbox" aria-multiline="true" aria-label="Note text" spellcheck="true" data-note="${esc(n.id)}"${rest.trim() ? '' : ' data-empty="1"'}>${edHtml(edId, n.id, rest, n.body)}</div>`
}
function titleHtml(tid, n, autofocus) {
  return `<textarea id="${tid}" class="xn-title" rows="1" placeholder="Untitled" aria-label="Note title" data-note="${esc(n.id)}"${autofocus ? ' data-af="1"' : ''}>${esc(headOf(n.body))}</textarea>`
}
function unwrapKeep(el) {
  const sel = getSelection(), par = el.parentNode, at = [...par.childNodes].indexOf(el)
  const holds = sel && sel.focusNode === el, off = holds ? sel.focusOffset : 0
  const kids = [...el.childNodes]
  for (const k of kids) par.insertBefore(k, el)
  el.remove()
  if (holds) { const r = document.createRange(); r.setStart(par, Math.min(at + off, par.childNodes.length)); r.collapse(true); sel.removeAllRanges(); sel.addRange(r) }
}
const TAG_ONLY = /^#[\p{L}\d_/-]+/u
function tidy(root) {
  for (const ul of [...root.querySelectorAll('ul, ol')]) { const prev = ul.previousElementSibling; if (ul.parentElement && /^(UL|OL)$/.test(ul.parentElement.tagName) && prev && prev.tagName === 'LI') prev.append(ul) }
  // insertUnorderedList inside a <p> nests the list in it, which the parser splits apart on the next render.
  for (const ul of [...root.querySelectorAll('p > ul, p > ol, h3 > ul, h4 > ul, h5 > ul, blockquote > ul')]) {
    const host = ul.parentElement, sel = getSelection(), fn = sel && sel.rangeCount ? sel.focusNode : null, fo = fn ? sel.focusOffset : 0
    const after = [...host.childNodes].slice([...host.childNodes].indexOf(ul) + 1)
    host.parentNode.insertBefore(ul, host.nextSibling)
    if (after.some((n) => n.nodeName !== 'BR' && (n.textContent || '').trim())) { const tail = document.createElement(host.tagName); tail.append(...after); ul.after(tail) } else after.forEach((n) => n.remove())
    if (![...host.childNodes].some((n) => n.nodeName !== 'BR' && (n.textContent || '').trim())) host.remove()
    if (fn && root.contains(fn)) { const r = document.createRange(); r.setStart(fn, fo); r.collapse(true); sel.removeAllRanges(); sel.addRange(r) }
  }
  // Chrome carries a tag's colour into new lines and typed text: keep only the tag itself inside the highlight.
  for (const f of [...root.querySelectorAll('font, span[style]')]) unwrapKeep(f)
  for (const sp of [...root.querySelectorAll('span.tag')]) {
    const t = sp.textContent || '', m = t.match(TAG_ONLY)
    if (!m) { unwrapKeep(sp); continue }
    if (m[0].length === t.length) continue
    const tn = sp.firstChild
    if (!tn || tn.nodeType !== 3 || sp.childNodes.length !== 1) { unwrapKeep(sp); continue }
    const sel = getSelection(), inIt = sel && sel.focusNode === tn, off = inIt ? sel.focusOffset : 0
    const restNode = tn.splitText(m[0].length)
    sp.parentNode.insertBefore(restNode, sp.nextSibling)
    if (inIt && off > m[0].length) { const r = document.createRange(); r.setStart(restNode, off - m[0].length); r.collapse(true); sel.removeAllRanges(); sel.addRange(r) }
  }
  for (const d of [...root.children]) if (d.tagName === 'DIV') {
    const p = document.createElement('p'), sel = getSelection(), holds = sel && sel.focusNode === d, off = holds ? sel.focusOffset : 0
    while (d.firstChild) p.append(d.firstChild)
    d.replaceWith(p)
    if (holds) { const r = document.createRange(); r.setStart(p, Math.min(off, p.childNodes.length)); r.collapse(true); sel.removeAllRanges(); sel.addRange(r) }
  }
}
function emit(el) {
  if (!el) return
  tidy(el)
  const id = el.dataset.note, md = htmlToMd(el)
  MINE[el.id] = { id, md }
  if (md.trim()) el.removeAttribute('data-empty'); else el.setAttribute('data-empty', '1')
  const body = bodyOf(real(id))
  const next = join(headOf(body), md)
  if (next !== body) setBody(id, next)
}
function caretToEnd(node) { const sel = getSelection(); if (!sel) return; const r = document.createRange(); r.selectNodeContents(node); r.collapse(false); sel.removeAllRanges(); sel.addRange(r) }
function blockAt(root) { const sel = getSelection(); if (!sel || !sel.focusNode) return null; let n = sel.focusNode; if (n.nodeType === 3) n = n.parentNode; while (n && n.parentNode !== root) n = n.parentNode; return n && n.nodeType === 1 ? n : null }
function lineAt(root) { const sel = getSelection(); if (!sel || !sel.focusNode) return null; let n = sel.focusNode; if (n.nodeType === 3) n = n.parentNode; while (n && n !== root) { if (n.nodeType === 1 && n.tagName === 'LI') return n; n = n.parentNode } return blockAt(root) }
function autoformat(root) {
  const block = blockAt(root)
  if (!block || (block.tagName !== 'P' && block.tagName !== 'DIV')) return
  const text = block.textContent ?? ''
  if (/^\s*(-{3,}|\*{3,}|_{3,})\s*$/.test(text)) { const hr = document.createElement('hr'), after = document.createElement('p'); after.innerHTML = '<br>'; block.replaceWith(hr, after); caretToEnd(after); return }
  const m = text.match(/^(#{1,3}|[-*]|>|\[\s?\]|\[[xX]\])[ \u00a0]/)
  if (!m) return
  const rest = hx(text.slice(m[0].length)) || '<br>', lead = m[1]
  let html
  if (lead === '-' || lead === '*') html = `<ul><li>${rest}</li></ul>`
  else if (lead.startsWith('[')) html = `<ul class="todo"><li data-done="${/x/i.test(lead) ? '1' : '0'}">${rest}</li></ul>`
  else if (lead === '>') html = `<blockquote>${rest}</blockquote>`
  else html = `<h${lead.length + 2}>${rest}</h${lead.length + 2}>`
  const tmp = document.createElement('div'); tmp.innerHTML = html
  const made = tmp.firstElementChild
  block.replaceWith(made); caretToEnd(made.lastElementChild ?? made)
}
const TOOLS = [['bold', 'Bold', '<b>B</b>'], ['italic', 'Italic', '<i>I</i>'], ['heading', 'Heading', '<b>H</b>'], '|', ['bullet', 'Bullet list', 'list'], ['checklist', 'Checklist', 'checklist'], ['quote', 'Quote', 'quote'], '|', ['divider', 'Divider', 'divider'], ['table', 'Table', 'table'], ['row', 'Add a row', 'rowadd'], ['col', 'Add a column', 'coladd'], '|', ['clear', 'Clear formatting', 'clearf']]
const PANE_TOOLS = ['bold', 'italic', 'heading', 'bullet', 'checklist']
function toolbar(edId, only) {
  const t = TOOLS.filter((x) => x === '|' || !only || only.includes(x[0]))
  return `<div class="xn-tools" role="toolbar" aria-label="Formatting">${t.map((x, i) => x === '|' ? (i && t[i - 1] !== '|' && i < t.length - 1 ? '<i class="xn-sep"></i>' : '') : `<button type="button" class="xn-tool press" data-ntt="${x[0]}" data-ed="${edId}" title="${x[1]}" aria-label="${x[1]}">${x[2].startsWith('<') ? x[2] : X.I(x[2], 17)}</button>`).join('')}${micBtn('ed:' + edId, 'Dictate into the note')}</div>`
}
// A collapsed caret: execCommand only sets a typing style, which any selection reset (a render, a save) drops.
// Put a real element there instead, holding a zero width space that htmlToMd strips.
function inlineCaret(root, tags, tag) {
  const sel = getSelection()
  if (!sel || !sel.rangeCount || !sel.isCollapsed || !root.contains(sel.focusNode)) return false
  const want = tags.split(',')
  let n = sel.focusNode.nodeType === 3 ? sel.focusNode.parentNode : sel.focusNode, inside = null
  while (n && n !== root) { if (want.includes(n.tagName)) { inside = n; break } n = n.parentNode }
  const r = sel.getRangeAt(0), z = document.createTextNode('\u200b')
  if (inside) { inside.parentNode.insertBefore(z, inside.nextSibling) }
  else {
    const el = document.createElement(tag); el.append(z)
    let host = r.startContainer
    if (host.nodeType === 1 && host.childNodes.length === 1 && host.firstChild.nodeName === 'BR') { host.firstChild.remove(); host.append(el) }
    else r.insertNode(el)
  }
  const q = document.createRange(); q.setStart(z, 1); q.collapse(true); sel.removeAllRanges(); sel.addRange(q)
  return true
}
function runTool(name, root) {
  if (!root) return
  root.focus()
  const cmd = (c, a) => document.execCommand(c, false, a)
  if ((name === 'bold' || name === 'italic') && inlineCaret(root, name === 'bold' ? 'B,STRONG' : 'I,EM', name === 'bold' ? 'b' : 'i')) { /* placed a real element at the caret */ }
  else if (name === 'bold') cmd('bold')
  else if (name === 'italic') cmd('italic')
  else if (name === 'heading' || name === 'quote') { const tag = name === 'heading' ? 'h3' : 'blockquote', b = blockAt(root); cmd('formatBlock', b && b.tagName.toLowerCase() === tag ? '<p>' : `<${tag}>`) }
  else if (name === 'bullet') cmd('insertUnorderedList')
  else if (name === 'checklist') {
    cmd('insertUnorderedList')
    const sel = getSelection(), from = sel && sel.focusNode
    const here = from ? (from.nodeType === 3 ? from.parentElement : from)?.closest('li') : null
    const li = here ?? blockAt(root)?.querySelector('li')
    if (li) { li.dataset.done = '0'; li.parentElement?.classList.add('todo') }
  } else if (name === 'divider') {
    const hr = document.createElement('hr'), after = document.createElement('p'); after.innerHTML = '<br>'
    const b = blockAt(root); if (b) b.replaceWith(hr, after); else root.append(hr, after); caretToEnd(after)
  } else if (name === 'table') { openTablePick(root); return }
  else if (name === 'row' || name === 'col') {
    const sel = getSelection(), from = sel && sel.focusNode
    const cellNow = from ? (from.nodeType === 3 ? from.parentElement : from)?.closest('td,th') : null
    const here = blockAt(root)
    const table = cellNow?.closest('table') ?? (here && here.tagName === 'TABLE' ? here : null)
    if (!table) { X.toast('Put the cursor in a table first'); return }
    if (name === 'row') {
      const width = table.rows[0]?.cells.length ?? 1, tbody = table.tBodies[0] ?? table.appendChild(document.createElement('tbody'))
      const tr = document.createElement('tr'); tr.innerHTML = '<td><br></td>'.repeat(width); tbody.append(tr); caretToEnd(tr.cells[0])
    } else {
      for (const tr of [...table.rows]) { const c = document.createElement(tr.parentElement?.tagName === 'THEAD' ? 'th' : 'td'); c.innerHTML = '<br>'; tr.append(c) }
      const cells = table.rows[0]?.cells; if (cells?.length) caretToEnd(cells[cells.length - 1])
    }
  } else if (name === 'clear') cmd('removeFormat')
  emit(root)
}
/* the table picker: two numbers and Insert, in a floating glass box */
let tpick = null
function openTablePick(root) {
  closeFloat()
  const sel = getSelection(), range = sel && sel.rangeCount ? sel.getRangeAt(0).cloneRange() : null
  const btn = document.querySelector(`[data-ntt="table"][data-ed="${root.id}"]`), r = btn ? btn.getBoundingClientRect() : { left: 200, bottom: 200 }
  const box = document.createElement('div')
  box.className = 'xn-float xn-tpick'; box.style.left = Math.min(r.left, innerWidth - 240) + 'px'; box.style.top = (r.bottom + 8) + 'px'
  box.innerHTML = `<label>Rows<input type="number" min="1" max="20" value="3" data-tp="r"></label><label>Columns<input type="number" min="1" max="10" value="3" data-tp="c"></label><button class="pill w press" type="button" data-tp="go">Insert</button>`
  document.body.appendChild(box)
  tpick = { box, root, range }
  box.querySelector('[data-tp=go]').addEventListener('click', () => {
    const rows = Math.max(1, Math.min(20, +box.querySelector('[data-tp=r]').value || 3)), cols = Math.max(1, Math.min(10, +box.querySelector('[data-tp=c]').value || 3))
    closeFloat(); root.focus()
    if (range) { const s = getSelection(); s.removeAllRanges(); s.addRange(range) }
    const cell = (tag) => `<${tag}><br></${tag}>`
    const tmp = document.createElement('div')
    tmp.innerHTML = `<table><thead><tr>${cell('th').repeat(cols)}</tr></thead><tbody>${`<tr>${cell('td').repeat(cols)}</tr>`.repeat(Math.max(0, rows - 1))}</tbody></table><p><br></p>`
    const nodes = [...tmp.childNodes], b = blockAt(root)
    if (b && b.parentNode === root) b.after(...nodes); else root.append(...nodes)
    const first = nodes[0].querySelector('th'); if (first) caretToEnd(first)
    emit(root)
  })
}
function closeFloat() { if (tpick) { tpick.box.remove(); tpick = null } if (slash) { slash.box.remove(); slash = null } }

/* "/" commands: /help asks the AI inside the note, /task puts the line on the to-do list */
const SLASH = [['help', 'Ask about this note, the answer lands in it'], ['task', 'Put this line on the to-do list']]
let slash = null
function beforeCaret(root) {
  const sel = getSelection(); if (!sel || !sel.isCollapsed || !sel.rangeCount) return null
  const r = sel.getRangeAt(0); if (!root.contains(r.endContainer)) return null
  const block = lineAt(root); if (!block) return null
  const pre = document.createRange(); pre.selectNodeContents(block)
  try { pre.setEnd(r.endContainer, r.endOffset) } catch { return null }
  return { text: pre.toString(), range: r }
}
function trackMenu(root) {
  const at = beforeCaret(root)
  const m = at && at.text.match(/(?:^|\s)\/([a-z]*)$/i)
  const shown = m ? SLASH.filter((c) => c[0].startsWith(m[1].toLowerCase())) : []
  if (!m || !shown.length || SLASH.some((c) => c[0] === m[1].toLowerCase())) { if (slash) { slash.box.remove(); slash = null } return }
  const rect = at.range.getClientRects()[0] ?? lineAt(root)?.getBoundingClientRect()
  if (!rect) return
  const i = slash && slash.q === m[1] ? slash.i : 0
  if (!slash) { const box = document.createElement('div'); box.className = 'xn-float xn-slash'; box.setAttribute('role', 'listbox'); document.body.appendChild(box); slash = { box } }
  Object.assign(slash, { q: m[1], i, root, shown })
  const up = rect.bottom + 140 > innerHeight
  slash.box.style.left = rect.left + 'px'
  slash.box.style.top = up ? '' : (rect.bottom + 6) + 'px'
  slash.box.style.bottom = up ? (innerHeight - rect.top + 6) + 'px' : ''
  slash.box.innerHTML = shown.map((c, k) => `<button type="button" role="option" data-sl="${c[0]}" aria-selected="${k === Math.min(i, shown.length - 1)}"><b>/${c[0]}</b><span>${c[1]}</span></button>`).join('')
}
function acceptSlash(cmd) {
  const root = slash && slash.root
  if (slash) { slash.box.remove(); slash = null }
  const sel = getSelection(); if (!sel || !sel.rangeCount) return
  const r = sel.getRangeAt(0), node = r.endContainer; if (node.nodeType !== 3) return
  const start = node.data.slice(0, r.endOffset).lastIndexOf('/'); if (start < 0) return
  const token = document.createRange(); token.setStart(node, start); token.setEnd(node, r.endOffset)
  sel.removeAllRanges(); sel.addRange(token)
  document.execCommand('insertText', false, `/${cmd} `)
  if (root) emit(root)
}
function slashArg(line, cmd) {
  const t = line.trim()
  const lead = t.match(new RegExp(String.raw`^\/${cmd}\b\s*(.*)$`, 'i')); if (lead) return lead[1].trim() || null
  const trail = t.match(new RegExp(String.raw`^(.*?)\s*\/${cmd}\s*$`, 'i')); if (trail) return trail[1].trim() || null
  return null
}
async function makeTaskLine(root, block, title) {
  const r = await C().op('add_task', { title, list: 'backlog' })
  if (!r.ok) return
  const inList = block.tagName === 'LI'
  const said = document.createElement(inList ? 'li' : 'p'); said.textContent = title
  const mark = document.createElement('span'); mark.className = 'nt-task-made'; mark.textContent = 'on the list'
  said.append(document.createTextNode(' '), mark)
  if (!block.isConnected) return
  block.replaceWith(said)
  const next = document.createElement(inList ? 'li' : 'p'); next.innerHTML = '<br>'; said.after(next)
  if (root.isConnected) { root.focus(); const sel = getSelection(), rg = document.createRange(); rg.setStart(next, 0); rg.collapse(true); sel.removeAllRanges(); sel.addRange(rg) }
  emit(root)
  X.toast('On the to-do list')
}
const HELP_ERR = { 'no-key': 'No Groq key yet. Add one in Settings and /help can answer.', 'bad-key': 'That key was rejected. Check it in Settings.', 'rate-limit': 'Rate limited right now. Try again in a moment.', failed: 'That did not go through. Try again.' }
async function helpWithNote(instruction, noteSoFar) {
  const key = ls.get('mc-groq-key', '')
  if (!key) return { ok: false, reason: 'no-key' }
  const cs = /[ěščřžýáíéůú]/i.test(instruction || noteSoFar)
  const sys = `You help him write inside a personal note. He triggers you by typing "/help <request>" on its own line inside the note; that line is his instruction to you, never content to keep.\nDecide from the instruction whether to write new text, polish text already in the note, or look something up (use web search when the answer depends on something current).\nReply with ONLY what replaces the /help line. No preamble, no closing offer. Write in ${cs ? 'CZECH' : 'ENGLISH'}. Plain prose, markdown bullets or a heading only where they help. No em dashes. Never invent a fact, number or source. If you used the web, end with a line "Sources:" and one bare URL per page you read.`
  const messages = [{ role: 'system', content: sys }, { role: 'user', content: `Note so far, as markdown:\n\n${noteSoFar}\n\nHis instruction: ${instruction}` }]
  let last = null
  for (const model of ['groq/compound-mini', 'openai/gpt-oss-120b']) {
    try {
      const res = await fetch('https://api.groq.com/openai/v1/chat/completions', { method: 'POST', headers: { 'content-type': 'application/json', Authorization: `Bearer ${key}` }, body: JSON.stringify({ model, temperature: 0.4, messages }) })
      if (res.status === 401 || res.status === 403) return { ok: false, reason: 'bad-key' }
      if (res.status === 429) { last = { ok: false, reason: 'rate-limit' }; continue }
      if (!res.ok) { let said = ''; try { said = (await res.json())?.error?.message || '' } catch {} last = { ok: false, reason: 'failed', detail: `${model}: ${said || 'HTTP ' + res.status}` }; continue }
      const data = await res.json()
      const text = String(data.choices?.[0]?.message?.content ?? '').replace(/<think>[\s\S]*?<\/think>/g, '').trim()
      if (text) return { ok: true, text }
      last = { ok: false, reason: 'failed', detail: `${model} answered with nothing` }
    } catch (e) { last = { ok: false, reason: 'failed', detail: e && e.message || 'unreachable' } }
  }
  return last || { ok: false, reason: 'failed' }
}
async function runHelp(root, block, instruction) {
  const ph = document.createElement(block.tagName === 'LI' ? 'li' : 'p'); ph.className = 'nt-help-pending'; ph.textContent = 'Thinking'
  block.replaceWith(ph)
  const res = await helpWithNote(instruction, htmlToMd(root))
  if (!ph.isConnected) return
  if (res.ok) { const tmp = document.createElement('div'); tmp.innerHTML = mdToHtml(res.text); const nodes = [...tmp.childNodes]; ph.replaceWith(...(nodes.length ? nodes : [Object.assign(document.createElement('p'), { innerHTML: '<br>' })])) }
  else {
    const tag = ph.tagName === 'LI' ? 'li' : 'p', said = document.createElement(tag), err = document.createElement(tag)
    said.textContent = `/help ${instruction}`; err.className = 'nt-help-error'; err.textContent = res.detail ? `${HELP_ERR[res.reason]} (${res.detail})` : HELP_ERR[res.reason]
    ph.replaceWith(said, err)
  }
  emit(root)
}

/* ======================================================================= dictation (src/dictation.ts) */
const D = { state: 'idle', owner: null, rec: null, recorder: null, stream: null, silence: 0, discard: false, onText: null }
const Rec = () => window.SpeechRecognition || window.webkitSpeechRecognition
const canRecord = () => typeof MediaRecorder !== 'undefined' && !!navigator.mediaDevices?.getUserMedia
const engine = () => (Rec() ? 'browser' : canRecord() && ls.get('mc-groq-key', '') ? 'whisper' : 'none')
function dset(s) { D.state = s; if (s === 'idle') D.owner = null; document.querySelectorAll('[data-mic]').forEach((b) => { const on = D.owner === b.dataset.mic && s !== 'idle'; b.classList.toggle('on', on); b.setAttribute('aria-pressed', on); b.title = on ? (s === 'transcribing' ? 'Writing it out' : 'Listening. Tap to stop') : b.dataset.lbl }) }
function armSilence() { clearTimeout(D.silence); D.silence = setTimeout(() => { if (D.state === 'listening') dstop() }, 30000) }
function releaseMic() { D.stream?.getTracks().forEach((t) => t.stop()); D.stream = null; D.recorder = null }
function dstop() {
  clearTimeout(D.silence)
  if (D.rec) { try { D.rec.stop() } catch {} D.rec = null }
  if (D.recorder && D.recorder.state !== 'inactive') { try { D.recorder.stop() } catch {} return }
  releaseMic(); dset('idle')
}
function dcancel() {
  clearTimeout(D.silence)
  if (D.rec) { D.rec.onresult = null; D.rec.onend = null; D.rec.onerror = null; try { D.rec.abort() } catch {} D.rec = null }
  if (D.recorder && D.recorder.state !== 'inactive') { D.discard = true; try { D.recorder.stop() } catch {} return }
  releaseMic(); dset('idle')
}
function startBrowser(base, onText, resume) {
  const Ctor = Rec(); if (!Ctor) return
  const r = new Ctor(); r.lang = 'en-US'; r.continuous = true; r.interimResults = true
  let finals = ''
  r.onresult = (e) => { let interim = ''; for (let i = e.resultIndex; i < e.results.length; i++) { const alt = e.results[i][0]; if (!alt) continue; if (e.results[i].isFinal) finals += alt.transcript; else interim += alt.transcript } armSilence(); onText((base + finals + interim).replace(/\s+/g, ' ').trimStart()) }
  r.onerror = (e) => {
    const code = e?.error ?? 'unknown'
    if (code === 'no-speech' || code === 'aborted') { if (code === 'aborted') { D.rec = null; dset('idle') } return }
    D.rec = null
    if (canRecord() && ls.get('mc-groq-key', '') && code !== 'not-allowed') { startWhisper(`${base}${finals} `.replace(/\s+/g, ' ').trimStart(), onText, true); return }
    dset('idle'); X.toast(code === 'not-allowed' ? 'The microphone is blocked for this page' : 'Dictation stopped: ' + code)
  }
  r.onend = () => { if (D.rec !== r) return; D.rec = null; if (D.state === 'listening') startBrowser(`${base}${finals} `.replace(/\s+/g, ' ').trimStart(), onText, true); else dset('idle') }
  D.rec = r
  try { r.start(); dset('listening'); if (!resume) armSilence() } catch { D.rec = null; dset('idle') }
}
async function startWhisper(base, onText, keepOwner) {
  const key = ls.get('mc-groq-key', ''); if (!key) { dset('idle'); return }
  const owner = D.owner
  try { D.stream = await navigator.mediaDevices.getUserMedia({ audio: true }) } catch { dset('idle'); X.toast('The microphone is blocked for this page'); return }
  if (keepOwner) D.owner = owner
  D.discard = false
  const chunks = [], mime = ['audio/webm;codecs=opus', 'audio/webm', 'audio/mp4'].find((m) => MediaRecorder.isTypeSupported(m)) ?? '', ext = mime.includes('mp4') ? 'm4a' : 'webm'
  const mr = new MediaRecorder(D.stream, mime ? { mimeType: mime } : undefined)
  mr.ondataavailable = (e) => { if (e.data.size) chunks.push(e.data) }
  mr.onstop = () => {
    releaseMic()
    if (D.discard) { D.discard = false; dset('idle'); return }
    const blob = new Blob(chunks, { type: mime || mr.mimeType || 'audio/webm' }); if (!blob.size) { dset('idle'); return }
    dset('transcribing')
    const form = new FormData(); form.append('file', blob, `ask.${ext}`); form.append('model', 'whisper-large-v3-turbo'); form.append('language', 'en'); form.append('response_format', 'text')
    fetch('https://api.groq.com/openai/v1/audio/transcriptions', { method: 'POST', headers: { Authorization: `Bearer ${key}` }, body: form })
      .then((res) => (res.ok ? res.text() : Promise.reject(new Error(String(res.status)))))
      .then((text) => onText(`${base}${text.trim()}`.replace(/\s+/g, ' ').trimStart()))
      .catch((err) => X.toast('Could not write it out (' + (err && err.message) + '). What you typed is kept.'))
      .finally(() => dset('idle'))
  }
  D.recorder = mr; mr.start(); dset('listening'); armSilence()
}
function dtoggle(owner, base, onText) {
  if (D.state !== 'idle') { const same = D.owner === owner; if (same) { dstop(); return } dcancel() }
  if (engine() === 'none') { X.toast('Dictation needs Chrome or Safari, or a Groq key in Settings'); return }
  D.owner = owner
  const pad = base.trim() ? `${base.trim()} ` : ''
  if (Rec()) startBrowser(pad, onText); else startWhisper(pad, onText)
}
function micBtn(owner, label) {
  if (typeof window !== 'undefined' && engine() === 'none') return ''
  const on = D.owner === owner && D.state !== 'idle'
  const lbl = engine() === 'whisper' ? `${label} (Groq Whisper)` : label
  return `<button type="button" class="xn-tool xn-mic press${on ? ' on' : ''}" data-mic="${esc(owner)}" data-lbl="${esc(lbl)}" aria-pressed="${on}" aria-label="${esc(label)}" title="${esc(on ? 'Listening. Tap to stop' : lbl)}">${X.I('mic', 17)}</button>`
}
/* Dictating into a note: the words stream into a span at the caret, then become ordinary text. */
function dictateNote(owner, root) {
  if (D.state !== 'idle' && D.owner === owner) { dstop(); return }
  root.focus()
  const span = document.createElement('span'); span.className = 'xn-dict'
  const sel = getSelection()
  if (sel && sel.rangeCount && root.contains(sel.getRangeAt(0).endContainer)) { const r = sel.getRangeAt(0); r.collapse(false); r.insertNode(document.createTextNode(' ')); r.collapse(false); r.insertNode(span) }
  else { const p = document.createElement('p'); p.append(span); root.append(p) }
  const finish = () => { if (!span.isConnected) return; const t = document.createTextNode(span.textContent); span.replaceWith(t); if (root.isConnected) emit(root) }
  const watch = setInterval(() => { if (D.state === 'idle' || D.owner !== owner) { clearInterval(watch); finish() } }, 300)
  dtoggle(owner, '', (text) => { if (span.isConnected) { span.textContent = text; emit(root) } })
}

/* ======================================================================= Notes page */
function nI(id) { return X.I(id, 16) }
function rowHtml(n, on, q, where) {
  const title = headOf(n.body) || 'Untitled', arm = X.S.x_nts_arm === n.id, sort = pref.sort
  return `<div class="xn-row${n.done ? ' done' : ''}" data-k="nr-${esc(n.id)}"><button class="xn-tick press${n.done ? ' on' : ''}" data-act="x_nts_done" data-v="${esc(n.id)}" role="checkbox" aria-checked="${!!n.done}" aria-label="${n.done ? 'Put ' + esc(title) + ' back' : 'Mark ' + esc(title) + ' done'}">${X.CK}</button><button class="pxn press" data-act="x_nts_open" data-v="${esc(n.id)}${where === 'pane' ? '|pane' : ''}" aria-pressed="${on}"><b>${esc(title)}</b><span><em>${esc(fmtWhen(sort === 'created' ? (n.when || dkey(n.updatedAt)) : dkey(n.updatedAt)))}</em>${esc(snippet(n, q))}</span></button><button class="ibs del press${arm ? ' arm' : ''}" data-act="x_nts_del" data-v="${esc(n.id)}" aria-label="${arm ? 'Tap again to delete' : 'Delete ' + esc(title)}" title="${arm ? 'Tap again to delete' : 'Delete'}">${X.I(arm ? 'trash' : 'x', 14)}</button></div>`
}
function folderCol(v) {
  const S = X.S, all = v.all, fs = foldersAll(), fo = v.fo, cnt = (id) => (id === 'all' ? all.filter((n) => !pref.hideDone || !n.done).length : all.filter((n) => n.folderId === id && (!pref.hideDone || !n.done)).length)
  const spaces = new Set(fs.map((f) => f.space))
  const row = (f) => {
    if (S.x_nts_fren === f.id) return `<form class="xn-fin" data-k="fe-${esc(f.id)}" data-xf="ren" data-v="${esc(f.id)}"><input id="ntFRen" value="${esc(f.name)}" aria-label="Folder name" autocomplete="off"><button class="ibs press" aria-label="Save">${X.I('chk', 15)}</button></form>`
    const arm = S.x_nts_farm === f.id
    return `<div class="xn-fr" data-k="f-${esc(f.id)}"><button class="pxf press" data-act="x_nts_folder" data-v="${esc(f.id)}" aria-pressed="${fo === f.id}"><span>${esc(f.name)}</span><small class="num">${cnt(f.id)}</small></button><span class="xn-fa"><button class="ibs press" data-act="x_nts_fren" data-v="${esc(f.id)}" aria-label="Rename ${esc(f.name)}" title="Rename">${X.I('pencil', 14)}</button><button class="ibs del press${arm ? ' arm' : ''}" data-act="x_nts_fdel" data-v="${esc(f.id)}" aria-label="${arm ? 'Tap again to delete the folder' : 'Delete ' + esc(f.name)}" title="${arm ? 'Tap again. Its notes move up, none are deleted' : 'Delete folder'}">${X.I('trash', 14)}</button></span></div>`
  }
  let list = ''
  if (spaces.size > 1) for (const sp of ['personal', 'work']) { const g = fs.filter((f) => f.space === sp); if (g.length) list += `<div class="plbl xn-fl">${sp === 'personal' ? 'Personal' : 'Work'}</div>` + g.map(row).join('') }
  else list = fs.map(row).join('')
  const add = S.x_nts_fnew ? `<form class="xn-fin" data-k="fnew" data-xf="new"><input id="ntFNew" placeholder="Folder name" aria-label="New folder name" autocomplete="off"><button class="ibs press" aria-label="Make folder">${X.I('plus', 15)}</button></form>` : `<button class="xn-fadd press" data-act="x_nts_fnew" data-k="fadd">${X.I('plus', 15)}<span>New folder</span></button>`
  return `<section class="card g pxcol pxfold xn-fold" style="--i:1"><div class="ch"><h3>Folders</h3></div><div class="pxfl xn-fls"><button class="pxf press" data-act="x_nts_folder" data-v="all" aria-pressed="${fo === 'all'}" data-k="fall"><span>All notes</span><small class="num">${cnt('all')}</small></button>${list}${add}</div></section>`
}
function listCol(v, selId) {
  const S = X.S, sortOpen = S.x_nts_menu === 'sort'
  const searching = S.x_nts_sf || v.q || v.tag
  let tags = ''
  if (searching) {
    const count = new Map()
    for (const n of v.all) for (const t of new Set(tagsOf(n.body))) count.set(t, (count.get(t) ?? 0) + 1)
    const top = [...count.entries()].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0])).slice(0, 12)
    if (top.length || v.tag) {
      const ren = S.x_nts_tren && v.tag
      tags = `<div class="xn-tags" data-k="tags">${top.map(([t, n]) => `<button class="chip xn-tg press${v.tag === t ? ' on' : ''}" data-act="x_nts_tag" data-v="${esc(t)}" aria-pressed="${v.tag === t}">${esc(t)}<i class="num">${n}</i></button>`).join('')}${v.tag ? (ren ? `<form class="xn-fin xn-tren" data-xf="tag"><input id="ntTRen" value="${esc(v.tag.replace(/^#/, ''))}" aria-label="New tag name" autocomplete="off"><button class="pill w press">Rename</button></form>` : `<button class="xn-link press" data-act="x_nts_tren">Rename ${esc(v.tag)} in every note</button>`) : ''}</div>`
    }
  }
  const sortBtn = `<div class="xn-mw" data-k="sortw"><button class="pill m press xn-sortb" data-act="x_nts_menu" data-v="sort" aria-haspopup="listbox" aria-expanded="${sortOpen}">${SORT_LABEL[v.sort]}${X.I('down', 14)}</button>${sortOpen ? `<div class="xn-lb g" role="listbox" aria-label="Sort by">${Object.entries(SORT_LABEL).map(([k, l]) => `<button role="option" class="press" data-act="x_nts_sort" data-v="${k}" aria-selected="${v.sort === k}">${l}</button>`).join('')}</div>` : ''}</div>`
  const head = `<div class="xn-lh"><span class="sub num">${v.rows.length} ${v.rows.length === 1 ? 'note' : 'notes'}</span><button class="pill ${v.hide ? 'w' : 'm'} press xn-hd" data-act="x_nts_hide" aria-pressed="${v.hide}">Hide done</button>${sortBtn}</div>`
  const pinShut = pref.pinShut
  const body = v.groups.map((g) => `<div class="xn-grp" data-k="g-${esc(g.head)}">${g.head === 'Pinned' ? `<button class="xn-gh xn-gfold press" data-act="x_nts_pinfold" aria-expanded="${!pinShut}">Pinned ${X.I('down', 13)}</button>` : `<p class="xn-gh">${esc(g.head)}</p>`}${g.head === 'Pinned' && pinShut ? '' : g.rows.map((n) => rowHtml(n, n.id === selId, v.q)).join('')}</div>`).join('')
  return `<section class="card g pxcol pxlist xn-list" style="--i:2"><label class="psearch pxq">${X.I('search', 16)}<input id="ntQ" value="${esc(S.x_nts_q || '')}" placeholder="Search notes" autocomplete="off">${v.q || v.tag ? `<button type="button" class="xn-clr press" data-act="x_nts_clear">Clear</button>` : ''}</label>${tags}${head}<div class="pxsc xn-rows">${body || `<p class="sub" style="padding:8px 4px">${v.q || v.tag ? 'Nothing matches.' : 'No notes here yet.'}</p>`}</div></section>`
}
function noteMenu(n, where) {
  const S = X.S, folders = foldersAll(), sub = S.x_nts_menu === 'move-' + where
  const arm = S.x_nts_arm === n.id
  if (sub) return `<div class="xn-lb xn-menu g" role="menu"><button class="press xn-mback" data-act="x_nts_menu" data-v="note-${where}">${X.I('chevl', 14)}Move to</button><button role="menuitem" class="press" data-act="x_nts_move" data-v="nf-space-${esc(n.space || 'personal')}" aria-selected="${/^nf-space-/.test(n.folderId || '')}">No folder</button>${folders.map((f) => `<button role="menuitem" class="press" data-act="x_nts_move" data-v="${esc(f.id)}" aria-selected="${n.folderId === f.id}">${esc(f.name)}</button>`).join('')}</div>`
  return `<div class="xn-lb xn-menu g" role="menu"><button role="menuitem" class="press" data-act="x_nts_pin">${X.I('pin', 15)}${n.pinned ? 'Unpin' : 'Pin to the top'}</button><button role="menuitem" class="press" data-act="x_nts_task">${X.I('chk', 15)}Make it a task</button><button role="menuitem" class="press" data-act="x_nts_done" data-v="${esc(n.id)}">${X.I('habits', 15)}${n.done ? 'Put back' : 'Mark done'}</button><button role="menuitem" class="press" data-act="x_nts_menu" data-v="move-${where}">${X.I('folder', 15)}Move to folder</button><div class="xn-mh">Colour</div><div class="xn-sw" role="radiogroup" aria-label="Note colour">${NOTE_COLORS.map(([id, bg, l]) => `<button class="press${n.color === id ? ' on' : ''}" style="background:${bg}" data-act="x_nts_color" data-v="${id}" role="radio" aria-checked="${n.color === id}" aria-label="${l}"></button>`).join('')}</div><button role="menuitem" class="press xn-danger${arm ? ' arm' : ''}" data-act="x_nts_del" data-v="${esc(n.id)}">${X.I('trash', 15)}${arm ? 'Tap again to delete' : 'Delete'}</button></div>`
}
function stamp(n) {
  if (n.draft) return 'New note, saved once it has text'
  const d = new Date(n.updatedAt || Date.now())
  return `${d.toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric' })} at ${d.toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' })}${n.pinned ? ', Pinned' : ''}${n.done ? ', Done' : ''}`
}
function banner(n) {
  const p = PEND.get(real(n.id))
  if (!p && n.conflict) return `<div class="xn-ban" data-k="ban">Another device had a different version of this note. It is kept here until you decide.<div class="xn-two">${esc(String(n.conflict.body ?? ''))}</div><span><button class="pill w press" data-act="x_nts_both" data-v="${esc(n.id)}">Keep both</button><button class="pill m press" data-act="x_nts_one" data-v="${esc(n.id)}">Drop that version</button></span></div>`
  if (!p) return ''
  if (p.held) return `<div class="xn-ban" data-k="ban">This note was also changed on another device, so your text is not saved yet. You see your text here.<span><button class="pill w press" data-act="x_nts_keep" data-v="${esc(n.id)}">Save mine</button><button class="pill m press" data-act="x_nts_drop" data-v="${esc(n.id)}">Use the other one</button></span></div>`
  if (p.err === 'empty') return `<div class="xn-ban" data-k="ban">An empty note is not saved. Type something, or delete the note.</div>`
  if (p.err) return `<div class="xn-ban" data-k="ban">Not saved: ${esc(p.err)}. Your text is kept on this device and will be tried again.<span><button class="pill w press" data-act="x_nts_retry" data-v="${esc(n.id)}">Try again</button></span></div>`
  return ''
}
function edCol(n) {
  const S = X.S, menu = S.x_nts_menu === 'note-page' || S.x_nts_menu === 'move-page', st = noteState(n.id), present = pref.present
  return `<section class="card g pxcol xn-edc" style="--i:3"><div class="xn-bar"><button class="ibs press" data-act="x_nts_present" aria-pressed="${present}" aria-label="${present ? 'Show the note list' : 'Hide the note list'}" title="${present ? 'Show the note list' : 'Hide the note list'} (Cmd+\\)">${X.I('sidebar', 17)}</button>${toolbar('ntEd')}<span class="xn-st" data-nst="${esc(n.id)}" data-k="${st.k}">${st.t}</span><div class="xn-mw"><button class="ibs press" data-act="x_nts_menu" data-v="note-page" aria-haspopup="menu" aria-expanded="${menu}" aria-label="Note options">${X.I('dots', 17)}</button>${menu ? noteMenu(n, 'page') : ''}</div></div><div class="pxsc xn-sheet" id="ntSheet"><p class="xn-when">${esc(stamp(n))}</p>${banner(n)}${titleHtml('ntTi', n, S.x_nts_fresh === n.id)}${editorHtml('ntEd', n)}</div></section>`
}
let lastSig = null
function tNotes() {
  if (!ready()) return LOADING
  checkRestoredOnce()
  const S = X.S, v = listView()
  let sel = S.x_nts_sel && real(S.x_nts_sel)
  let n = sel && v.all.find((x) => x.id === sel)
  /* a new folder, tag or search picks its first note; words he types himself never swap the note under the cursor */
  const sig = `${v.fo}|${v.tag || ''}|${v.q}|${v.hide}`, moved = lastSig !== null && sig !== lastSig; lastSig = sig
  if (!n || (moved && !v.rows.some((x) => x.id === n.id) && !n.draft)) { n = v.rows[0] || null; S.x_nts_sel = n ? n.id : null }
  const present = pref.present
  return `<div class="in px xn${present ? ' xn-pres' : ''}">${present ? '' : folderCol(v) + listCol(v, n && n.id)}${n ? edCol(n) : `<section class="card g pxcol xn-edc" style="--i:3"><p class="sub" style="padding:8px 4px">${v.all.length ? 'Nothing selected.' : 'No notes yet. Press New note to write the first one.'}</p></section>`}</div>`
}
function slotNotes() {
  const live = C() && C().live
  return `${live ? '' : '<span class="g pxnote">Sample notes</span>'}<button class="pill w press xn-new" data-act="x_nts_new">${X.I('plus', 16)}New note</button>`
}
addEventListener('online', () => { for (const [id, p] of PEND) if (!p.held && p.err !== 'empty') { p.err = null; schedule(id, 300) } })
let restoredChecked = false
function checkRestoredOnce() { if (restoredChecked || !ready()) return; restoredChecked = true; if (C().live) { restorePending(); checkRestored() } }

/* ======================================================================= Notes pane */
function paneNotes() {
  if (!ready()) return { title: 'Notes', body: '<p class="sub">Loading</p>' }
  checkRestoredOnce()
  const S = X.S, id = S.x_nts_pn && real(S.x_nts_pn)
  const all = notesAll(), n = id && all.find((x) => x.id === id)
  if (n) {
    const menu = S.x_nts_menu === 'note-pane' || S.x_nts_menu === 'move-pane', st = noteState(n.id)
    const body = `<div class="xn-pbar" data-k="pbar"><button class="back press" data-act="x_nts_pback">${X.I('chevl', 16)}<span>All notes</span></button><span class="xn-st" data-nst="${esc(n.id)}" data-k="${st.k}">${st.t}</span><div class="xn-mw"><button class="ibs press" data-act="x_nts_menu" data-v="note-pane" aria-haspopup="menu" aria-expanded="${menu}" aria-label="Note options">${X.I('dots', 17)}</button>${menu ? noteMenu(n, 'pane') : ''}</div></div><div class="xn-ptools" data-k="ptools">${toolbar('ntEdP', PANE_TOOLS)}</div><div class="xn-psheet" data-k="psheet" id="ntPSheet"><p class="xn-when">${esc(stamp(n))}</p>${banner(n)}${titleHtml('ntTiP', n, S.x_nts_fresh === n.id)}${editorHtml('ntEdP', n)}</div>`
    return { title: 'Notes', body, cls: ' xn-pn xn-pnopen' }
  }
  S.x_nts_pn = null
  const q = S.x_nts_pq || ''
  const v = listView({ q, tag: null, fo: 'all' })
  const rows = v.rows.slice(0, 200).map((x) => rowHtml(x, false, q, 'pane')).join('')
  const body = `<div class="xn-phead" data-k="phead"><button class="opt press" data-act="x_nts_new" data-v="pane">${X.I('plus', 16)}<span>New note</span></button><label class="psearch pxq xn-pq">${X.I('search', 16)}<input id="ntPQ" value="${esc(q)}" placeholder="Search notes" autocomplete="off"></label></div><div class="xn-plist" data-k="plist">${rows || `<p class="sub" style="padding:6px 4px">${q ? 'Nothing matches.' : 'No notes yet.'}</p>`}</div>`
  return { title: 'Notes', body, cls: ' xn-pn' }
}

/* ======================================================================= Ideas board */
const IW = 220, IH = 150, ZMIN = 0.3, ZMAX = 2
const clampZ = (z) => Math.min(ZMAX, Math.max(ZMIN, z))
const VKEY = { page: 'mc-ideaboard-view', pane: 'mc-ideaboard-view-pane2' }
const VIEW = {}, FITTED = {}
function view(w) {
  if (!VIEW[w]) { let v = null; try { v = JSON.parse(ls.get(VKEY[w], 'null')) } catch {} VIEW[w] = v && typeof v.x === 'number' && typeof v.y === 'number' && typeof v.z === 'number' ? { x: v.x, y: v.y, z: clampZ(v.z), saved: true } : { x: 64, y: 64, z: 1 } }
  return VIEW[w]
}
let saveViewT = {}
function saveView(w) { clearTimeout(saveViewT[w]); saveViewT[w] = setTimeout(() => { const v = VIEW[w]; if (v && FITTED[w]) ls.set(VKEY[w], JSON.stringify({ x: v.x, y: v.y, z: v.z })) }, 250) }
function tilt(id) { let h = 0; for (let i = 0; i < id.length; i++) h = (h * 31 + id.charCodeAt(i)) | 0; return ((Math.abs(h) % 25) - 12) / 10 }
const ideasAll = () => (B().ideaBoard || []).filter((c) => c && c.id).map((c, i) => (Number.isFinite(c.x) && Number.isFinite(c.y) ? c : { ...c, x: Number.isFinite(c.x) ? c.x : 40 + (i % 6) * 240, y: Number.isFinite(c.y) ? c.y : 40 + Math.floor(i / 6) * 200 }))
const boardEl = (w) => document.getElementById(w === 'pane' ? 'xiBP' : 'xiB')
function applyView(w) {
  const el = boardEl(w), v = view(w); if (!el) return
  el.style.setProperty('--bx', v.x + 'px'); el.style.setProperty('--by', v.y + 'px'); el.style.setProperty('--z', v.z)
  const pct = el.querySelector('.zv'); if (pct) pct.textContent = Math.round(v.z * 100) + '%'
}
let held = null, panS = null, carry = null, flight = {}, flash = null, ghost = null
function boardHtml(w) {
  const S = X.S, v = view(w), cards = ideasAll().slice().sort((a, b) => (a.updatedAt || 0) - (b.updatedAt || 0))
  const listOpen = w === 'pane' ? !!S.x_nts_ilp : ls.get('mc-ideaboard-list', innerWidth >= 1500 ? '1' : '0') === '1'
  const sheet = SH && SH.mode === 'new' && SH.w === w ? `<div class="xst pend" data-k="pend" style="left:${SH.x}px;top:${SH.y}px;background:${ideaBg(SH.color)}" aria-hidden="true"></div>` : ''
  const st = cards.map((c) => {
    const h = held && held.id === c.id && held.moved ? held : null
    return `<div class="xst${c.doneAt ? ' done' : ''}${flash === c.id ? ' flash' : ''}${h ? ' lift' : ''}" data-k="s-${esc(c.id)}" data-xst="${esc(c.id)}" data-w="${w}" role="button" tabindex="0" aria-label="${esc(c.title)}. Enter to edit." style="left:${Math.round(h ? h.lx : c.x || 0)}px;top:${Math.round(h ? h.ly : c.y || 0)}px;--r:${h ? 0 : tilt(c.id)}deg;background:${ideaBg(c.color)}"><h4>${esc(c.title)}</h4>${c.body ? `<p>${esc(c.body)}</p>` : ''}<small>${c.createdAt ? new Date(c.createdAt).toLocaleDateString('en-GB', { day: 'numeric', month: 'short' }) : ''}</small></div>`
  }).join('')
  const listed = ideasAll().slice().sort((a, b) => Number(!!a.doneAt) - Number(!!b.doneAt) || (b.createdAt || 0) - (a.createdAt || 0))
  const list = listOpen ? `<nav class="xil g" aria-label="All ideas" data-k="list"><div class="xil-h"><b>All ideas</b><button class="ibs press" data-act="x_nts_ilist" data-v="${w}" aria-label="Hide the list" title="Hide the list">${X.I('x', 15)}</button></div><div class="xil-rows">${listed.length ? listed.map((c) => `<div class="xil-r${c.doneAt ? ' done' : ''}" data-k="l-${esc(c.id)}"><button class="xn-tick press${c.doneAt ? ' on' : ''}" data-act="x_nts_itick" data-v="${esc(c.id)}" role="checkbox" aria-checked="${!!c.doneAt}" aria-label="${esc(c.title)}: done">${X.CK}</button><button class="xil-t press${flash === c.id ? ' on' : ''}" data-act="x_nts_ifly" data-v="${esc(c.id)}|${w}" title="${esc(c.title)}"><i style="background:${ideaBg(c.color)}"></i><span>${esc(c.title)}</span></button></div>`).join('') : '<p class="sub">Every idea you add shows up here.</p>'}</div></nav>` : `<button class="pill m press xil-open" data-act="x_nts_ilist" data-v="${w}" data-k="lopen">${X.I('list', 15)}List<span class="num">${ideasAll().length}</span></button>`
  const empty = !cards.length && !SH ? `<div class="bempty"><b>Nothing parked here yet.</b><small>Pick a colour off the pad and click where it goes, press Add idea, or double click anywhere on the board.</small></div>` : ''
  const hint = carry && carry.w === w ? `<div class="xi-hint g" data-k="hint">Click where it goes. Esc to put it back.</div>` : ''
  return `<div class="board xib${carry ? ' arm' : ''}" id="${w === 'pane' ? 'xiBP' : 'xiB'}" data-xib="${w}" style="--bx:${v.x}px;--by:${v.y}px;--z:${v.z}"><div class="bwrap">${st}${sheet}</div>${empty}${hint}${list}<div class="bctl"><div class="zg" data-k="zg"><button class="press" data-act="x_nts_zoom" data-v="out|${w}" aria-label="Zoom out">${X.I('minus', 14)}</button><button class="press zv" data-act="x_nts_zoom" data-v="one|${w}" aria-label="Reset zoom to 100%">${Math.round(v.z * 100)}%</button><button class="press" data-act="x_nts_zoom" data-v="in|${w}" aria-label="Zoom in">${X.I('plus', 14)}</button><button class="press" data-act="x_nts_zoom" data-v="fit|${w}" aria-label="Fit every idea in view">Fit</button></div></div></div>`
}
function padHtml(w) { return `<div class="pad xi-pad" title="Click a sticky to pick it up, or drag it onto the board">${IDEA_COLORS.map(([id, bg, l], i) => `<button type="button" class="press" data-xpad="${id}" data-w="${w}" style="background:${bg};--r:${[-6, 4, -3, 5, -4][i]}deg" aria-pressed="${!!(carry && carry.color === id && carry.w === w)}" aria-label="Pick up a ${l.toLowerCase()} sticky"></button>`).join('')}</div>` }
function tIdeas() {
  if (!ready()) return LOADING
  const open = ideasAll().filter((c) => !c.doneAt).length
  if (!boardEl('page')) FITTED.page = false
  queueFit('page')
  return `<div class="in xid"><section class="card g xib-card" style="--i:1"><div class="ch xi-head"><h3>Ideas</h3><span class="sub num">${open}</span>${padHtml('page')}<button class="pill w press xi-add" data-act="x_nts_iadd" data-v="page">${X.I('plus', 15)}Add idea</button></div>${boardHtml('page')}</section></div>`
}
function slotIdeas() { const live = C() && C().live; return live ? '' : '<span class="g pxnote">Sample ideas</span>' }
function paneIdeas() {
  if (!ready()) return { title: 'Ideas', body: '<p class="sub">Loading</p>' }
  if (!boardEl('pane')) FITTED.pane = false
  queueFit('pane')
  const open = ideasAll().filter((c) => !c.doneAt).length
  return { title: 'Ideas', body: `<div class="ibar xi-pbar" data-k="ibar"><span class="n num">${open}</span>${padHtml('pane')}<button class="pill press" data-act="x_nts_iadd" data-v="pane">${X.I('plus', 15)}Add idea</button></div>${boardHtml('pane')}`, cls: ' bh xi-pn' }
}
function anyInView(w, r) { const v = view(w); return ideasAll().some((c) => { const x = c.x * v.z + v.x, y = c.y * v.z + v.y; return x + IW * v.z > 0 && x < r.width && y + IH * v.z > 0 && y < r.height }) }
function queueFit(w) {
  if (FITTED[w]) return
  setTimeout(() => {
    if (FITTED[w]) return
    const el = boardEl(w); if (!el) return
    const r = el.getBoundingClientRect(); if (r.width < 160 || r.height < 160) { queueFit(w); return }
    FITTED[w] = true
    if (w === 'pane' || !view(w).saved || !anyInView(w, r)) fit(w)
  }, w === 'pane' ? 480 : 60)
}
function usableW(w, r) { const list = boardEl(w)?.querySelector('.xil'); return r.width - (list && r.width >= 640 ? list.offsetWidth + 16 : 0) }
function fit(w) {
  const el = boardEl(w); if (!el) return
  const r = el.getBoundingClientRect(), cards = ideasAll()
  if (!r.width || !cards.length) { VIEW[w] = { x: 64, y: 64, z: 1 }; applyView(w); saveView(w); return }
  const minX = Math.min(...cards.map((c) => c.x)), minY = Math.min(...cards.map((c) => c.y))
  const bw = Math.max(...cards.map((c) => c.x + IW)) - minX, bh = Math.max(...cards.map((c) => c.y + IH)) - minY
  const side = w === 'pane' ? 24 : 48, top = 24, bottom = 70, usable = usableW(w, r)
  const floor = r.width < 640 ? 0.4 : ZMIN
  const want = Math.min(w !== 'pane' && r.width >= 1900 ? 1.6 : 1, (usable - side * 2) / bw, (r.height - top - bottom) / bh)
  const z = clampZ(Math.max(floor, want))
  let x = (usable - bw * z) / 2 - minX * z, y = top + (r.height - top - bottom - bh * z) / 2 - minY * z
  if (want < z) {
    const ww = (usable - side * 2) / z, wh = (r.height - top - bottom) / z
    let best = []
    for (const a of cards) { const inside = cards.filter((c) => c.x >= a.x && c.x + IW <= a.x + ww && c.y >= a.y && c.y + IH <= a.y + wh); if (inside.length > best.length) best = inside }
    if (best.length) { const bx = Math.min(...best.map((c) => c.x)), by = Math.min(...best.map((c) => c.y)), bw2 = Math.max(...best.map((c) => c.x + IW)) - bx, bh2 = Math.max(...best.map((c) => c.y + IH)) - by; x = (usable - bw2 * z) / 2 - bx * z; y = top + (r.height - top - bottom - bh2 * z) / 2 - by * z }
  }
  animateTo(w, { x, y, z })
}
function animateTo(w, to, done) {
  cancelAnimationFrame(flight[w])
  const from = { ...view(w) }
  const el = boardEl(w)
  if (!el || matchMedia('(prefers-reduced-motion: reduce)').matches) { VIEW[w] = { ...to }; applyView(w); saveView(w); done && done(); return }
  el.classList.add('pan')
  const t0 = performance.now()
  const step = (now) => {
    const k = Math.min(1, (now - t0) / 420), e = 1 - Math.pow(1 - k, 3)
    VIEW[w] = { x: from.x + (to.x - from.x) * e, y: from.y + (to.y - from.y) * e, z: from.z + (to.z - from.z) * e }
    applyView(w)
    if (k < 1) flight[w] = requestAnimationFrame(step)
    else { flight[w] = 0; boardEl(w)?.classList.remove('pan'); saveView(w); done && done() }
  }
  flight[w] = requestAnimationFrame(step)
}
function zoomAt(w, cx, cy, f) {
  cancelAnimationFrame(flight[w])
  const el = boardEl(w); if (!el) return
  const r = el.getBoundingClientRect(), v = view(w), z = clampZ(v.z * f), px = cx - r.left, py = cy - r.top
  VIEW[w] = { z, x: px - ((px - v.x) / v.z) * z, y: py - ((py - v.y) / v.z) * z }
  applyView(w); saveView(w)
}
function toWorld(w, cx, cy) { const r = boardEl(w).getBoundingClientRect(), v = view(w); return { x: (cx - r.left - v.x) / v.z, y: (cy - r.top - v.y) / v.z } }
function flyTo(w, id) {
  const c = ideasAll().find((x) => x.id === id), el = boardEl(w); if (!c || !el) return
  const r = el.getBoundingClientRect(), z = clampZ(Math.max(view(w).z, 0.8)), usable = usableW(w, r)
  animateTo(w, { z, x: usable / 2 - (c.x + IW / 2) * z, y: r.height / 2 - (c.y + IH / 2) * z }, () => { flash = id; X.render(); setTimeout(() => { if (flash === id) { flash = null; X.render() } }, 1800) })
}
function newAtCenter(w, color = 'amber') {
  const el = boardEl(w); if (!el) return
  const r = el.getBoundingClientRect(), p = toWorld(w, r.left + usableW(w, r) / 2, r.top + r.height / 2)
  let x = p.x - IW / 2, y = p.y - IH / 2
  for (let i = 0; i < 24 && ideasAll().some((c) => Math.abs(c.x - x) < 40 && Math.abs(c.y - y) < 40); i++) { x += 32; y += 32 }
  openSheet({ mode: 'new', w, x, y, color })
}

/* the idea sheet: its own floating box on the page body, so typing is never touched by a re-render */
let SH = null
function openSheet(s) {
  closeSheet(true)
  const c = s.mode === 'edit' ? ideasAll().find((x) => x.id === s.id) : null
  if (s.mode === 'edit' && !c) return
  SH = { ...s, color: c ? (IDEA_COLORS.some((k) => k[0] === c.color) ? c.color : 'amber') : s.color || 'amber', done: c ? !!c.doneAt : false, arm: false }
  const wrap = document.createElement('div')
  wrap.className = 'xi-bg'; wrap.id = 'xiSheet'
  wrap.innerHTML = `<form class="xi-sh g" role="dialog" aria-modal="true" aria-label="${s.mode === 'new' ? 'New idea' : 'Edit idea'}"><div class="xi-top"><span class="xi-paper" style="background:${ideaBg(SH.color)}"></span><h2>${s.mode === 'new' ? 'New idea' : 'Edit idea'}</h2>${s.mode === 'edit' ? `<button type="button" class="pill ${SH.done ? 'w' : 'm'} press xi-done" data-xs="done" role="switch" aria-checked="${SH.done}">${X.I('habits', 15)}${SH.done ? 'Done' : 'Mark done'}</button>` : ''}<button type="button" class="ibs press" data-xs="close" aria-label="Close">${X.I('x', 16)}</button></div>
<div class="xi-f"><input id="xiT" maxlength="140" placeholder="What is the idea?" aria-label="Idea name" autocomplete="off">${micBtn('idea:title', 'Dictate the name')}</div>
<div class="xi-f"><textarea id="xiN" rows="4" placeholder="A line or two about it, if you want" aria-label="Notes about the idea"></textarea>${micBtn('idea:body', 'Dictate the notes')}</div>
<div class="xi-sw" role="radiogroup" aria-label="Colour">${IDEA_COLORS.map(([id, bg, l]) => `<button type="button" class="press${SH.color === id ? ' on' : ''}" data-xs="color" data-v="${id}" role="radio" aria-checked="${SH.color === id}" aria-label="${l}" style="background:${bg}"></button>`).join('')}</div>
<p class="xi-err" hidden></p>
<div class="xi-acts">${s.mode === 'edit' ? `<button type="button" class="pill m press xi-del" data-xs="del">${X.I('trash', 15)}Delete</button>` : ''}<span class="grow"></span><button type="button" class="pill m press" data-xs="close">Cancel</button><button type="submit" class="pill w press xi-save">${s.mode === 'new' ? 'Add idea' : 'Save'}</button></div></form>`
  document.body.appendChild(wrap)
  const t = wrap.querySelector('#xiT'), n = wrap.querySelector('#xiN')
  t.value = c ? c.title || '' : ''; n.value = c ? c.body || '' : ''
  const sync = () => { wrap.querySelector('.xi-save').disabled = !t.value.trim() }
  t.addEventListener('input', sync); sync()
  n.addEventListener('keydown', (e) => { if (e.key === 'Enter' && (e.metaKey || e.ctrlKey)) { e.preventDefault(); saveSheet() } })
  t.addEventListener('keydown', (e) => { if (e.key === 'Enter' && (e.metaKey || e.ctrlKey)) { e.preventDefault(); saveSheet() } })
  wrap.addEventListener('submit', (e) => { e.preventDefault(); saveSheet() })
  wrap.addEventListener('pointerdown', (e) => { if (e.target === wrap) closeSheet() })
  wrap.addEventListener('click', (e) => {
    const b = e.target.closest('[data-xs]'); if (!b) return
    const k = b.dataset.xs
    if (k === 'close') closeSheet()
    else if (k === 'color') { SH.color = b.dataset.v; wrap.querySelectorAll('[data-xs=color]').forEach((x) => { const on = x.dataset.v === SH.color; x.classList.toggle('on', on); x.setAttribute('aria-checked', on) }); wrap.querySelector('.xi-paper').style.background = ideaBg(SH.color); X.render() }
    else if (k === 'done') { SH.done = !SH.done; b.classList.toggle('w', SH.done); b.classList.toggle('m', !SH.done); b.setAttribute('aria-checked', SH.done); b.innerHTML = `${X.I('habits', 15)}${SH.done ? 'Done' : 'Mark done'}` }
    else if (k === 'del') { if (!SH.arm) { SH.arm = true; b.classList.add('arm'); b.innerHTML = `${X.I('trash', 15)}Tap again to delete`; return } const id = SH.id; closeSheet(); C().op('delete_idea', { id }).then((r) => { if (r.ok) X.toast('Idea deleted') }) }
  })
  setTimeout(() => t.focus(), 30)
  X.render()
}
function closeSheet(quiet) {
  if (D.owner && /^idea:/.test(D.owner)) dcancel()
  const el = document.getElementById('xiSheet'); if (el) el.remove()
  const had = !!SH; SH = null
  if (had && !quiet) X.render()
}
async function saveSheet() {
  const wrap = document.getElementById('xiSheet'); if (!wrap || !SH) return
  const title = wrap.querySelector('#xiT').value, body = wrap.querySelector('#xiN').value
  if (!title.trim()) { wrap.querySelector('#xiT').focus(); return }
  if (D.owner && /^idea:/.test(D.owner)) dstop()
  const s = SH, err = wrap.querySelector('.xi-err')
  const btn = wrap.querySelector('.xi-save'); btn.disabled = true
  let r
  if (s.mode === 'new') {
    const before = new Set(ideasAll().map((c) => c.id))
    r = await C().op('add_idea', { title: title.trim(), body: body.trim(), color: s.color })
    if (r.ok) {
      const made = ideasAll().find((c) => !before.has(c.id))
      if (made) await C().op('edit_idea', { id: made.id, x: Math.round(s.x), y: Math.round(s.y) })
    }
  } else {
    const c = ideasAll().find((x) => x.id === s.id)
    if (!c) r = { ok: false, text: 'This idea is no longer there' }
    else {
      const p = {}
      if (title.trim() !== c.title) p.new_title = title.trim()
      if (body.trim() !== String(c.body || '')) p.body = body.trim()
      if (s.color !== c.color) p.color = s.color
      if (s.done !== !!c.doneAt) p.done = s.done
      r = Object.keys(p).length ? await C().op('edit_idea', { id: s.id, ...p }) : { ok: true }
    }
  }
  if (!document.getElementById('xiSheet')) return
  if (r.ok) closeSheet()
  else { btn.disabled = false; err.hidden = false; err.textContent = r.text }
}

/* ======================================================================= actions */
function act(a, v) {
  const S = X.S
  const done = () => X.render()
  if (a === 'open') { const [id, w] = String(v).split('|'); closeFloat(); if (w === 'pane') { S.x_nts_pn = id } else S.x_nts_sel = id; S.x_nts_menu = null; S.x_nts_arm = null; done(); return }
  if (a === 'new') {
    const id = 'draft-' + Date.now().toString(36) + (draftN++)
    const fo = v === 'pane' ? null : (S.x_nts_fo && S.x_nts_fo !== 'all' ? S.x_nts_fo : null)
    const f = fo && foldersAll().find((x) => x.id === fo)
    PEND.set(id, { body: '', base: null, at: Date.now(), err: null, folder: fo, space: f ? f.space : 'personal' })
    S.x_nts_fresh = id
    if (v === 'pane') S.x_nts_pn = id; else { S.x_nts_sel = id; S.x_nts_q = ''; S.x_nts_tag = null }
    done()
    const t = document.getElementById(v === 'pane' ? 'ntTiP' : 'ntTi'); if (t) t.focus(); else setTimeout(() => document.getElementById(v === 'pane' ? 'ntTiP' : 'ntTi')?.focus(), 60)
    return
  }
  if (a === 'pback') { const id = S.x_nts_pn; S.x_nts_pn = null; S.x_nts_menu = null; if (id && PEND.has(real(id))) flush(real(id)); done(); return }
  if (a === 'folder') { S.x_nts_fo = v; done(); return }
  if (a === 'clear') { S.x_nts_q = ''; S.x_nts_tag = null; S.x_nts_tren = false; done(); return }
  if (a === 'tag') { S.x_nts_tag = S.x_nts_tag === v ? null : v; S.x_nts_tren = false; done(); return }
  if (a === 'tren') { S.x_nts_tren = true; done(); const i = document.getElementById('ntTRen'); if (i) { i.focus(); i.select() } return }
  if (a === 'hide') { pref.hideDone = !pref.hideDone; done(); return }
  if (a === 'pinfold') { pref.pinShut = !pref.pinShut; done(); return }
  if (a === 'present') { pref.present = !pref.present; S.x_nts_menu = null; done(); return }
  if (a === 'menu') { S.x_nts_menu = S.x_nts_menu === v ? null : v; S.x_nts_arm = null; done(); return }
  if (a === 'sort') { pref.sort = v; S.x_nts_menu = null; done(); return }
  if (a === 'fnew') { S.x_nts_fnew = true; done(); document.getElementById('ntFNew')?.focus(); return }
  if (a === 'fren') { S.x_nts_fren = v; S.x_nts_farm = null; done(); const i = document.getElementById('ntFRen'); if (i) { i.focus(); i.select() } return }
  if (a === 'fdel') {
    if (S.x_nts_farm !== v) { S.x_nts_farm = v; clearTimeout(act.ft); act.ft = setTimeout(() => { S.x_nts_farm = null; X.render() }, 3500); done(); return }
    S.x_nts_farm = null; if (S.x_nts_fo === v) S.x_nts_fo = 'all'
    C().op('delete_note_folder', { id: v }).then((r) => { if (r.ok) X.toast(r.text) }); return
  }
  if (a === 'retry' || a === 'keep') { const id = real(v), p = PEND.get(id); if (p) { if (a === 'keep') { const n = storedNote(id); if (n) p.base = String(n.body ?? '') } p.err = null; p.held = false; persist(); flush(id) } done(); return }
  if (a === 'both' || a === 'one') { C().op('settle_note', { id: real(v), keep: a === 'both' }, { server: true }).then(done); return }
  if (a === 'drop') { const id = real(v); PEND.delete(id); persist(); for (const k in MINE) if (MINE[k].id === id) delete MINE[k]; done(); return }
  if (a === 'done') {
    const id = real(v); S.x_nts_menu = null
    if (isDraft(id)) return
    const n = storedNote(id); if (!n) return
    C().op('set_note_done', { id, done: !n.done }).then((r) => { if (r.ok) X.toast(n.done ? 'Put back' : 'Marked done') }); return
  }
  if (a === 'del') {
    const id = real(v)
    if (S.x_nts_arm !== id) { S.x_nts_arm = id; clearTimeout(act.dt); act.dt = setTimeout(() => { S.x_nts_arm = null; X.render() }, 3500); done(); return }
    S.x_nts_arm = null; S.x_nts_menu = null
    if (isDraft(id)) { PEND.delete(id); persist(); if (S.x_nts_pn === id) S.x_nts_pn = null; done(); return }
    const n = storedNote(id), p = PEND.get(id), row = n ? { ...JSON.parse(JSON.stringify(n)), ...(p ? { body: p.body } : {}) } : null
    PEND.delete(id); persist(); clearTimeout(timers[id])
    if (S.x_nts_pn === id) S.x_nts_pn = null
    C().op('delete_note', { id }).then((r) => {
      if (!r.ok) return
      const nm = String((row && (row.title || row.body)) || 'the note').split('\n')[0].slice(0, 40)
      if (row && globalThis.__mcUndo) globalThis.__mcUndo(`Deleted "${nm}"`, () => C().op('restore_note', { note: row }).then((u) => { if (u.ok) X.toast('Put back') }))
      else X.toast('Note deleted')
    }); return
  }
  const cur = () => { const w = (S.x_nts_menu || '').endsWith('pane') ? 'pane' : 'page'; return real(w === 'pane' ? S.x_nts_pn : S.x_nts_sel) }
  if (a === 'pin' || a === 'color' || a === 'move' || a === 'task') {
    const id = cur(); S.x_nts_menu = null
    if (!id || isDraft(id)) { X.toast('Type something first, then the note is saved'); done(); return }
    const n = storedNote(id); if (!n) { done(); return }
    if (a === 'pin') C().op('edit_note', { id, pinned: !n.pinned })
    else if (a === 'color') C().op('edit_note', { id, color: v })
    else if (a === 'move') C().op('move_note', { id, folder_id: v }).then((r) => { if (r.ok) X.toast(r.text) })
    else {
      const title = (headOf(bodyOf(id)) || bodyOf(id)).replace(TAG_RE, '').trim().slice(0, 120)
      if (!title) { X.toast('The note needs a title first'); done(); return }
      C().op('add_task', { title, space: n.space === 'work' ? 'work' : 'personal', list: 'backlog' }).then((r) => { if (r.ok) { X.toast('On the to-do list'); X.go('plan') } })
    }
    done(); return
  }
  /* ideas */
  if (a === 'iadd') { newAtCenter(v); return }
  if (a === 'ilist') { if (v === 'pane') S.x_nts_ilp = !S.x_nts_ilp; else ls.set('mc-ideaboard-list', ls.get('mc-ideaboard-list', innerWidth >= 1500 ? '1' : '0') === '1' ? '0' : '1'); done(); return }
  if (a === 'itick') { const c = ideasAll().find((x) => x.id === v); if (c) C().op('edit_idea', { id: v, done: !c.doneAt }); return }
  if (a === 'ifly') { const [id, w] = String(v).split('|'); flyTo(w, id); return }
  if (a === 'zoom') {
    const [k, w] = String(v).split('|'), el = boardEl(w); if (!el) return
    const r = el.getBoundingClientRect(), cx = r.left + r.width / 2, cy = r.top + r.height / 2
    if (k === 'fit') fit(w)
    else if (k === 'one') zoomAt(w, cx, cy, 1 / view(w).z)
    else zoomAt(w, cx, cy, k === 'in' ? 1.2 : 1 / 1.2)
    return
  }
}

/* ======================================================================= events */
function wire() {
  const ED = '.nt-ed'
  document.addEventListener('input', (e) => {
    const t = e.target
    if (t.closest && t.closest(ED)) { const root = t.closest(ED); autoformat(root); emit(root); trackMenu(root); return }
    if (t.id === 'ntTi' || t.id === 'ntTiP') {
      const id = real(t.dataset.note), body = bodyOf(id)
      setBody(id, join(t.value.replace(/\n/g, ' '), restOf(body)))
      return
    }
    if (t.id === 'ntQ') { const pos = t.selectionStart; X.S.x_nts_q = t.value; X.render(); const n = document.getElementById('ntQ'); if (n && document.activeElement !== n) { n.focus(); try { n.setSelectionRange(pos, pos) } catch {} } return }
    if (t.id === 'ntPQ') { X.S.x_nts_pq = t.value; X.render(); return }
  })
  document.addEventListener('focusin', (e) => { if (e.target.classList && e.target.classList.contains('nt-ed')) { try { document.execCommand('defaultParagraphSeparator', false, 'p') } catch {} } if (e.target.id === 'ntQ' && !X.S.x_nts_sf) { X.S.x_nts_sf = true; X.render() } })
  document.addEventListener('focusout', (e) => {
    const t = e.target
    if (t.id === 'ntQ') setTimeout(() => { if (document.activeElement && document.activeElement.closest && document.activeElement.closest('.xn-tags')) return; X.S.x_nts_sf = false; X.render() }, 180)
    if (t.closest && t.closest(ED)) { emit(t.closest(ED)); const id = real(t.closest(ED).dataset.note); if (PEND.has(id)) schedule(id, 150); setTimeout(() => { if (slash && !document.activeElement?.closest?.('.xn-slash')) { slash.box.remove(); slash = null } }, 120) }
    if (t.id === 'ntTi' || t.id === 'ntTiP') { const id = real(t.dataset.note); if (PEND.has(id)) schedule(id, 150) }
  })
  document.addEventListener('submit', (e) => {
    const f = e.target.closest && e.target.closest('[data-xf]'); if (!f) return
    e.preventDefault(); e.stopImmediatePropagation()
    const val = (f.querySelector('input')?.value || '').trim(), S = X.S
    if (f.dataset.xf === 'new') { S.x_nts_fnew = false; X.render(); if (val) C().op('add_note_folder', { space: 'personal', name: val }).then((r) => { if (r.ok) X.toast(r.text) }) }
    else if (f.dataset.xf === 'ren') { const id = f.dataset.v; S.x_nts_fren = null; X.render(); const fo = foldersAll().find((x) => x.id === id); if (val && fo && val !== fo.name) C().op('rename_note_folder', { id, new_name: val }) }
    else if (f.dataset.xf === 'tag') renameTag(S.x_nts_tag, val)
  }, true)
  document.addEventListener('keydown', (e) => {
    const S = X.S, t = e.target
    /* the slash menu owns the arrows, Enter, Tab and Escape while it is open */
    if (slash && t.closest && t.closest(ED)) {
      const sh = slash.shown
      if (e.key === 'ArrowDown' || e.key === 'ArrowUp') { e.preventDefault(); slash.i = (slash.i + (e.key === 'ArrowDown' ? 1 : -1) + sh.length) % sh.length; slash.box.querySelectorAll('button').forEach((b, k) => b.setAttribute('aria-selected', k === slash.i)); return }
      if (e.key === 'Enter' || e.key === 'Tab') { e.preventDefault(); acceptSlash(sh[Math.min(slash.i, sh.length - 1)][0]); return }
      if (e.key === 'Escape') { e.preventDefault(); e.stopImmediatePropagation(); slash.box.remove(); slash = null; return }
    }
    if (t.closest && t.closest(ED)) {
      const root = t.closest(ED)
      if (e.key === 'Enter' && !e.shiftKey) {
        const block = lineAt(root), line = block?.textContent ?? ''
        const ask = slashArg(line, 'help'); if (block && ask) { e.preventDefault(); runHelp(root, block, ask); return }
        const want = slashArg(line, 'task'); if (block && want) { e.preventDefault(); makeTaskLine(root, block, want); return }
      }
      if (e.key === 'Tab') {
        const sel = getSelection(), from = sel && sel.focusNode, li = from ? (from.nodeType === 3 ? from.parentElement : from)?.closest('li') : null
        if (li) { e.preventDefault(); document.execCommand(e.shiftKey ? 'outdent' : 'indent'); emit(root) }
      }
      if (e.key === 'Escape') { e.stopImmediatePropagation(); root.blur(); return }
    }
    if ((t.id === 'ntTi' || t.id === 'ntTiP') && e.key === 'Enter') { e.preventDefault(); const ed = document.getElementById(t.id === 'ntTi' ? 'ntEd' : 'ntEdP'); if (ed) { ed.focus(); const sel = getSelection(), r = document.createRange(); r.setStart(ed, 0); r.collapse(true); sel.removeAllRanges(); sel.addRange(r) } return }
    if (e.key === '\\' && (e.metaKey || e.ctrlKey) && !e.altKey && !e.shiftKey && S.p === 'notes') { e.preventDefault(); pref.present = !pref.present; X.render(); return }
    if (e.key === 'Escape') {
      if (document.getElementById('xiSheet')) { e.preventDefault(); e.stopImmediatePropagation(); closeSheet(); return }
      if (tpick) { e.stopImmediatePropagation(); closeFloat(); return }
      if (carry) { e.stopImmediatePropagation(); carry = null; ghostOff(); X.render(); return }
      if (held) { e.stopImmediatePropagation(); held = null; X.render(); return }
      if (S.x_nts_menu || S.x_nts_fnew || S.x_nts_fren || S.x_nts_tren) { e.stopImmediatePropagation(); S.x_nts_menu = null; S.x_nts_fnew = false; S.x_nts_fren = null; S.x_nts_tren = false; X.render(); return }
    }
    /* Enter on a focused sticky opens it */
    if ((e.key === 'Enter' || e.key === ' ') && t.dataset && t.dataset.xst && !e.target.closest('input,textarea')) { e.preventDefault(); openSheet({ mode: 'edit', id: t.dataset.xst, w: t.dataset.w }) }
  }, true)
  /* toolbar: mousedown so the editor keeps its selection */
  document.addEventListener('mousedown', (e) => {
    const sl = e.target.closest && e.target.closest('.xn-slash [data-sl]')
    if (sl) { e.preventDefault(); acceptSlash(sl.dataset.sl); return }
    const tb = e.target.closest && e.target.closest('[data-ntt]')
    if (tb) { e.preventDefault(); runTool(tb.dataset.ntt, document.getElementById(tb.dataset.ed)); return }
    const mic = e.target.closest && e.target.closest('[data-mic]')
    if (mic) {
      e.preventDefault()
      const o = mic.dataset.mic
      if (o.startsWith('ed:')) { const root = document.getElementById(o.slice(3)); if (root) dictateNote(o, root) }
      else if (o.startsWith('idea:')) { const f = document.getElementById(o === 'idea:title' ? 'xiT' : 'xiN'); if (f) dtoggle(o, f.value, (text) => { if (f.isConnected) { f.value = text; f.dispatchEvent(new Event('input')) } }) }
      return
    }
    /* a checkbox in a checklist is clicked, not typed: a press in the item's left gutter */
    const li = e.target.closest && e.target.closest('.nt-ed li[data-done]')
    if (li && e.clientX - li.getBoundingClientRect().left <= 26) { e.preventDefault(); li.dataset.done = li.dataset.done === '1' ? '0' : '1'; emit(li.closest(ED)) }
    if (tpick && !e.target.closest('.xn-tpick')) closeFloat()
  }, true)
  document.addEventListener('click', (e) => {
    const a = e.target.closest && e.target.closest('.nt-ed a[href]')
    if (a && /^(https?:|mailto:|tel:)/i.test(a.href)) { const sel = getSelection(); if (!sel || sel.isCollapsed) { e.preventDefault(); open(a.href, '_blank', 'noopener,noreferrer') } return }
    const S = X.S
    if (S.x_nts_menu && !(e.target.closest && e.target.closest('.xn-mw'))) { S.x_nts_menu = null; X.render() }
    if (S.x_nts_fnew && !(e.target.closest && e.target.closest('[data-xf=new],[data-act=x_nts_fnew]'))) { S.x_nts_fnew = false; X.render() }
  }, true)
  document.addEventListener('keyup', (e) => { const r = e.target.closest && e.target.closest(ED); if (r && /^(Arrow|Home|End)/.test(e.key)) trackMenu(r) })
  document.addEventListener('mouseup', (e) => { const r = e.target.closest && e.target.closest(ED); if (r) setTimeout(() => trackMenu(r), 0) })

  /* ---- the ideas board: pan, drag a sticky, pad, carry, wheel ---- */
  document.addEventListener('pointerdown', (e) => {
    if (e.button !== 0) return
    const t = e.target
    const pad = t.closest && t.closest('[data-xpad]')
    if (pad) { e.preventDefault(); e.stopPropagation(); if (carry) { carry = null; ghostOff(); X.render(); return } held = null; tear = { color: pad.dataset.xpad, w: pad.dataset.w, px: e.clientX, py: e.clientY, moved: false }; return }
    if (carry) {
      const bd = t.closest && t.closest('.xib'), c = carry
      carry = null; ghostOff()
      if (bd && bd.dataset.xib === c.w && !t.closest('.bctl,.xil,.xil-open')) { e.preventDefault(); e.stopPropagation(); const p = toWorld(c.w, e.clientX, e.clientY); openSheet({ mode: 'new', w: c.w, x: p.x - IW / 2, y: p.y - 20, color: c.color }); return }
      X.render(); return
    }
    const st = t.closest && t.closest('.xst[data-xst]')
    if (st) { const c = ideasAll().find((x) => x.id === st.dataset.xst); if (!c) return; e.stopPropagation(); held = { id: c.id, w: st.dataset.w, px: e.clientX, py: e.clientY, ox: c.x || 0, oy: c.y || 0, lx: c.x || 0, ly: c.y || 0, moved: false, el: st }; return }
    const bd = t.closest && t.closest('.xib')
    if (bd && (t === bd || t.classList.contains('bwrap') || t.classList.contains('bempty'))) { const w = bd.dataset.xib; cancelAnimationFrame(flight[w]); const v = view(w); panS = { w, px: e.clientX, py: e.clientY, vx: v.x, vy: v.y }; bd.classList.add('pan') }
  }, true)
  document.addEventListener('pointermove', (e) => {
    if (tear) { if (!tear.moved && Math.hypot(e.clientX - tear.px, e.clientY - tear.py) < 4) return; tear.moved = true; ghostAt(tear.color, tear.w, e.clientX, e.clientY); return }
    if (carry) { ghostAt(carry.color, carry.w, e.clientX, e.clientY); return }
    if (held) {
      if (!held.moved && Math.hypot(e.clientX - held.px, e.clientY - held.py) < 4) return
      if (!held.moved) { held.moved = true; const el = document.querySelector(`.xst[data-xst="${CSS.escape(held.id)}"][data-w="${held.w}"]`); if (el) { held.el = el; el.classList.add('lift'); el.style.setProperty('--r', '0deg') } }
      const z = view(held.w).z
      held.lx = held.ox + (e.clientX - held.px) / z; held.ly = held.oy + (e.clientY - held.py) / z
      if (held.el && held.el.isConnected) { held.el.style.left = held.lx + 'px'; held.el.style.top = held.ly + 'px' }
      return
    }
    if (panS) { const v = view(panS.w); VIEW[panS.w] = { ...v, x: panS.vx + e.clientX - panS.px, y: panS.vy + e.clientY - panS.py }; applyView(panS.w) }
  }, { passive: true })
  const up = (e, lost) => {
    if (tear) {
      const s = tear; tear = null
      if (!s.moved) { if (lost) return; carry = { color: s.color, w: s.w }; ghostAt(s.color, s.w, e.clientX, e.clientY); X.render(); return }
      ghostOff()
      const bd = boardEl(s.w); if (!bd || lost) return
      const r = bd.getBoundingClientRect(), inside = e.clientX >= r.left && e.clientX <= r.right && e.clientY >= r.top && e.clientY <= r.bottom
      const on = document.elementFromPoint(e.clientX, e.clientY)?.closest('.bctl,.xil,.xil-open')
      if (!inside || on) return
      const p = toWorld(s.w, e.clientX, e.clientY); openSheet({ mode: 'new', w: s.w, x: p.x - IW / 2, y: p.y - 20, color: s.color }); return
    }
    if (held) {
      const h = held; held = null
      if (h.moved) { const id = h.id; C().op('edit_idea', { id, x: Math.round(h.lx), y: Math.round(h.ly) }).then(() => X.render()); X.render() }
      else if (!lost) openSheet({ mode: 'edit', id: h.id, w: h.w })
      return
    }
    if (panS) { const w = panS.w; panS = null; boardEl(w)?.classList.remove('pan'); saveView(w) }
  }
  document.addEventListener('pointerup', (e) => up(e, false))
  document.addEventListener('pointercancel', (e) => up(e, true))
  document.addEventListener('dblclick', (e) => {
    const bd = e.target.closest && e.target.closest('.xib'); if (!bd || e.target.closest('.xst,.bctl,.xil,.xil-open')) return
    const w = bd.dataset.xib, p = toWorld(w, e.clientX, e.clientY)
    openSheet({ mode: 'new', w, x: p.x - IW / 2, y: p.y - 24, color: 'amber' })
  })
  document.addEventListener('wheel', (e) => {
    const bd = e.target.closest && e.target.closest('.xib'); if (!bd || e.target.closest('.xil')) return
    e.preventDefault()
    const w = bd.dataset.xib
    if (e.ctrlKey || e.metaKey) zoomAt(w, e.clientX, e.clientY, Math.exp(-e.deltaY * 0.01))
    else { cancelAnimationFrame(flight[w]); const v = view(w); VIEW[w] = { ...v, x: v.x - e.deltaX, y: v.y - e.deltaY }; applyView(w); saveView(w) }
  }, { passive: false })
  addEventListener('beforeunload', (e) => { if ([...PEND.values()].some((p) => p.body.trim() && !p.held)) { for (const id of PEND.keys()) flush(id); e.preventDefault(); e.returnValue = '' } })
}
let tear = null
function ghostAt(color, w, cx, cy) {
  if (!ghost) { ghost = document.createElement('div'); ghost.className = 'xi-ghost'; document.body.appendChild(ghost) }
  const z = view(w).z
  ghost.style.background = ideaBg(color); ghost.style.width = IW * z + 'px'; ghost.style.height = IH * z + 'px'
  ghost.style.left = (cx - (IW * z) / 2) + 'px'; ghost.style.top = (cy - 20 * z) + 'px'
}
function ghostOff() { if (ghost) { ghost.remove(); ghost = null } }

/* rename a #tag in every note: one replace_note per note that has it (src/store/notes.ts renameNoteTag) */
async function renameTag(from, to) {
  const S = X.S
  const clean = String(to || '').replace(/^#/, '').replace(/[^\p{L}\d_/-]/gu, '')
  S.x_nts_tren = false
  if (!from || !clean) { X.render(); return }
  const e2 = from.replace(/^#/, '').replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
  const re = new RegExp(`#${e2}(?![\\p{L}\\d_/-])`, 'giu')
  const hits = notesAll().filter((n) => !n.draft && n.body.search(re) >= 0).map((n) => n.id)
  let ok = 0, bad = 0
  for (const id of hits) {
    re.lastIndex = 0
    const body = bodyOf(id), next = body.replace(re, `#${clean}`)
    if (next === body) continue
    if (PEND.has(id)) { setBody(id, next); ok++; continue }
    const r = await C().op('replace_note', { id, body: next }, { server: true })
    if (r.ok) ok++; else bad++
  }
  S.x_nts_tag = `#${clean.toLowerCase()}`
  X.toast(bad ? `Renamed in ${ok} notes, ${bad} not saved` : `Renamed in ${ok} ${ok === 1 ? 'note' : 'notes'}`)
  X.render()
}

/* ======================================================================= demo rows */
function seed(b) {
  const day = 864e5, now = Date.now(), dk = (ms) => new Intl.DateTimeFormat('sv-SE', { timeZone: 'Europe/Prague' }).format(new Date(ms))
  b.noteFolders = b.noteFolders || []
  if (!b.noteFolders.some((f) => f.id === 'nf-xn-projects')) b.noteFolders.push({ id: 'nf-xn-projects', space: 'personal', name: 'Projects', parentId: 'nf-space-personal', order: 0 }, { id: 'nf-xn-home', space: 'personal', name: 'Home', parentId: 'nf-space-personal', order: 1 })
  b.notes = b.notes || []
  if (!b.notes.some((n) => /^note-xn-/.test(n.id))) {
    const mk = (id, body, ago, extra = {}) => ({ id: 'note-xn-' + id, space: 'personal', folderId: 'nf-space-personal', title: headOf(body), body, color: 'amber', when: dk(now - ago * day - day), updatedAt: now - ago * day, hist: [], dev: 'demo', ...extra })
    b.notes.push(
      mk('week', 'Weekly review\nWhat went well this week\n- Finished the course draft\n- [x] Send the invoice\n- [ ] Book the venue for March\n\n**Next week:** fewer meetings, one long focus block a day. #planning', 0, { pinned: true, folderId: 'nf-xn-projects' }),
      mk('course', 'Course outline\n## Session one\nOpen with the three wins from last time.\n- Live demo of the booking flow\n- Questions at the end, not during\n\n| Part | Minutes |\n| --- | --- |\n| Intro | 10 |\n| Demo | 25 |\n\nSlides: https://example.com/slides #course #planning', 0.2, { folderId: 'nf-xn-projects' }),
      mk('gifts', 'Gift shortlist\n- A good chef knife\n- Concert tickets for two\n- [ ] Ask about sizes #shopping', 1),
      mk('reading', 'Reading list\n> Read less, keep more.\n- Deep Work\n- The Mom Test\n- Shape Up #books', 4, { folderId: 'nf-xn-home' }),
      mk('flat', 'Flat repairs\n- [ ] Kitchen tap drips\n- [ ] Replace the hall bulb\nCall the landlord on Monday. #home', 12, { folderId: 'nf-xn-home' }),
      mk('trip', 'Spring trip ideas\nMountains or the coast, three days, no flights. #travel', 40),
      mk('old', 'Old checklist\nEverything here is finished.', 60, { done: now - 50 * day }),
    )
  }
  b.ideaBoard = b.ideaBoard || []
  if (!b.ideaBoard.some((c) => /^idea-xn-/.test(c.id))) {
    const mk = (id, title, body, color, x, y, ago, extra = {}) => ({ id: 'idea-xn-' + id, title, body, color, x, y, createdAt: now - ago * day, updatedAt: now - ago * day, ...extra })
    b.ideaBoard.push(
      mk('reel', 'A short video series on one tool a week', 'Five minutes each, screen recorded, no editing beyond cuts.', 'amber', 40, 40, 9),
      mk('audit', 'Ten minute website check for friends', 'A simple list of what to fix first.', 'coral', 280, 40, 7),
      mk('routine', 'Morning routine as one tap on the phone', '', 'green', 520, 40, 5),
      mk('referral', 'Ask happy clients for a referral after launch', 'Send it a week after the site goes live.', 'blue', 40, 240, 3),
      mk('garden', 'Balcony herb garden', 'Basil, mint, chives.', 'clay', 280, 240, 2),
      mk('lang', 'Learn twenty words a week', '', 'amber', 520, 240, 20, { doneAt: now - 2 * day }),
    )
  }
}

/* ======================================================================= init */
export function init(ctx) {
  X = ctx
  Object.assign(ctx.P, {
    list: '<path d="M9 6h11M9 12h11M9 18h11"/><circle cx="4.5" cy="6" r=".6"/><circle cx="4.5" cy="12" r=".6"/><circle cx="4.5" cy="18" r=".6"/>',
    checklist: '<path d="M3.5 6.5l1.6 1.6L8 5.2M3.5 12.5l1.6 1.6L8 11.2M3.5 18.5l1.6 1.6L8 17.2M11 6.5h9.5M11 12.5h9.5M11 18.5h9.5"/>',
    quote: '<path d="M6 8.5h4v4c0 2.6-1.3 4.3-3.6 5M14 8.5h4v4c0 2.6-1.3 4.3-3.6 5"/>',
    divider: '<path d="M3.5 12h17M8 6.5h8M8 17.5h8"/>',
    table: '<rect x="3.5" y="4.5" width="17" height="15" rx="2.5"/><path d="M3.5 9.5h17M3.5 14.5h17M9.5 9.5v10M14.5 9.5v10"/>',
    rowadd: '<rect x="3.5" y="3.5" width="17" height="10" rx="2.5"/><path d="M3.5 8.5h17M12 16v5M9.5 18.5h5"/>',
    coladd: '<rect x="3.5" y="3.5" width="10" height="17" rx="2.5"/><path d="M8.5 3.5v17M16 12h5M18.5 9.5v5"/>',
    clearf: '<path d="M6 5.5h12M12.5 5.5L9.5 18.5M4.5 19.5l15-15"/>',
    mic: '<rect x="9" y="3.5" width="6" height="11" rx="3"/><path d="M5.5 11.5a6.5 6.5 0 0 0 13 0M12 18v3"/>',
    pin: '<path d="M9 4h6l-1 5 3 3v2H7v-2l3-3-1-5zM12 14v6"/>',
    pencil: '<path d="M4 20h4L19 9l-4-4L4 16v4zM13.5 6.5l4 4"/>',
    folder: '<path d="M3.5 7.5a2 2 0 0 1 2-2h4l2 2h7a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2h-13a2 2 0 0 1-2-2z"/>',
    chk: '<path d="M5 12.5l4.2 4.2L19 7"/>',
  })
  document.head.insertAdjacentHTML('beforeend', '<link rel="stylesheet" href="nts.css?v=231952x">')
  wire()
  const hook = () => { const c = X.core; if (!c) { setTimeout(hook, 150); return } c.seed(seed); c.onReady(() => X.render()) }
  hook()
  if (/[?&]mctest/.test(location.search)) window.__nts = { PEND, ALIAS, mdToHtml, htmlToMd, flush, view: VIEW }
  return {
    pages: {
      notes: { title: 'Notes', render: tNotes, slot: slotNotes },
      ideas: { title: 'Ideas', render: tIdeas, slot: slotIdeas },
    },
    pane(id) { if (id === 'notes') return paneNotes(); if (id === 'ideas') return paneIdeas(); return null },
    act,
  }
}
