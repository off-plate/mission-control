import { useEffect, useState } from 'react'
import { THEMES, setTheme, useTheme } from './theme'
import { useStore } from './store'
import { PROVIDERS, getAiKey, getAiProvider, hasAiKey, setAiKey, setAiProvider, type AiProvider } from './ai'
import { Band, Segmented, Select } from './ui'
import { getHevyKey, getHevyLastSync, hasHevyKey, setHevyKey, syncHevy } from './hevy'
import { SUPABASE_ENABLED, currentAccount, onAccountChange, sendSignInCode, signInWithCode, signOutAccount, type Account } from './supabase'
import { describe, useSyncStatus } from './sync'
import { CHAT_MODEL, getClaudeKey, setClaudeKey } from './chat'

/* ---------------- SETTINGS ---------------- */

/* Sync is what makes the same day show up on the laptop and the phone, and it is
   also the only backup. It runs behind a login because the key that reaches the
   database ships inside this page: without a session on the request, the database
   cannot tell him apart from anyone who opened the site. */
function AccountField() {
  const [me, setMe] = useState<Account | null>(null)
  const sync = useSyncStatus()
  const [ready, setReady] = useState(false)
  const [email, setEmail] = useState('')
  const [sent, setSent] = useState(false)
  const [code, setCode] = useState('')
  const [err, setErr] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)

  useEffect(() => {
    void currentAccount().then((a) => { setMe(a); setReady(true) })
    return onAccountChange((a) => setMe(a))
  }, [])

  if (!SUPABASE_ENABLED) {
    return (
      <div className="source-row">
        <span className="status-dot off" />
        <span className="info">
          <span className="name">Sync</span>
          <span className="detail" style={{ display: 'block' }}>Off in this build. Everything stays in this browser.</span>
        </span>
      </div>
    )
  }

  const send = async () => {
    setBusy(true); setErr(null)
    const e = await sendSignInCode(email)
    setBusy(false)
    if (e) setErr(e); else { setSent(true); setCode('') }
  }
  const verify = async () => {
    setBusy(true); setErr(null)
    const e = await signInWithCode(email, code)
    setBusy(false)
    if (e) setErr(e)
  }

  return (
    <div className="ai-key">
      <div className="source-row">
        <span className={`status-dot ${!me ? 'off' : (sync.phase === 'offline' || sync.phase === 'error' || sync.phase === 'waiting') ? 'warn' : 'connected'}`} />
        <span className="info">
          <span className="name">Sync across your devices</span>
          <span className="detail" style={{ display: 'block' }}>
            {!ready ? 'Checking...'
              : me ? `${me.email}. ${describe(sync)}.`
              : 'Signed out. This browser only, and nothing is backed up.'}
          </span>
        </span>
        {me
          ? <button className="btn btn-quiet" onClick={() => void signOutAccount()}>Sign out</button>
          : null}
      </div>
      {ready && !me && !sent && (
        <>
          <div className="formrow" style={{ marginTop: 'var(--s2)', marginBottom: 0 }}>
            <input
              className="textinput grow" type="email" placeholder="you@example.com" value={email}
              onChange={(e) => { setEmail(e.target.value); setErr(null) }}
              onKeyDown={(e) => { if (e.key === 'Enter' && email.includes('@') && !busy) void send() }}
              aria-label="Email for the sign-in code"
            />
            <button className="btn btn-primary" disabled={!email.includes('@') || busy} onClick={() => void send()}>
              {busy ? 'Sending...' : 'Email me a code'}
            </button>
          </div>
          <p className="assist-note" style={{ marginTop: 6 }}>
            {err ?? 'No password. A code arrives, you type it back, and this device stays signed in.'}
          </p>
        </>
      )}
      {ready && !me && sent && (
        <>
          <div className="formrow" style={{ marginTop: 'var(--s2)', marginBottom: 0 }}>
            <input
              className="textinput grow mono" inputMode="numeric" autoComplete="one-time-code"
              placeholder="00000000" value={code}
              onChange={(e) => { setCode(e.target.value); setErr(null) }}
              onKeyDown={(e) => { if (e.key === 'Enter' && code.trim().length >= 6 && !busy) void verify() }}
              aria-label="The code from the email"
            />
            <button className="btn btn-primary" disabled={code.trim().length < 6 || busy} onClick={() => void verify()}>
              {busy ? 'Checking...' : 'Sign in'}
            </button>
          </div>
          <p className="assist-note" style={{ marginTop: 6 }}>
            {err ?? `Sent to ${email}. The email is titled "Your Magic Link" and holds the code.`}
            {' '}
            <button className="linkish" onClick={() => { setSent(false); setErr(null) }}>Use a different address</button>
          </p>
        </>
      )}
    </div>
  )
}

