/* Doomscrolling news (2026-12-14): the digest the /doomscrolling-news skill writes is an ordinary markdown note
   in the Notes folder "Doomscrolling news", so it syncs and reads like any note and needs no table of its own.
   Format, one line per item, fields split by " | ":

     Doomscrolling news, 2026-12-14 09:12
     Scanned: 30 | Kept: 7 | Skipped: 23

     ## AI and tools
     - **Title** | @author | One or two sentences of what it says | https://www.instagram.com/reels/XXXX/ | https://thumbnail-link (optional)

   Anything that does not fit is ignored, never thrown, so a half-written note still shows what it can. */
import type { Note } from '../types'

export interface DigestItem { title: string; author: string; summary: string; url: string; image: string }
export interface DigestSection { name: string; items: DigestItem[] }
export interface Digest { id: string; title: string; at: number; scanned: number | null; kept: number | null; skipped: number | null; sections: DigestSection[] }

export const DOOM_FOLDER = 'Doomscrolling news'

/** Only real web links become links. A note body is text from a model, not trusted markup. */
const safeUrl = (u: string) => (/^https?:\/\/[^\s]+$/i.test(u.trim()) ? u.trim() : '')
const stat = (line: string, key: string) => {
  const m = line.match(new RegExp(`${key}:\\s*(\\d+)`, 'i'))
  return m ? Number(m[1]) : null
}

export function parseDigest(note: Pick<Note, 'id' | 'body' | 'updatedAt'>): Digest {
  const lines = note.body.split('\n')
  const out: Digest = { id: note.id, title: (lines[0] || '').replace(/^#+\s*/, '').trim(), at: note.updatedAt, scanned: null, kept: null, skipped: null, sections: [] }
  let cur: DigestSection | null = null
  for (const raw of lines.slice(1)) {
    const line = raw.trim()
    if (!line) continue
    if (/^scanned:/i.test(line)) { out.scanned = stat(line, 'scanned'); out.kept = stat(line, 'kept'); out.skipped = stat(line, 'skipped'); continue }
    const h = line.match(/^##\s+(.+)$/)
    if (h) { cur = { name: h[1].trim(), items: [] }; out.sections.push(cur); continue }
    const it = line.match(/^[-*]\s+(.+)$/)
    if (!it || !cur) continue
    const parts = it[1].split(' | ').map((s) => s.trim())
    if (parts.length < 2) continue
    const title = parts[0].replace(/^\*\*(.+)\*\*$/, '$1')
    /* The last field is the link slot when it starts like a URL (any scheme). Unsafe ones are consumed and dropped,
       so they never leak into the summary text. */
    const isUrlish = (x: string | undefined) => !!x && /^[a-z][a-z0-9+.-]*:/i.test(x)
    /* Optional fifth field: a thumbnail link, after the reel link. Up to two trailing URL-like fields are consumed. */
    let end = parts.length
    const tail: string[] = []
    while (tail.length < 2 && end > 2 && isUrlish(parts[end - 1])) { tail.unshift(parts[end - 1]); end-- }
    const url = tail[0] ? safeUrl(tail[0]) : ''
    /* No thumbnail field: Instagram serves a reel's cover at a fixed address built from its code, no signature. */
    const code = url.match(/^https?:\/\/(?:www\.)?instagram\.com\/(?:reels?|p)\/([\w-]+)/i)?.[1]
    const image = tail[1] ? safeUrl(tail[1]) : code ? `https://www.instagram.com/p/${code}/media/?size=l` : ''
    const mid = parts.slice(1, end)
    const author = mid[0]?.startsWith('@') ? mid.shift()! : ''
    cur.items.push({ title, author, summary: mid.join(' | '), url, image })
  }
  out.sections = out.sections.filter((s) => s.items.length)
  if (out.kept === null) out.kept = out.sections.reduce((n, s) => n + s.items.length, 0)
  return out
}
