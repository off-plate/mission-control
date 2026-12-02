/* Every statement row, searchable. Reads the database page by page; in demo mode it filters the invented rows. */
import { useCallback, useEffect, useState } from 'react'
import { dbClient } from '../supabase'
import { Segmented } from '../ui'
import type { Row } from '../revolutinsights'
import { isDemo } from './data'
import { czk as czkExact } from '../revolutinsights'
import { Card } from './parts'

interface Tx { id: string; product: string; type: string; started: string; description: string; amount: number; state: string; balance: number | null; category: string; internal: boolean }
const PAGE = 300
const POCKETS = ['Current', 'Savings', 'Deposit']
type Scope = 'real' | 'all'

const fromRow = (r: Row, i: number): Tx => ({ id: String(i), product: r.product, type: '', started: r.started, description: r.description, amount: r.amount, state: r.state, balance: r.balance, category: r.category, internal: r.internal })

export function TxTab({ demoRows }: { demoRows: Row[] | null }) {
  const [rows, setRows] = useState<Tx[]>([])
  const [more, setMore] = useState(true)
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState('')
  const [scope, setScope] = useState<Scope>('real')
  const [pocket, setPocket] = useState<'all' | string>('all')
  const [q, setQ] = useState('')

  const fetchRows = useCallback(async (from: number, replace: boolean) => {
    const term = q.trim().replace(/[%,()]/g, ' ')
    if (isDemo()) {
      const all = (demoRows ?? []).map(fromRow).reverse()
        .filter((t) => (scope === 'all' || !t.internal) && (pocket === 'all' || t.product === pocket) && (!term || (t.description + t.category).toLowerCase().includes(term.toLowerCase())))
      setRows(all.slice(0, from + PAGE)); setMore(all.length > from + PAGE)
      return
    }
    const c = dbClient()
    if (!c) return
    setBusy(true)
    let query = c.from('mc_revolut_tx')
      .select('id, product, type, started, description, amount, state, balance, category, internal')
      .order('started', { ascending: false }).order('seq', { ascending: false }).range(from, from + PAGE - 1)
    if (scope === 'real') query = query.eq('internal', false)
    if (pocket !== 'all') query = query.eq('product', pocket)
    if (term) query = query.or(`description.ilike.%${term}%,category.ilike.%${term}%`)
    const { data, error } = await query
    setBusy(false)
    if (error) { setErr(error.message); return }
    const got = (data ?? []) as Tx[]
    setRows((prev) => (replace ? got : [...prev, ...got]))
    setMore(got.length === PAGE)
  }, [scope, pocket, q, demoRows])

  useEffect(() => {
    const t = window.setTimeout(() => { void fetchRows(0, true) }, q ? 250 : 0)
    return () => window.clearTimeout(t)
  }, [fetchRows, q])

  return (
    <Card>
      <div className="fh-txbar">
        <label className="fh-search"><input type="search" value={q} placeholder="Search description or category" aria-label="Search transactions" onChange={(e) => setQ(e.target.value)} /></label>
        <Segmented size="sm" label="Pocket" value={pocket} onPick={setPocket} options={[{ id: 'all', label: 'All' }, ...POCKETS.map((p) => ({ id: p, label: p }))]} />
        <Segmented size="sm" label="Scope" value={scope} onPick={setScope} options={[{ id: 'real', label: 'Income and spending' }, { id: 'all', label: 'With pocket moves' }]} />
      </div>
      {err && <p className="fh-err" role="alert">{err}</p>}
      <div className="fh-scroll" tabIndex={0} aria-label="Transactions">
        <table className="fh-table">
          <thead><tr><th>Date</th><th>Description</th><th>Category</th><th>Pocket</th><th className="r">Amount</th><th className="r">Balance</th></tr></thead>
          <tbody>
            {rows.map((t) => (
              <tr key={t.id} className={t.state !== 'COMPLETED' ? 'is-odd' : undefined}>
                <td className="fh-dim fh-nowrap">{t.started.slice(0, 16).replace('T', ' ')}</td>
                <td>{t.description}{t.state === 'PENDING' && <em className="fh-pending">Pending</em>}{(t.state === 'REVERTED' || t.state === 'DECLINED') && <em className="fh-dim">{t.state.toLowerCase()}</em>}</td>
                <td className="fh-dim">{t.internal ? 'own pockets' : t.category}</td>
                <td className="fh-dim">{t.product}</td>
                <td className={`r fh-nowrap${t.amount > 0 && !t.internal ? ' is-in' : ''}`}>{czkExact(t.amount, true)}</td>
                <td className="r fh-dim fh-nowrap">{t.balance === null ? '' : czkExact(t.balance)}</td>
              </tr>
            ))}
            {!rows.length && !busy && <tr><td colSpan={6} className="fh-dim">{q ? 'Nothing matches.' : 'No transactions yet.'}</td></tr>}
          </tbody>
        </table>
        {more && rows.length > 0 && <div className="fh-more"><button type="button" className="btn btn-ghost" disabled={busy} onClick={() => void fetchRows(rows.length, false)}>{busy ? 'Loading' : 'Load more'}</button></div>}
      </div>
    </Card>
  )
}
