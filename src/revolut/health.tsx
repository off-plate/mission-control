/* Financial health, the first tab: the reference's dashboard, rebuilt on his own numbers. */
import { czk, keptRate, type Insights, type Month } from '../revolutinsights'
import { Gauge, MonthChart, ShareBar } from './charts'
import { CategoryLegend, FrequentList, TopList } from './costs'
import { TipCard } from './cuts'
import { DebtCard } from './debts'
import type { DebtBoard, Pocket } from './data'
import { Card, Empty, Stat } from './parts'

export type TabId = 'health' | 'costs' | 'debt' | 'cuts' | 'tx'

export function HealthTab({ a, months, pockets, total, debts, go }: { a: Insights; months: Month[]; pockets: Pocket[]; total: number; debts: DebtBoard | null; go: (t: TabId) => void }) {
  const kept = keptRate(a.cur)
  const saved = a.cur.income - a.cur.spending
  return (
    <div className="fh-dash">
      <div className="fh-main">
        <Card className="fh-balance">
          <div className="fh-balance-l">
            <header><span className="fh-label">Total balance</span><div className="fh-big">{czk(total)}</div>
              <ul className="fh-key" aria-hidden="true"><li><i className="fh-dot-lime" />Income</li><li><i className="fh-dot-orange" />Spending</li></ul></header>
            <MonthChart months={months} />
          </div>
          <div className="fh-balance-r">
            <Stat label="Total income" value={czk(a.cur.income)} delta={{ cur: a.cur.income, prev: a.prev.income, goodWhen: 'up' }} />
            <Stat label="Total spending" value={czk(a.cur.spending)} delta={{ cur: a.cur.spending, prev: a.prev.spending, goodWhen: 'down' }} />
            <Stat label="Saved" value={czk(saved, true)} tone={saved < 0 ? 'alert' : undefined} />
          </div>
        </Card>

        <TipCard cuts={a.cuts} onOpen={() => go('cuts')} />

        <div className="fh-grid3">
          <Card title="Cost analysis" action={<button type="button" className="fh-btn" onClick={() => go('costs')}>Open</button>}>
            {a.cats.length === 0 ? <Empty>No spending in this period.</Empty> : (
              <>
                <div className="fh-big">{czk(a.cur.spending)}</div>
                <ShareBar cats={a.cats} total={a.cur.spending} />
                <CategoryLegend cats={a.cats} />
              </>
            )}
          </Card>
          <Card title="Financial health">
            <div className={`fh-big${saved < 0 ? ' is-alert' : ''}`}>{czk(saved, true)}</div>
            {kept === null ? <Empty>No income in this period.</Empty> : <Gauge pct={kept} label="Income kept" caption="of income kept" />}
            {kept !== null && kept < 0 && <p className="fh-foot">Spending is {czk(-saved)} more than came in.</p>}
          </Card>
          <DebtCard debts={debts} onOpen={() => go('debt')} />
        </div>
      </div>

      <aside className="fh-rail">
        <Card title="Pockets">
          <div className="fh-big">{czk(total)}</div>
          <ul className="fh-pockets">{pockets.map((p) => <li key={p.name}><span>{p.name}</span><b>{czk(p.balance)}</b></li>)}</ul>
        </Card>
        <Card title="Most often paid" action={<button type="button" className="fh-btn" onClick={() => go('costs')}>More</button>}><FrequentList items={a.frequent} /></Card>
        <Card title="Biggest payments" action={<button type="button" className="fh-btn" onClick={() => go('costs')}>More</button>}><TopList items={a.biggest} /></Card>
      </aside>
    </div>
  )
}
