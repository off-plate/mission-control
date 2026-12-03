/* BILLS DATA. The Bills page itself merged into Money on 2026-12-03 (src/moneypage.tsx, src/money/);
   #/bills lands there. This file keeps the account and data stores Money, MyMind and the Nothing
   shell read, and the sign-in form.

   History: BILLS, ported from Compass -- the same Supabase project his other apps
   already share (see supabase.ts). Reached from the header, next to Note,
   on his instruction (2026-09-01): not a page under a workspace, not
   filtered by space, a global panel like Notes and the Zone are.

   Scope for this first pass, agreed with him against a design artifact:
   Income, Recurring bills, Debt payments, Unexpected this cycle,
   Unreasonable, and the Debt freedom card. Savings and Goals are left in
   Compass for now. The math underneath -- cycle boundaries, the free-to-
   spend formula, debt payoff projection -- is ported in compassCalc.ts as
   close to verbatim as this codebase's conventions allow, and checked
   against known values there, because this reads and writes his real
   financial data on a shared production database. */
import { useCallback, useEffect, useState, useSyncExternalStore } from 'react'
import { currentAccount, onAccountChange, readRows, sendSignInCode, signInWithCode } from './supabase'
import type {
    CompassCycleIncome, CompassDebt, CompassPlanned, CompassProfile, CompassRecurring, CompassTransaction,
} from './compassCalc'
import { createLiveStore } from './livestore'

/* ---------------- data ---------------- */

export interface BillsData {
  profile: CompassProfile | null
  debts: CompassDebt[]
  recurring: CompassRecurring[]
  transactions: CompassTransaction[]
  planned: CompassPlanned[]
  cycleIncome: CompassCycleIncome[]
}

/* Exported for billsdock.tsx (the dock's compact summary, 2026-09-02) --
   the same account/data plumbing this page uses, not a second copy of it.
   The dock reads real financial data too, so it goes through the one place
   that already talks to Supabase correctly rather than re-deriving it.

   Both used to be plain per-component hooks: with the dock's Bills summary
   AND the full Bills page both mounted (open the dock, hold Bills for the
   full page), that was two currentAccount() calls and two 6-table
   Promise.all reads of the same financial data on the same screen. Shared
   module-level stores now, the same pattern calendar.ts and compass.ts
   already use -- one account subscription, one fetch, every caller sees
   the same answer. */

let accountUnsub: (() => void) | null = null

const accountStore = createLiveStore<boolean | null>(null, {
  onFirstSubscriber: () => {
    void currentAccount().then((a) => accountStore.publish(!!a))
    accountUnsub = onAccountChange((a) => accountStore.publish(!!a))
  },
  onLastUnsubscribe: () => { accountUnsub?.(); accountUnsub = null },
})

export function useCompassAccount() {
  return useSyncExternalStore(accountStore.subscribe, accountStore.getSnapshot, accountStore.getSnapshot)
}

let billsInFlight: Promise<void> | null = null
let billsForAccount: boolean | null = null

/* No onFirstSubscriber/onLastUnsubscribe here, unlike accountStore above --
   this store's fetch is driven by the `signedIn` prop through the effect in
   useBillsData below, not by listener count, since the data itself depends
   on which account it is for. */
const billsStore = createLiveStore<{ data: BillsData | null; error: string | null }>({ data: null, error: null })

/* Exported for assistantbills.ts's ensure(): a write action that lands the
   instant Bills opens has to wait on the same in-flight fetch a fresh mount
   already started, not read a still-null snapshot and report "not signed
   in" for what is really just "not loaded yet" (his report, 2026-09-08). */