/* Groq, for breaking tasks down and /help in Notes -- and now a second slot
   next to it (his ask, 2026-09-07). Only ONE is "active" at a time: whichever
   the pill picks is what breakdowns and estimates actually call
   (see ai.ts). Both keys are kept regardless of which is active, each in its
   own localStorage slot, so switching the pill back and forth to compare them
   never makes him retype one. /help in Notes is the one exception: it still
   reaches for a saved Groq key first no matter which pill is picked, because
   compound-mini's web search only exists on Groq -- see notesai.ts. */
function ClaudeKeyField() {
  const [key, setKey] = useState(getClaudeKey())
  const [saved, setSaved] = useState(false)
  return (
    <div className="ai-key" style={{ marginTop: 'var(--s4)' }}>
      <div className="source-row">
        <span className={`status-dot ${key.trim() ? 'connected' : 'off'}`} />
        <span className="info">
          <span className="name">Claude ({CHAT_MODEL}), for the Assistant in the side pane</span>
        </span>
        <a className="btn btn-quiet" href="https://console.anthropic.com/settings/keys" target="_blank" rel="noreferrer">Get a key ↗</a>
      </div>
      <div className="formrow" style={{ marginTop: 'var(--s2)', marginBottom: 0 }}>
        <input
          className="textinput grow" type="password" placeholder="sk-ant-..." value={key}
          onChange={(e) => { setKey(e.target.value); setSaved(false) }}
          aria-label="Claude API key"
        />
        <button className="btn btn-primary" onClick={() => { setClaudeKey(key); setSaved(true) }}>Save</button>
      </div>
      <p className="assist-note" style={{ marginTop: 6 }}>
        {saved ? 'Saved on this device.' : 'Kept in this browser only. Never synced, never in the code.'}
      </p>
    </div>
  )
}

function AiKeyField() {
  const [provider, setProvider] = useState<AiProvider>(getAiProvider())
  const [key, setKey] = useState(getAiKey())
  const [saved, setSaved] = useState(false)
  const live = hasAiKey()
  const cfg = PROVIDERS[provider]

  const pick = (p: AiProvider) => {
    setAiProvider(p)
    setProvider(p)
    setKey(getAiKey())
    setSaved(false)
  }

  return (
    <div className="ai-key">
      <Segmented
        label="AI provider"
        value={provider}
        size="sm"
        onPick={pick}
        options={(Object.keys(PROVIDERS) as AiProvider[]).map((p) => ({ id: p, label: PROVIDERS[p].label }))}
      />
      <div className="source-row" style={{ marginTop: 'var(--s2)' }}>
        <span className={`status-dot ${live ? 'connected' : 'off'}`} />
        <span className="info">
          <span className="name">{cfg.label}, for breaking tasks down, and /help in Notes</span>
          <span className="detail" style={{ display: 'block' }}>
            {live ? 'Connected. Break it down reads the actual task, and /help works in Notes.' : 'Not set. Break it down falls back to a pattern library, and /help in Notes does nothing.'}
          </span>
        </span>
        <a className="btn btn-quiet" href={cfg.getKeyUrl} target="_blank" rel="noreferrer">Get a key ↗</a>
      </div>
      <div className="formrow" style={{ marginTop: 'var(--s2)', marginBottom: 0 }}>
        <input
          className="textinput grow" type="password" placeholder={cfg.keyPlaceholder} value={key}
          onChange={(e) => { setKey(e.target.value); setSaved(false) }}
          aria-label={`${cfg.label} API key`}
        />
        <button className="btn btn-primary" onClick={() => { setAiKey(key); setSaved(true) }}>Save</button>
      </div>
      <p className="assist-note" style={{ marginTop: 6 }}>
        {saved ? 'Saved on this device.' : 'Kept in this browser only. Never synced, never in the code, so it cannot leak through the public repo. You paste it once per device.'}
      </p>
    </div>
  )
}

/** How long ago, in the same short words the rest of the app uses for a
 *  stamp ("2m ago", "3h ago"), never "just now" -- that phrasing is what
 *  the header sync indicator already owns, and reusing it here would read
 *  as the whole app having just synced rather than only Hevy. */
function timeAgo(at: number): string {
  const s = Math.max(0, Math.round((Date.now() - at) / 1000))
  if (s < 60) return `${s}s ago`
  const m = Math.round(s / 60)
  if (m < 60) return `${m}m ago`
  const h = Math.round(m / 60)
  if (h < 24) return `${h}h ago`
  return `${Math.round(h / 24)}d ago`
}

