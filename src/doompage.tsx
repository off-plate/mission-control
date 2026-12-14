/* Doomscrolling news (2026-12-14): the text digest of what his Instagram Reels feed shows, so he never scrolls it
   himself. The /doomscrolling-news skill scrolls in Chrome, reads and summarises, and files the result as a note in
   the folder "Doomscrolling news" (parse.ts has the format). This page only reads those notes. Sits next to MyMind
   and reuses its chip, card and empty-state parts. */
import { useMemo, useState } from 'react'
import { useStore } from './store'
import { Band, Select } from './ui'
import { DOOM_FOLDER, parseDigest, type Digest } from './doom/parse'

const when = (at: number) => new Date(at).toLocaleString('en-GB', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' })

export function DoomPage() {
  const { notes, noteFolders } = useStore()
  const digests = useMemo<Digest[]>(() => {
    const ids = new Set(noteFolders.filter((f) => f.name.trim().toLowerCase() === DOOM_FOLDER.toLowerCase()).map((f) => f.id))
    return notes.filter((n) => ids.has(n.folderId)).sort((a, b) => b.updatedAt - a.updatedAt).map(parseDigest)
  }, [notes, noteFolders])
  const [pick, setPick] = useState<string | null>(null)
  const [cat, setCat] = useState<string>('all')
  const cur = digests.find((d) => d.id === pick) ?? digests[0]
  const sections = cur ? cur.sections.filter((s) => cat === 'all' || s.name === cat) : []
  const total = cur ? cur.sections.reduce((n, s) => n + s.items.length, 0) : 0

  return (
    <div className="page mm-page dn-page">
      <Band
        title="Doomscrolling news"
        metrics={cur ? [{ v: String(cur.kept ?? total), k: 'worth knowing' }, ...(cur.skipped !== null ? [{ v: String(cur.skipped), k: 'skipped' }] : [])] : undefined}
        actions={digests.length > 1 && cur ? (
          <Select className="mm-sort" ariaLabel="Digest" value={cur.id} onChange={(v) => { setPick(v); setCat('all') }}
            options={digests.map((d) => ({ value: d.id, label: when(d.at) }))} />
        ) : undefined}
      />
      {!cur && <div className="mm-empty">No digest yet. Run /doomscrolling-news in Claude Code and it appears here.</div>}
      {cur && total === 0 && <div className="mm-empty">The latest run found nothing worth your time.</div>}
      {cur && total > 0 && (
        <>
          <div className="mm-chips" role="group" aria-label="Category">
            <button className={`mm-chip${cat === 'all' ? ' is-on' : ''}`} aria-pressed={cat === 'all'} onClick={() => setCat('all')}>All</button>
            {cur.sections.map((s) => (
              <button key={s.name} className={`mm-chip${cat === s.name ? ' is-on' : ''}`} aria-pressed={cat === s.name} onClick={() => setCat(s.name)}>{s.name}</button>
            ))}
          </div>
          {sections.map((s) => (
            <section key={s.name} className="dn-sec">
              {cat === 'all' && <h2 className="dn-h">{s.name}<span className="mm-n">{s.items.length}</span></h2>}
              <div className="dn-grid">
                {s.items.map((it, i) => {
                  const body = (
                    <div className="mm-tx">
                      <div className="mm-tt">{it.title}</div>
                      {it.summary && <p className="dn-sum">{it.summary}</p>}
                      <div className="mm-mt">{it.author}{it.author && it.url ? ' / ' : ''}{it.url ? 'Open' : ''}</div>
                    </div>
                  )
                  return it.url
                    ? <a key={i} className="mm-card dn-card" href={it.url} target="_blank" rel="noopener noreferrer">{body}</a>
                    : <div key={i} className="mm-card dn-card">{body}</div>
                })}
              </div>
            </section>
          ))}
        </>
      )}
    </div>
  )
}
