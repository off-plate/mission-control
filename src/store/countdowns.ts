/* COUNTDOWNS on Habits & Goals. Deleting buries the row like every other
   deletion, so a device that has not heard about it yet cannot merge it back. */
import { useState } from 'react'
import { rowKey } from '../sync-merge'
import type { Countdown } from '../types'
import { newId } from './shared'

export type CountdownInput = Pick<Countdown, 'title' | 'target' | 'start'> & Partial<Pick<Countdown, 'color' | 'space'>>
type CountdownPatch = Partial<Pick<Countdown, 'title' | 'target' | 'start' | 'color' | 'space'>>

export interface CountdownsSlice {
  countdowns: Countdown[]
  setCountdowns: (next: Countdown[]) => void
  addCountdown: (c: CountdownInput) => string
  updateCountdown: (id: string, patch: CountdownPatch) => void
  deleteCountdown: (id: string) => void
}

export function useCountdownsSlice(
  persisted: { countdowns?: Countdown[] } | null,
  deps: { armUndo: (label: string, restore: () => void) => void; bury: (...keys: string[]) => void; digUp: (...keys: string[]) => void },
): CountdownsSlice {
  const { armUndo, bury, digUp } = deps
  const [countdowns, setCountdowns] = useState<Countdown[]>(persisted?.countdowns ?? [])

  const addCountdown = (c: CountdownInput): string => {
    const id = newId('countdown')
    const now = Date.now()
    setCountdowns((prev) => [...prev, { id, ...c, title: c.title.trim(), createdAt: now, updatedAt: now }])
    return id
  }

  const updateCountdown = (id: string, patch: CountdownPatch): void =>
    setCountdowns((prev) => prev.map((c) => (c.id === id ? { ...c, ...patch, updatedAt: Date.now() } : c)))

  const deleteCountdown = (id: string): void => {
    const before = countdowns
    setCountdowns((prev) => prev.filter((c) => c.id !== id))
    bury(rowKey('countdowns', { id }))
    armUndo('Countdown removed', () => { setCountdowns(before); digUp(rowKey('countdowns', { id })) })
  }

  return { countdowns, setCountdowns, addCountdown, updateCountdown, deleteCountdown }
}
