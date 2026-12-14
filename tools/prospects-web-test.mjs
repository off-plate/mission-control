/* The web app's storage layer with prospects in their own table (src/supabase.ts), against the kit's fake PostgREST.
   Run from a path without spaces: node tools/prospects-web-test.mjs */
import assert from 'assert/strict'
import { build } from 'esbuild'
import { fakeDb, clone } from './mcp-test-kit.mjs'
import { fileURLToPath } from 'node:url'
import { dirname, join } from 'node:path'

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..')
globalThis.localStorage = { getItem: () => null, setItem() {}, removeItem() {} }
globalThis.location = { hash: '', pathname: '/', search: '' }
let DB
const fakeClient = { from: (t) => DB.from(t), auth: { getSession: async () => ({ data: { session: { user: { id: 'u1', email: 'a@b.c' } } } }), onAuthStateChange: () => ({ data: { subscription: { unsubscribe() {} } } }) } }
globalThis.__fakeClient = fakeClient
const out = await build({
  entryPoints: [join(ROOT, 'src/supabase.ts')], bundle: true, write: false, format: 'esm', platform: 'node', logLevel: 'silent',
  plugins: [{ name: 'fake', setup(b) {
    b.onResolve({ filter: /^@supabase\/supabase-js$/ }, () => ({ path: 'sb', namespace: 'fake' }))
    b.onResolve({ filter: /^\.\/config$/ }, () => ({ path: 'cfg', namespace: 'fake' }))
    b.onLoad({ filter: /^sb$/, namespace: 'fake' }, () => ({ contents: 'export const createClient = () => globalThis.__fakeClient' }))
    b.onLoad({ filter: /^cfg$/, namespace: 'fake' }, () => ({ contents: 'export const SUPABASE_URL="x",SUPABASE_ANON_KEY="y",SUPABASE_ENABLED=true,NO_REMOTE=false' }))
  } }],
})
const S = await import(`data:text/javascript;base64,${Buffer.from(out.outputFiles[0].text).toString('base64')}`)

const P = (id, o = {}) => ({ id, name: id, stage: 'Audited', touches: [{ day: '2026-12-01', b: 1, a: 2 }], updatedAt: 1000, ...o })
const main = { schema: 'x', savedAt: 1, tasks: [], ideas: [], goals: [], projects: [] }
DB = fakeDb({ mc_state: [{ id: 'u1', owner: 'u1', data: clone(main), updated_at: '2026-12-14T10:00:00.000Z' }],
  mc_prospects: ['a', 'b', 'c'].map((id) => ({ id, owner: 'u1', data: P(id), updated_at: '2026-12-01T00:00:00.000Z' })) })
DB.noHeadCache = true
const ok = (n) => console.log('PASS ' + n)

let head = await S.loadRemoteHead()
assert.equal(head.ok, true); const st = JSON.parse(head.json)
assert.deepEqual(st.prospects.map((p) => p.id).sort(), ['a', 'b', 'c']); assert.match(head.stamp, /^2026-12-14T10:00:00.000Z\|/); ok('load joins the table into prospects, stamp covers both')

// unchanged save writes no prospect rows (jsonb key order must not look like a change)
DB.tables.mc_prospects.forEach((r) => { r.data = Object.fromEntries(Object.entries(r.data).reverse()) })
head = await S.loadRemoteHead()
const before = DB.calls.inserts
let res = await S.saveRemoteState(head.json)
assert.equal(res.ok, true, JSON.stringify(res)); assert.equal(DB.calls.inserts, before, 'no prospect upserts for an unchanged state')
assert.ok(!('prospects' in DB.tables.mc_state[0].data), 'main row carries no prospects'); ok('unchanged save: main row only, no prospect writes, key order ignored')

// edit one + add one
const s2 = JSON.parse((await S.loadRemoteHead()).json); s2.prospects.find((p) => p.id === 'b').stage = 'Contacted'; s2.prospects.push(P('d', { updatedAt: 2000 }))
res = await S.saveRemoteState(JSON.stringify(s2)); assert.equal(res.ok, true, JSON.stringify(res))
assert.equal(DB.tables.mc_prospects.length, 4); assert.equal(DB.tables.mc_prospects.find((r) => r.id === 'b').data.stage, 'Contacted')
assert.equal(DB.tables.mc_prospects.find((r) => r.id === 'a').updated_at, '2026-12-01T00:00:00.000Z', 'untouched row not rewritten'); ok('edit + add write only those rows')

// removing one prospect is a delete; removing many at once is refused
const s3 = JSON.parse((await S.loadRemoteHead()).json); s3.prospects = s3.prospects.filter((p) => p.id !== 'd'); s3.graveyard = [{ k: 'prospects:d', at: Date.now() }] // a delete in the app buries the key, which is what the merge honours
res = await S.saveRemoteState(JSON.stringify(s3)); assert.equal(res.ok, true, JSON.stringify(res)); assert.ok(!DB.tables.mc_prospects.some((r) => r.id === 'd')); ok('one removed prospect is deleted')
const s4 = JSON.parse((await S.loadRemoteHead()).json); s4.prospects = []
res = await S.saveRemoteState(JSON.stringify(s4)); assert.equal(DB.tables.mc_prospects.length, 3, 'an emptied copy cannot wipe the table (the merge keeps the other side)'); ok('a save with prospects missing does not wipe the table')

// another device changed a prospect: the stamp differs, so a save falls to the full read and keeps their change
DB.tables.mc_prospects.find((r) => r.id === 'c').data = P('c', { stage: 'Won', updatedAt: 3000 }); DB.tables.mc_prospects.find((r) => r.id === 'c').updated_at = '2026-12-14T11:00:00.000Z'
const stale = JSON.parse((await S.loadRemoteHead()).json); stale.prospects.find((p) => p.id === 'c').stage = 'Audited'; stale.prospects.find((p) => p.id === 'c').updatedAt = 1000
res = await S.saveRemoteState(JSON.stringify(stale)); assert.equal(res.ok, true, JSON.stringify(res))
assert.equal(DB.tables.mc_prospects.find((r) => r.id === 'c').data.stage, 'Won', 'newer remote row survives a stale save'); ok('a stale device does not undo another device\'s newer prospect edit')
console.log('prospects web: all checks passed')
