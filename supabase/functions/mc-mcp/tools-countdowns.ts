/* Countdowns area: Habits & Goals > Countdowns. Ports of src/store/countdowns.ts via ops-countdowns.ts. */
import * as C from './ops-countdowns.ts'
import type { Reg } from './reg.ts'

export function register(r: Reg): void {
  const { z, read, write, ann, s } = r
  const { ref } = s
  const hex = z.string().describe('Hex colour like #5BF26A. Omit for the terminal green.')

  r.tool('list_countdowns', {
    title: 'List countdowns', description: 'Everything he is counting down to (Habits & Goals > Countdowns): title, start and target day, days left and percent (the share of start-to-target that has gone, what the card\'s bar shows). Sorted by target day.',
    inputSchema: z.object({}), annotations: ann.RO,
  }, () => read(C.listCountdowns))
  r.tool('add_countdown', {
    title: 'Add a countdown', description: 'New countdown card. target is the day it lands (YYYY-MM-DD, must be after start). start is the day he began counting (default today); it sets where the bar starts, so for something he has been waiting on already, pass the real start day. Refuses a second countdown with the same title.',
    inputSchema: z.object({ title: z.string().max(60), target: s.date, start: s.date.optional(), color: hex.optional(), space: s.space.optional() }), annotations: ann.W,
  }, (i) => write((b) => C.addCountdown(b, i)))
  r.tool('edit_countdown', {
    title: 'Edit a countdown', description: 'Change a countdown (id or title words): title, start, target, color (empty string clears to green), space (empty string clears). Only passed fields change; the result must still have target after start.',
    inputSchema: z.object({ ...ref, new_title: z.string().max(60).optional(), start: s.date.optional(), target: s.date.optional(), color: z.string().optional(), space: z.string().optional() }), annotations: ann.WI,
  }, ({ id, title, new_title, ...p }) => write((b) => C.editCountdown(b, { id, title }, { title: new_title, ...p })))
  r.tool('delete_countdown', {
    title: 'Delete a countdown', description: 'Delete a countdown for good (it is buried so no device brings it back). Confirm first unless asked.',
    inputSchema: z.object(ref), annotations: ann.D,
  }, (i) => write((b) => C.deleteCountdown(b, i)))
}
