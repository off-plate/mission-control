/* Countdowns area (Habits & Goals > Countdowns): list / add / edit / delete through the real registration path,
   real zod, real commit() and the app's real merge engine. Also asserts the server's copy of the maths equals
   src/countdowns/calc.ts, so the two cannot drift.
   ZOD_PATH=... node tools/mcp-countdowns-test.mjs   (run from a path without spaces) */
import assert from 'assert/strict'
import { loadKit } from './mcp-test-kit.mjs'

const K = await loadKit({
  modules: ['tools-countdowns.ts', 'ops-countdowns.ts', 'tools-core.ts'],
  extra: ["export * as appCalc from './src/countdowns/calc.ts'"],
})
const { M, fixture, stateDb, fakeServer, refuses, clone } = K
const C = M.ops_countdowns

/* ---------- surface ---------- */
{
  const srv = fakeServer(K, M.tools_countdowns.register, stateDb(fixture()))
  assert.deepEqual(srv.names().sort(), ['add_countdown', 'delete_countdown', 'edit_countdown', 'list_countdowns'])
  for (const n of srv.names()) { const c = srv.tools[n].cfg; assert.ok(c.title && c.description && c.inputSchema && c.annotations, n); assert.match(n, /^[a-z]+(_[a-z0-9]+)+$/) }
  assert.deepEqual(srv.names().filter((n) => srv.tools[n].cfg.annotations.readOnlyHint), ['list_countdowns'])
  assert.deepEqual(srv.names().filter((n) => srv.tools[n].cfg.annotations.destructiveHint), ['delete_countdown'])
}

/* ---------- the maths equals the app's ---------- */
{
  const days = ['2026-02-14', '2026-03-24', '2026-06-26', '2026-12-15', '2026-12-31', '2027-01-01', '2027-02-28', '2027-09-10', '2028-02-29']
  for (const a of days) for (const b of days) {
    assert.equal(C.daysBetween(a, b), M.appCalc.daysBetween(a, b), `daysBetween ${a} ${b}`)
    for (const t of days) assert.equal(C.percent(a, b, t), M.appCalc.percent(a, b, t), `percent ${a} ${b} ${t}`)
    assert.equal(C.daysLeft(b, a), M.appCalc.daysLeft(b, a))
  }
  // the four seeded countdowns, read on 2026-12-15 (AMG GT lands 28 Jun, Verů as in the phone screenshot; Debt free runs on the goal's own period, Baby in: to 1 Sep)
  const T = '2026-12-15'
  const seeds = [['2026-03-24', '2027-06-28', 58, 195], ['2026-03-20', '2027-09-10', 50, 269], ['2026-08-15', '2027-02-14', 67, 61], ['2026-06-26', '2027-09-01', 40, 260]]
  for (const [s, t, pct, left] of seeds) { assert.equal(M.appCalc.percent(s, t, T), pct, `${t} percent`); assert.equal(M.appCalc.daysLeft(t, T), left, `${t} days left`) }
  assert.equal(M.appCalc.leftWords('2026-12-16', T), '1 DAY'); assert.equal(M.appCalc.leftWords(T, T), 'TODAY'); assert.equal(M.appCalc.leftWords('2026-12-14', T), 'PASSED'); assert.equal(M.appCalc.leftWords('2027-02-28', T), '75 DAYS')
  assert.equal(M.appCalc.litSegments(78, 20), 16); assert.equal(M.appCalc.litSegments(0, 20), 0); assert.equal(M.appCalc.litSegments(100, 20), 20)
  assert.equal(M.appCalc.isDay('2026-02-30'), false); assert.equal(M.appCalc.isDay('2026-02-28'), true)
}

