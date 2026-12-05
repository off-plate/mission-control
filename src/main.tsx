import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import './theme'
import './styles.css'
import App from './App'
import { installRubberBand } from './rubberband'
installRubberBand()
import { installSwipe } from './swipe'
installSwipe()
import './skins.css'
import './jar.css'
import './jar/plan.css'
import './jar/habits.css'
import './jar/people.css'
import './jar/money.css'
import './jar/other.css'
import { StoreProvider, STORAGE_KEY } from './store'
import { PomodoroProvider } from './pomodoro'
import { MundiOpusProvider } from './mundiplayer'
import { SUPABASE_ENABLED, clearAuthFragment, currentAccount, loadRemoteState, onAccountChange } from './supabase'
import { mergeStates } from './sync-merge'
import { outbox } from './sync'
import { LOCAL_ONLY_KEY, SignIn } from './signin'
import { splash } from './splash'
splash.set(20)

/* A deploy renames every file. A tab opened before it still asks for the old
   names, the request 404s, and the page shows "This view hit an error" until
   he reloads (his report, 2026-10-04: "when I reload the page it works"). So
   the app reloads itself, at most once a minute so a real outage cannot loop.
   His data is safe: the store writes to localStorage as it changes and the
   sync outbox persists its unsent marker. */
addEventListener('vite:preloadError', (e) => {
  const last = Number(sessionStorage.getItem('mc-chunk-reload') ?? 0)
  if (Date.now() - last < 60000) return
  sessionStorage.setItem('mc-chunk-reload', String(Date.now()))
  e.preventDefault()
  location.reload()
})

// One root for the container's lifetime: choosing "this device only" swaps the
// sign-in screen for the app, and a second createRoot on the same node warns.
/* Ask the browser to keep this app's storage instead of clearing it under
   pressure. Granted for an installed home-screen app; harmless where not. */
void navigator.storage?.persist?.().catch(() => {})
let _root: ReturnType<typeof createRoot> | null = null
const root = () => (_root ??= createRoot(document.getElementById('root')!))

function render() {
  splash.set(70)
  root().render(
    <StrictMode>
      <StoreProvider>
        <MundiOpusProvider>
          <PomodoroProvider>
            <App />
          </PomodoroProvider>
        </MundiOpusProvider>
      </StoreProvider>
    </StrictMode>,
  )
}

/* Signed out on a device that has not opted out, the sign-in screen comes first.
   Choosing "this device only" is remembered, so the choice is asked once rather
   than every time the app opens. */
function renderSignIn() {
  splash.done() /* the sign-in card is the first screen */
  root().render(
    <StrictMode>
      <SignIn onLocalOnly={() => { try { localStorage.setItem(LOCAL_ONLY_KEY, '1') } catch { /* noop */ } render() }} />
    </StrictMode>,
  )
}

/* A magic link lands with the session in the URL fragment. The client picks it up
   by itself, but not always before the first getSession call, so wait briefly for
   it rather than booting signed out and flashing the sign-in card. */
async function accountAfterLink(): Promise<Awaited<ReturnType<typeof currentAccount>>> {
  const me = await currentAccount()
  if (me || !/access_token=/.test(location.hash)) return me
  return new Promise((resolve) => {
    const off = onAccountChange((a) => { if (a) { off(); resolve(a) } })
    window.setTimeout(() => { off(); void currentAccount().then(resolve) }, 4000)
  })
}

/* Signed in, the saved row is the source of truth and is hydrated into localStorage
   before the store reads it. Signed out, or with sync not configured, the app runs
   on this device alone and nothing is read or written remotely.

   If there is no saved row yet, localStorage is left untouched (no data loss) and
   the store seeds the row on the first change.

   The remote row carries the schema it was written under. Bumping the local key
   alone did nothing: the old row was hydrated straight into the new key, so a clean
   slate came back full. A row from a different schema is ignored, the app seeds
   fresh, and the first change overwrites the row. */
async function boot() {
  /* Arm the reconnect and wake triggers before anything can go wrong, so a
     launch that starts offline still retries the moment the network returns.
     The store's own save effect fires on mount, which is what re-sends anything
     left unsent when he quit. */
  outbox.start()
  if (SUPABASE_ENABLED) {
    try {
      const me = await accountAfterLink()
      clearAuthFragment()
      splash.set(38)
      if (me) {
        const remote = await loadRemoteState()
        splash.set(62)
        if (remote) {
          const schema = (JSON.parse(remote) as { schema?: string }).schema
          if (schema === STORAGE_KEY) {
            /* Merged, never pasted over: this device may hold work the remote
               row does not, when a staler device saved after it. Hydrating the
               remote blob wholesale is how two evenings were lost. */
            /* ...but only when this device HAS unsent work. With nothing unsent the server already holds
               everything this device did, and merging let an old local copy with a newer savedAt undo
               work done elsewhere (2026-11-22). ponytail: with unsent work it is still the two-way
               merge (no last-seen copy survives a reload); persist one if that case ever bites. */
            const local = localStorage.getItem(STORAGE_KEY)
            const unsent = localStorage.getItem('mc-sync-dirty') !== null
            localStorage.setItem(STORAGE_KEY, local && unsent ? mergeStates(local, remote) : remote)
          } else localStorage.removeItem(STORAGE_KEY)
        }
      } else if (localStorage.getItem(LOCAL_ONLY_KEY) !== '1') {
        renderSignIn()
        return
      }
    } catch { /* fall back to whatever is in localStorage */ }
  }
  render()
}

void boot()
