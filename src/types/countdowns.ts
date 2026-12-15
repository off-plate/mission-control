/* COUNTDOWNS (2026-12-15, his ask): a thing he is counting down to, shown in Habits & Goals as a
   terminal-style card ("LOADING 78%, 75 DAYS"). Dates are plain YYYY-MM-DD days, so a card never
   shifts with the time zone. The bar is the share of the stretch from `start` to `target` that has
   gone, which is why a countdown needs a start as well as a target. */
import type { SpaceId } from './core'

export interface Countdown {
  id: string
  /** His own words: "I'll buy AMG GT". */
  title: string
  /** The day it lands, YYYY-MM-DD. */
  target: string
  /** The day he began counting, YYYY-MM-DD. Never after `target`. */
  start: string
  /** Optional accent for the card; the terminal green when absent. */
  color?: string
  space?: SpaceId
  createdAt: number
  updatedAt: number
}