export function refreshBills(signedIn: boolean | null, force = false): Promise<void> {
  if (!signedIn) { billsStore.publish({ data: null, error: null }); return Promise.resolve() }
  /* Shared unconditionally, force included -- the same rule calendar.ts's
     refreshCalendar uses. force only skips the "already have this account's
     data" short-circuit below; a manual reload that lands mid-fetch still
     joins the fetch already in flight instead of doubling it. */
  if (billsInFlight) return billsInFlight
  if (!force && billsStore.getSnapshot().data && billsForAccount === signedIn) return Promise.resolve()
  billsForAccount = signedIn
  billsInFlight = Promise.all([
    readRows<CompassProfile>('compass_profile', '*'),
    readRows<CompassDebt>('compass_debts', '*'),
    readRows<CompassRecurring>('compass_recurring', '*'),
    readRows<CompassTransaction>('compass_transactions', '*'),
    readRows<CompassPlanned>('compass_planned', '*'),
    readRows<CompassCycleIncome>('compass_cycle_income', '*'),
  ]).then(([profileRows, debts, recurring, transactions, planned, cycleIncome]) => {
    billsStore.publish({
      data: {
        profile: profileRows?.[0] ?? null,
        debts: debts ?? [], recurring: recurring ?? [], transactions: transactions ?? [],
        planned: planned ?? [], cycleIncome: cycleIncome ?? [],
      },
      error: null,
    })
  }).catch((e) => {
    billsStore.publish({ data: billsStore.getSnapshot().data, error: e instanceof Error ? e.message : String(e) })
  }).finally(() => { billsInFlight = null })
  return billsInFlight
}

export const getBillsSnapshot = billsStore.getSnapshot

/* refreshBills is called from an effect here, once per caller, but its own
   billsInFlight/billsForAccount guards mean two callers mounting together
   (the dock's Bills summary and the full page, both open at once) still
   land on ONE fetch -- the second call sees the first already in flight
   and shares it, exactly like the subscribe-driven dedup in compass.ts and
   calendar.ts, just triggered by the signedIn prop instead of listener
   count since this store's data depends on which account it's for. */
export function useBillsData(signedIn: boolean | null) {
  const view = useSyncExternalStore(billsStore.subscribe, billsStore.getSnapshot, billsStore.getSnapshot)
  useEffect(() => { void refreshBills(signedIn) }, [signedIn])
  const reload = useCallback(() => { void refreshBills(signedIn, true) }, [signedIn])
  return { data: view.data, error: view.error, reload }
}


/* Called at app start so the Money page opens with its data already there. */
export async function warmBills() { try { const acc = await currentAccount(); if (acc) await refreshBills(true) } catch { /* the page shows its own state */ } }

export function BillsSignIn() {
  const [email, setEmail] = useState('')
  const [code, setCode] = useState('')
  const [sent, setSent] = useState(false)
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState<string | null>(null)
  const send = async () => {
    setBusy(true); setErr(null)
    const e = await sendSignInCode(email)
    setBusy(false)
    if (e) setErr(e); else setSent(true)
  }
  const verify = async () => {
    setBusy(true); setErr(null)
    const e = await signInWithCode(email, code)
    setBusy(false)
    if (e) setErr(e)
    // onAccountChange fires the page into its signed-in state on success.
  }
  return (
    <div className="bills-signin">
      <h1>Bills</h1>
      <p>Sign in with the same account Compass uses. It's the same data.</p>
      {!sent ? (
        <>
          <input className="textinput" type="email" placeholder="you@example.com" value={email} onChange={(e) => setEmail(e.target.value)} />
          <button className="btn btn-primary" disabled={!email.includes('@') || busy} onClick={() => void send()}>{busy ? 'Sending…' : 'Email me a code'}</button>
        </>
      ) : (
        <>
          <input className="textinput mono" inputMode="numeric" placeholder="the code" value={code} onChange={(e) => setCode(e.target.value)} />
          <button className="btn btn-primary" disabled={code.trim().length < 6 || busy} onClick={() => void verify()}>{busy ? 'Checking…' : 'Sign in'}</button>
        </>
      )}
      {err && <p className="bills-signin-err">{err}</p>}
    </div>
  )
}

