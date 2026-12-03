import { useEffect, useRef } from 'react'
import type { PageId } from '../types'

/* The page row. Plan's hover list of folders is gone (his instruction, 2026-12-03: no folders,
   tags stay), so every tab is a plain button. */
export function PageNav({
  tabs, page, setPage, onMouseEnter,
}: {
  tabs: { id: PageId; label: string }[]
  page: PageId
  setPage: (p: PageId) => void
  onMouseEnter?: () => void
}) {
  const activeRef = useRef<HTMLButtonElement>(null)
  useEffect(() => {
    activeRef.current?.scrollIntoView({ inline: 'center', block: 'nearest' })
  }, [page])

  return (
    <nav className="nav" aria-label="Pages" onMouseEnter={onMouseEnter}>
      {tabs.map((t) => (
        <button
          key={t.id}
          ref={page === t.id ? activeRef : undefined}
          className="nav-tab"
          aria-current={page === t.id ? 'page' : undefined}
          onClick={() => setPage(t.id)}
        >
          {t.label}
        </button>
      ))}
    </nav>
  )
}
