/* Prospects in their own table (2026-12-14): once mc_prospects holds rows, commit() joins them into the blob
   for every operation and writes back only the rows that changed, and the main row never carries them.
   `node tools/mcp-prospects-split-test.mjs` (run from a path without spaces) */
import assert from 'assert/strict'
import { loadKit, fixture, clone } from './mcp-test-kit.mjs'

const K = await loadKit({ modules: ['ops-people.ts', 'tools-people.ts'], extra: [] })
const { M, stateDb, fakeServer } = K
const prospect = (id, name, o = {}) => ({ id, name, source: 'found', stage: 'Ready to contact', people: [], touches: [], createdAt: 1000, updatedAt: 1000, ...o })
const P = [prospect('prospect-1', 'Pekárna Svoboda', { domain: 'pekarna.cz' }), prospect('prospect-2', 'Kavárna Kočičí', { stage: 'Contacted' }), prospect('prospect-3', 'Old Lane Co')]
const b = fixture(); b.people = []; b.personBonds = []; b.personContacts = []
const db = stateDb(clone(b))
db.tables.mc_prospects = P.map((p) => ({ id: p.id, owner: 'u1', data: clone(p), updated_at: '2026-12-01T00:00:00.000Z' }))
const srv = fakeServer(K, M.tools_people.register, db)
const main = () => db.tables.mc_state[0].data
const rows = () => db.tables.mc_prospects

let r = await srv.call('get_prospect', { prospect: 'Kavárna' })
assert.equal(r.isError, false, r.text); console.log('PASS reads join the table into the blob')

r = await srv.call('edit_prospect', { prospect: 'Kavárna', stage: 'Meeting planned' })
assert.equal(r.isError, false, r.text)
assert.equal(rows().find((x) => x.id === 'prospect-2').data.stage, 'Meeting planned', 'edited row written to the table')
assert.equal(rows().find((x) => x.id === 'prospect-1').updated_at, '2026-12-01T00:00:00.000Z', 'untouched rows are not rewritten')
assert.ok(!('prospects' in main()), 'main row has no prospects'); console.log('PASS edit writes one prospect row, not the blob')

r = await srv.call('add_prospect', { name: 'New Biz', source: 'met' })
assert.equal(r.isError, false, r.text)
assert.equal(rows().length, 4); assert.ok(rows().some((x) => x.data.name === 'New Biz')); assert.ok(!('prospects' in main())); console.log('PASS add inserts a row')

r = await srv.call('delete_prospect', { prospect: 'Old Lane' })
assert.equal(r.isError, false, r.text)
assert.ok(!rows().some((x) => x.id === 'prospect-3'), 'deleted row removed from the table'); assert.equal(rows().length, 3); console.log('PASS delete removes the row')
console.log('prospects split: all checks passed')