/* ---------- ops ---------- */
{
  const b = fixture()
  const a = C.addCountdown(b, { title: "  I'll buy AMG GT ", target: '2027-02-28', start: '2026-03-24' })
  const row = b.countdowns[0]
  assert.deepEqual([row.title, row.target, row.start, row.id === a.id, typeof row.createdAt, row.updatedAt >= row.createdAt], ["I'll buy AMG GT", '2027-02-28', '2026-03-24', true, 'number', true])
  assert.match(a.text, /New countdown/)
  C.addCountdown(b, { title: 'Debt free', target: '2026-12-31', start: '2026-02-14', color: '#5bf26a' })
  assert.equal(b.countdowns[1].color, '#5BF26A')
  const l = C.listCountdowns(b)
  assert.equal(l.count, 2); assert.deepEqual(l.countdowns.map((c) => c.title), ['Debt free', "I'll buy AMG GT"], 'sorted by target day')
  assert.ok(Number.isInteger(l.countdowns[0].percent) && l.countdowns[0].percent >= 0 && l.countdowns[0].percent <= 100)
  assert.equal(l.countdowns[0].days_left, Math.max(0, M.appCalc.daysBetween(l.today, '2026-12-31')))
  // default start = today
  C.addCountdown(b, { title: 'Soon', target: M.appCalc.addDays(l.today, 10) })
  assert.equal(b.countdowns[2].start, l.today)
  // edit by title words, only passed fields change, result validated
  const before = clone(b.countdowns[0])
  C.editCountdown(b, { title: 'amg' }, { target: '2027-03-01' })
  assert.deepEqual([b.countdowns[0].title, b.countdowns[0].start, b.countdowns[0].target], [before.title, before.start, '2027-03-01'])
  assert.ok(b.countdowns[0].updatedAt >= before.updatedAt)
  C.editCountdown(b, { id: b.countdowns[0].id }, { color: '#112233' }); assert.equal(b.countdowns[0].color, '#112233')
  C.editCountdown(b, { id: b.countdowns[0].id }, { color: '' }); assert.equal('color' in b.countdowns[0], false)
  C.editCountdown(b, { id: b.countdowns[0].id }, { title: 'Buy the AMG' }); assert.equal(b.countdowns[0].title, 'Buy the AMG')
  // refusals
  refuses(() => C.addCountdown(b, { title: ' ', target: '2027-01-01' }), /needs a title/)
  refuses(() => C.addCountdown(b, { title: 'x'.repeat(61), target: '2027-01-01' }), /at most 60/)
  refuses(() => C.addCountdown(b, { title: 'debt FREE', target: '2027-01-01' }), /already a countdown/)
  refuses(() => C.addCountdown(b, { title: 'Bad', target: '2026-02-30', start: '2026-01-01' }), /real day/)
  refuses(() => C.addCountdown(b, { title: 'Bad', target: '2026-03-01', start: '2026-03-01' }), /must come after/)
  refuses(() => C.addCountdown(b, { title: 'Bad', target: '2026-03-01', start: '2026-04-01' }), /must come after/)
  refuses(() => C.addCountdown(b, { title: 'Bad', target: '2027-03-01', start: '2026-04-01', color: 'green' }), /hex colour/)
  refuses(() => C.addCountdown(b, { title: 'Bad', target: '2027-03-01', start: '2026-04-01', space: 'moon' }), /personal or work/)
  refuses(() => C.editCountdown(b, { id: b.countdowns[0].id }, {}), /Nothing to change/)
  refuses(() => C.editCountdown(b, { id: b.countdowns[0].id }, { start: '2028-01-01' }), /must come after/)
  refuses(() => C.editCountdown(b, { id: b.countdowns[0].id }, { title: 'debt free' }), /already a countdown/)
  refuses(() => C.editCountdown(b, { id: 'nope' }, { title: 'a' }), /No countdown has the id/)
  refuses(() => C.editCountdown(b, { title: 'zzz' }, { title: 'a' }), /No countdown matches/)
  C.addCountdown(b, { title: 'Debt free later', target: '2027-06-01', start: '2026-06-01' })
  refuses(() => C.editCountdown(b, { title: 'free' }, { color: '#000000' }), /matches 2 countdowns|Pass the id/)
  // delete: one row, buried
  const gone = b.countdowns.find((c) => c.title === 'Soon').id
  const n = b.countdowns.length
  C.deleteCountdown(b, { id: gone })
  assert.equal(b.countdowns.length, n - 1); assert.ok(b.graveyard.some((t) => t.k === `countdowns:${gone}`))
  refuses(() => C.deleteCountdown(b, { id: gone }), /No countdown has the id/)
}

