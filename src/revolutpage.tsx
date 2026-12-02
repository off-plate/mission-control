/* REVOLUT, rebuilt 2026-12-02 as a finance dashboard after the Dribbble "Dashboard Design for Personal
   Finance Management" reference he sent. Five tabs: Financial health (the dashboard), Cost analysis,
   Debt tracker, Cut costs, Transactions.

   This file is only the shell: it loads once (revolut/data.ts), picks the period, and hands numbers to
   the tabs in src/revolut/. The maths is src/revolutinsights.ts. Data arrives over his session from
   mc_revolut_* (read only, filled by /revolut-sync) and Compass; with ?noremote&revolutdemo it runs on
   invented rows so it can be checked without his account. Colour: `.fh` in revolut.css, local lime and
   orange, light only. No subtitles. */
import { useMemo, useState } from 'react'
import { Segmented } from './ui'
import { analyse } from './revolutinsights'
import { useRevolutData } from './revolut/data'
import { HealthTab, type TabId } from './revolut/health'
import { CostTab } from './revolut/costs'
import { DebtTab } from './revolut/debts'
import { CutsTab } from './revolut/cuts'
import { TxTab } from './revolut/txtab'
import { Card, Empty } from './revolut/parts'
import './revolut.css'

const PERIODS = [{ id: '30', label: '30 days' }, { id: '90', label: '3 months' }, { id: '182', label: '6 months' }, { id: '365', label: '12 months' }] as const
type PeriodId = (typeof PERIODS)[number]['id']
const TABS: { id: TabId; label: string }[] = [
  { id: 'health', label: 'Financial health' }, { id: 'costs', label: 'Cost analysis' }, { id: 'debt', label: 'Debt tracker' },
  { id: 'cuts', label: 'Cut costs' }, { id: 'tx', label: 'Transactions' },
]
const when = (iso: string) => new Date(iso).toLocaleString('en-GB', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' })

export function RevolutPage() {
  const d = useRevolutData()
  const [tab, setTab] = useState<TabId>('health')
  const [period, setPeriod] = useState<PeriodId>('30')
  const days = Number(period)
  const a = useMemo(() => (d.rows ? analyse(d.rows, d.asOf, days) : null), [d.rows, d.asOf, days])

  if (d.me === false) return <div className="fh"><Empty>Sign in to see Revolut.</Empty></div>

  const usesPeriod = tab === 'health' || tab === 'costs' || tab === 'cuts'
  return (
    <div className="fh">
      <div className="fh-top">
        <h1 className="fh-title">Revolut</h1>
        <span className={`fh-sync${d.stale ? ' is-stale' : ''}`}>
          {d.sync ? `Synced ${when(d.sync.synced_at)}, data to ${d.sync.range_to ? new Date(d.sync.range_to + 'T00:00:00').toLocaleDateString('en-GB', { day: 'numeric', month: 'short' }) : 'n/a'}` : d.rows ? 'Demo data' : 'Not synced yet. Run /revolut-sync.'}
        </span>
      </div>
      <div className="fh-bar">
        <Segmented label="Section" value={tab} onPick={setTab} options={TABS} />
        {usesPeriod && <Segmented size="sm" label="Period" value={period} onPick={setPeriod} options={PERIODS.map((p) => ({ id: p.id, label: p.label }))} />}
      </div>
      {d.err && <p className="fh-err" role="alert">{d.err}</p>}

      {tab === 'tx' ? <TxTab demoRows={d.rows} />
        : tab === 'debt' ? <DebtTab debts={d.debts} />
        : !a ? <Card><Empty>Loading</Empty></Card>
        : tab === 'health' ? <HealthTab a={a} months={a.months} pockets={d.pockets} total={d.total} debts={d.debts} go={setTab} />
        : tab === 'costs' ? <CostTab a={a} days={days} />
        : <CutsTab cuts={a.cuts} days={days} recurring={a.recurring} />}
    </div>
  )
}
