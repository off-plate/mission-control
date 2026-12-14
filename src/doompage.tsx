/* Doomscrolling news (2026-12-14): the text digest of what his Instagram Reels feed shows, so he never scrolls it
   himself. The /doomscrolling-news skill scrolls in Chrome, reads and summarises, and files the result as a note in
   the folder "Doomscrolling news" (parse.ts has the format). This page only reads those notes.
   Look: an editorial bento (his pick, Dribbble "Article News Website Concept"): a lead story, a grid of cards and a
   side panel with the shares of this run. Switching a topic fades out what no longer fits and slides the rest into
   the gap (FLIP), on every switch. Every card can be saved to MyMind. */
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { useStore } from './store'
import { Band, Select } from './ui'
import * as Icon from './icons'
import { useCompassAccount } from './billspage'
import { saveLinkToMyMind, unsaveLinkFromMyMind } from './supabase'
import { DOOM_FOLDER, parseDigest, type Digest } from './doom/parse'

const when = (at: number) => new Date(at).toLocaleString('en-GB', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' })
const SAVED_KEY = 'doom-saved-v1'
const readSaved = (): Set<string> => { try { return new Set(JSON.parse(localStorage.getItem(SAVED_KEY) || '[]')) } catch { return new Set() } }
const EASE = 'cubic-bezier(.23,1,.32,1)'
const TONES = ['', ' is-b', ' is-c']

/** The longest word of a title gets the marker, like the reference's highlighted headline word. */
function Title({ text }: { text: string }) {
  const words = text.split(' ')
  let best = -1, len = 4
  words.forEach((w, i) => { const l = w.replace(/[^\p{L}\p{N}]/gu, '').length; if (l > len) { len = l; best = i } })
  if (best < 0) return <>{text}</>
  return <>{words.slice(0, best).join(' ')}{best ? ' ' : ''}<mark>{words[best]}</mark>{best < words.length - 1 ? ' ' : ''}{words.slice(best + 1).join(' ')}</>
}

const TILE_TONES = ['is-1', 'is-2', 'is-3', 'is-4']

export function DoomPage() {
  const { notes, noteFolders } = useStore()
  const signedIn = useCompassAccount()
  const digests = useMemo<Digest[]>(() => {
    const ids = new Set(noteFolders.filter((f) => f.name.trim().toLowerCase() === DOOM_FOLDER.toLowerCase()).map((f) => f.id))
    return notes.filter((n) => ids.has(n.folderId)).sort((a, b) => b.updatedAt - a.updatedAt).map(parseDigest)
  }, [notes, noteFolders])
  const [pick, setPick] = useState<string | null>(null)
  const [cat, setCat] = useState('all')
  const [saved, setSaved] = useState<Set<string>>(readSaved)
  const [busy, setBusy] = useState<string | null>(null)
  const [err, setErr] = useState<string | null>(null)
  const cur = digests.find((d) => d.id === pick) ?? digests[0]
  const items = useMemo(() => (cur ? cur.sections.flatMap((s) => s.items.map((it) => ({ ...it, cat: s.name }))) : []), [cur])
  const feed = useRef<HTMLDivElement>(null)
  const anims = useRef<Animation[]>([])
  const reduce = typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches

  /* Which cards are shown, and which one leads: set on the elements themselves so the move can be measured. */
  const layout = (c: string) => {
    const els = [...(feed.current?.querySelectorAll<HTMLElement>('.dn-card') ?? [])]
    let n = 0
    els.forEach((el) => {
      const on = c === 'all' || el.dataset.cat === c
      el.hidden = !on
      el.classList.toggle('is-lead', on && n === 0)
      if (on) n++
    })
    return els.filter((el) => !el.hidden)
  }
  useLayoutEffect(() => { layout('all'); setCat('all') }, [cur?.id, items.length]) // eslint-disable-line react-hooks/exhaustive-deps

  const choose = (c: string) => {
    if (c === cat) return
    setCat(c)
    anims.current.forEach((a) => a.finish()); anims.current = []
    const els = [...(feed.current?.querySelectorAll<HTMLElement>('.dn-card') ?? [])]
    const first = new Map(els.filter((el) => !el.hidden).map((el) => [el, el.getBoundingClientRect()]))
    const leaving = [...first.keys()].filter((el) => !(c === 'all' || el.dataset.cat === c))
    if (reduce) { layout(c); return }
    const outs = leaving.map((el) => el.animate([{ opacity: 1, transform: 'scale(1)' }, { opacity: 0, transform: 'scale(.94)' }], { duration: 150, easing: EASE, fill: 'forwards' }))
    Promise.all(outs.map((a) => a.finished.catch(() => null))).then(() => {
      const list = layout(c)
      outs.forEach((a) => a.cancel())
      const next: Animation[] = []
      list.forEach((el, i) => {
        const f = first.get(el)
        if (!f) { next.push(el.animate([{ opacity: 0, transform: 'translateY(14px) scale(.96)' }, { opacity: 1, transform: 'none' }], { duration: 300, delay: Math.min(i, 8) * 30, easing: EASE, fill: 'backwards' })); return }
        const l = el.getBoundingClientRect()
        const dx = f.left - l.left, dy = f.top - l.top
        const resized = Math.abs(f.width - l.width) > 2 || Math.abs(f.height - l.height) > 2
        if (resized) next.push(el.animate([{ opacity: 0, transform: `translate(${dx * 0.4}px,${dy * 0.4}px) scale(.97)` }, { opacity: 1, transform: 'none' }], { duration: 300, easing: EASE }))
        else if (dx || dy) next.push(el.animate([{ transform: `translate(${dx}px,${dy}px)` }, { transform: 'none' }], { duration: 300, easing: EASE }))
      })
      anims.current = next
    })
  }
  useEffect(() => () => anims.current.forEach((a) => a.cancel()), [])

  const save = async (it: { url: string; title: string; summary: string; author: string }) => {
    const url = it.url
    if (!url || busy) return
    setBusy(url); setErr(null)
    const was = saved.has(url)
    try {
      if (was) await unsaveLinkFromMyMind(url)
      else await saveLinkToMyMind({ url, title: it.title, description: [it.author, it.summary].filter(Boolean).join('. '), via: 'Doomscrolling news' })
    } catch (e) {
      setBusy(null); setErr(e instanceof Error ? e.message : 'Could not save'); return
    }
    setBusy(null)
    const next = new Set(saved)
    if (was) next.delete(url); else next.add(url)
    setSaved(next); localStorage.setItem(SAVED_KEY, JSON.stringify([...next]))
  }

  const cats = cur ? cur.sections.map((s) => ({ name: s.name, n: s.items.length })) : []
  /* The side panel is this run's own mix, not a stored profile, so it cannot go stale. */
  const shares = cats.map((c) => ({ ...c, pct: Math.round((c.n / (items.length || 1)) * 100) })).sort((a, b) => b.n - a.n).slice(0, 4)

  return (
    <div className="page dn-page">
      <Band
        title="Doomscrolling news"
        actions={digests.length > 1 && cur ? (
          <Select className="mm-sort" ariaLabel="Digest" value={cur.id} onChange={(v) => { setPick(v); setCat('all') }}
            options={digests.map((d) => ({ value: d.id, label: when(d.at) }))} />
        ) : undefined}
      />
      {!cur && <div className="mm-empty">No digest yet. Run /doomscrolling-news in Claude Code and it appears here.</div>}
      {cur && items.length === 0 && <div className="mm-empty">The latest run found nothing worth your time.</div>}
      {cur && items.length > 0 && (
        <>
          <div className="dn-sw" role="group" aria-label="Topic">
            <button className="dn-chip" aria-pressed={cat === 'all'} onClick={() => choose('all')}>All<span>{items.length}</span></button>
            {cats.map((c) => (
              <button key={c.name} className="dn-chip" aria-pressed={cat === c.name} onClick={() => choose(c.name)}>{c.name}<span>{c.n}</span></button>
            ))}
          </div>
          {err && <div className="dn-err" role="status">{err}</div>}
          <div className="dn-main">
            <div className="dn-feed" ref={feed}>
              {items.map((it, i) => {
                const on = !!it.url && saved.has(it.url)
                return (
                  <article key={`${cur.id}-${i}`} className={`dn-card${TONES[i % 3]}`} data-cat={it.cat}>
                    {it.image && <div className="dn-thumb" aria-hidden="true"><img src={it.image} alt="" loading="lazy" referrerPolicy="no-referrer" onError={(e) => { (e.currentTarget.parentElement as HTMLElement).hidden = true }} /></div>}
                    <div className="dn-meta">{it.author || it.cat}<em>{it.cat}</em></div>
                    <h3><Title text={it.title} /></h3>
                    {it.summary && <p>{it.summary}</p>}
                    <div className="dn-foot">
                      <span className="dn-tag">Lead story</span>
                      <div className="dn-acts">
                        <button type="button" className={`dn-ib${on ? ' is-on' : ''}`} aria-label={on ? 'Remove from MyMind' : 'Save to MyMind'} aria-pressed={on} title={signedIn ? undefined : 'Sign in on the MyMind page to save'} disabled={!it.url || !signedIn || busy === it.url} onClick={() => save(it)}><Icon.DockBookmark /></button>
                        {it.url && <a className="dn-ib is-go" href={it.url} target="_blank" rel="noopener noreferrer" aria-label="Open reel"><Icon.ExternalLink /></a>}
                      </div>
                    </div>
                  </article>
                )
              })}
            </div>
            <aside className="dn-side">
              <section className="dn-panel">
                <h4>Your algorithm</h4>
                <p className="dn-hint">The mix of this run, by topic.</p>
                <div className="dn-tiles">
                  {shares.map((s, i) => (
                    <button key={s.name} type="button" className={`dn-tile ${TILE_TONES[i]}`} aria-pressed={cat === s.name} onClick={() => choose(cat === s.name ? 'all' : s.name)}>
                      <span className="dn-v">{s.pct}<small>%</small></span>
                      <span className="dn-l">{s.name}</span>
                      <span className="dn-bar"><i style={{ transform: `scaleX(${Math.min(1, s.pct / 100)})` }} /></span>
                    </button>
                  ))}
                </div>
              </section>
            </aside>
          </div>
        </>
      )}
    </div>
  )
}