/* ---------- through the server: zod, commit(), safety stop, browse, overview ---------- */
{
  const db = stateDb(fixture())
  const srv = fakeServer(K, [M.tools_core.register, M.tools_countdowns.register], db)
  const add = await srv.call('add_countdown', { title: 'Baby in:', target: '2027-01-01', start: '2026-06-26' }); assert.equal(add.isError, false, add.text)
  assert.equal((await srv.call('add_countdown', { title: 'baby in:', target: '2027-01-01', start: '2026-06-26' })).isError, true)
  const lst = await srv.call('list_countdowns'); assert.equal(lst.json.count, 1); assert.equal(lst.json.countdowns[0].title, 'Baby in:')
  const id = lst.json.countdowns[0].id
  assert.match((await srv.call('edit_countdown', { id, new_title: 'Baby in', color: '#5BF26A' })).text, /Updated countdown "Baby in"/)
  assert.equal(db.tables.mc_state[0].data.countdowns[0].color, '#5BF26A')
  assert.equal((await srv.call('edit_countdown', { id, target: '2026-01-01' })).isError, true)
  const br = await srv.call('browse', { collection: 'countdowns' }); assert.equal(br.json.count, 1)
  assert.equal((await srv.call('get_overview')).json.counts.countdowns, 1)
  if (K.zodReal) {
    await assert.rejects(() => srv.call('add_countdown', { title: 'x' }), /target|Invalid|expected|required/i)
    await assert.rejects(() => srv.call('add_countdown', { title: 'x', target: 5 }), /Invalid|expected|string/i)
  }
  assert.match((await srv.call('delete_countdown', { title: 'baby' })).text, /Deleted countdown/)
  assert.equal(db.tables.mc_state[0].data.countdowns.length, 0)
  assert.equal((await srv.call('delete_countdown', { title: 'baby' })).isError, true)
}

/* ---------- a stale device cannot bring a deleted countdown back; an edit made last wins ---------- */
{
  const app = { ...fixture(), savedAt: 1000, countdowns: [
    { id: 'cd-old', title: 'Old', target: '2027-05-01', start: '2026-05-01', createdAt: 1, updatedAt: 1 },
    { id: 'cd-keep', title: 'Keep', target: '2027-05-01', start: '2026-05-01', createdAt: 1, updatedAt: 1 },
  ] }
  const db = stateDb(clone(app))
  const srv = fakeServer(K, M.tools_countdowns.register, db)
  await srv.call('delete_countdown', { id: 'cd-old' })
  await srv.call('add_countdown', { title: 'Fresh', target: '2027-08-01', start: '2026-08-01' })
  await srv.call('edit_countdown', { id: 'cd-keep', target: '2027-06-01' })
  const stale = { ...app, savedAt: 500 }
  const merged = JSON.parse(M.mergeStates(JSON.stringify(stale), JSON.stringify(db.tables.mc_state[0].data)))
  assert.equal(merged.countdowns.some((c) => c.id === 'cd-old'), false, 'deleted countdown stays deleted')
  assert.ok(merged.countdowns.some((c) => c.title === 'Fresh'))
  assert.equal(merged.countdowns.find((c) => c.id === 'cd-keep').target, '2027-06-01', 'the newer edit wins over the stale copy')
  assert.equal(M.appRowKey('countdowns', { id: 'x' }), 'countdowns:x')
}

console.log(`MCP countdowns area: all checks passed (${K.zodReal ? 'schemas validated with zod' : 'schemas NOT validated'}).`)