function HevyKeyField() {
  const { habits, markHabitDaysOn } = useStore()
  const [key, setKey] = useState(getHevyKey())
  const [saved, setSaved] = useState(false)
  const [busy, setBusy] = useState(false)
  const [why, setWhy] = useState('')
  const [lastSync, setLastSync] = useState(getHevyLastSync())
  const live = hasHevyKey()

  const sync = async () => {
    if (busy) return
    setBusy(true)
    setWhy('')
    const res = await syncHevy(habits, markHabitDaysOn)
    if (res.ok) {
      setLastSync(getHevyLastSync())
    } else {
      setWhy(
        res.reason === 'no-key' ? 'No Hevy key yet.'
        : res.reason === 'bad-key' ? 'That Hevy key was rejected. Check it above.'
        : res.reason === 'rate-limit' ? 'Hevy is rate limiting right now. Try again shortly.'
        : res.reason === 'no-habit' ? 'No habit named "Workout / Gym / Fitness" to tick.'
        : 'Hevy could not be reached just now.')
    }
    setBusy(false)
  }

  return (
    <div className="ai-key">
      <div className="source-row">
        <span className={`status-dot ${live ? 'connected' : 'off'}`} />
        <span className="info">
          <span className="name">Hevy, for ticking Workout / Gym / Fitness on its own</span>
          <span className="detail" style={{ display: 'block' }}>
            {live
              ? (lastSync ? `Connected. Last synced ${timeAgo(lastSync)}.` : 'Connected. Not synced yet -- use Sync now.')
              : 'Not set. The habit stays fully manual until a key is added.'}
          </span>
        </span>
        <a className="btn btn-quiet" href="https://hevy.com/settings?developer" target="_blank" rel="noreferrer">Get your key ↗</a>
      </div>
      <div className="formrow" style={{ marginTop: 'var(--s2)', marginBottom: 0 }}>
        <input
          className="textinput grow" type="password" placeholder="Hevy API key…" value={key}
          onChange={(e) => { setKey(e.target.value); setSaved(false) }}
          aria-label="Hevy API key"
        />
        <button className="btn btn-primary" onClick={() => { setHevyKey(key); setSaved(true) }}>Save</button>
        <button className="btn btn-quiet" disabled={!live || busy} onClick={() => { void sync() }}>{busy ? 'Syncing…' : 'Sync now'}</button>
      </div>
      {why && <p className="sheet-warn" style={{ marginTop: 6 }}>{why}</p>}
      <p className="assist-note" style={{ marginTop: 6 }}>
        {saved ? 'Saved on this device.'
          : 'This browser only, never synced, never in the code. A workout day PROPOSES a tick -- clicking the day yourself always still wins, on or off. Also syncs on its own once a day, around 23:00, while this device has a tab open.'}
      </p>
    </div>
  )
}

/* Per device, like Jarvis mode. Per page, Light or Dark, on the desktop and the
   phone alike; the phone's Nothing look follows it. */
function LookPick() {
  const { theme } = useTheme()
  return (
    <>
      <span className="microcap" style={{ marginTop: 24, display: 'block' }}>Appearance</span>
      <Segmented label="Appearance" value={theme} options={THEMES.map((t) => ({ id: t.id, label: t.label }))} onPick={setTheme} />
    </>
  )
}

export function SettingsPage() {
  const { resetDemo } = useStore()
  return (
    <div className="page">
      <Band title="Settings" />
      {/* One column, the width of the page. Connected sources was the other
          half of this grid and it listed integrations that do not exist. */}
      <div className="settings-col">
        <div className="panel">
          <span className="microcap">Your account</span>
          <AccountField />
          <span className="microcap" style={{ marginTop: 24, display: 'block' }}>AI</span>
          <AiKeyField />
          <ClaudeKeyField />
          <span className="microcap" style={{ marginTop: 24, display: 'block' }}>Fitness</span>
          <HevyKeyField />
          {/* Which build is on this screen, in plain sight.

              This exists because "still not fixed" and "it is fixed here" were
              both true at once for an afternoon: the fix was live and the
              browser was serving an older bundle, and neither of us could see
              which. Now the screen says so, and Reload gets past a cached copy
              without going anywhere near developer tools. */}
          <LookPick />
          <span className="microcap" style={{ marginTop: 24, display: 'block' }}>This build</span>
          <div className="source-row">
            <span className="info">
              <span className="name mono">{__BUILD__}</span>
              <span className="detail" style={{ display: 'block' }}>
                If a fix seems missing, check this number changed. If it has not, the browser is serving an old copy.
              </span>
            </span>
            <button className="btn btn-quiet" onClick={() => location.reload()}>Reload</button>
          </div>
          <span className="microcap" style={{ marginTop: 24, display: 'block' }}>Start over</span>
          <div className="source-row">
            <span className="info"><span className="name">Wipe everything</span><span className="detail" style={{ display: 'block' }}>Clears this device and the saved copy. There is no undo on this one.</span></span>
            <button className="btn btn-danger" style={{ border: '1px solid var(--alert)' }} onClick={resetDemo}>Wipe</button>
          </div>
        </div>
      </div>
    </div>
  )
}
