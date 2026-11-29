# Mission Control

**WHAT:** Personal life command center. Widget dashboard with two spaces (Personal, Work); Off-Plate and Michael's Corner are projects inside Personal since 2026-10-02, integrations, AI task breakdown + estimation, Time Saved ledger, coach walkthroughs.
**WHO:** Michael, single user. Phone (iPhone), MacBook, ultrawide.
**WHY:** One place to see and run everything, instead of eight apps and a foggy head.
**MUST:** Plan-first on the desktop (the Today page was removed 2026-11-28, on his instruction; a phone still opens the Nothing app's own Home), alert-by-exception, freshness badges, per-widget error isolation, no guilt mechanics, no secrets or real financial data in this public repo or bundle, no em dashes anywhere.
**DONE:** Live at off-plate.github.io/mission-control with his own data, real AI (Groq), on-device OCR, and sync behind a login.
**ASK:** Before adding widgets or features beyond the plan; before any deploy beyond Pages.

## Release gate (non-negotiable)

Nothing gets deployed or shown to Michael as "ready" until the release team returns GO. Run the saved workflow `mission-control-release-gate` (Jarvis `.claude/workflows/`); it builds, runs `scripts/qa.mjs` (functional flows + full screenshot matrix into `.qa-shots/`), then a panel of `mc-release-critic` and `persona-michael` (Jarvis `.claude/agents/`) judges the build. Fix every high-severity finding and re-run until GO. This exists because the first demo shipped on self-QA alone and was rejected.

## Rules

- The founding plan and research live in `notes/` (gitignored, personal). Read `notes/PLAN.md` before structural changes.
- Design direction: "flight console on warm paper." **Two typefaces only**, as he asked: Bricolage Grotesque (display) and Instrument Sans (body). `--font-mono` is an alias of the body face, not a third font; JetBrains Mono was removed on his instruction and must not come back. `.mono` now means tabular numerals, not a different family.
- **The Zone is the one exception to the two rules around it, on his explicit
  instruction** (2026-08-10: "completely differentiated... any kind of fonts,
  colors, doesn't matter... this is also one of the few pages that can have
  dark backgrounds... surprise me"). It is a deep-water room with its own
  local `--z-*` tokens, and it loads two extra faces from Fontshare: Array for
  the countdown read-out and Technor for everything around it. Both are scoped
  to that page. Do not "fix" either back to the app defaults, and do not let
  them leak onto any other page.
- **The Jarvis assistant was removed on 2026-11-29, his instruction:** the room, the quick-ask panel, voice, the Claude brain helper and the phone Jarvis view are gone. The synced `assistantLog` is kept untouched in the data so nothing is lost. The HUD look ("Jarvis mode") is a separate theme and stays: the header shows only the logo (no name, 2026-11-29) and clicking it swaps it for the helmet. Life/Business is styled as the same pill as the page row.
- **Habits & Goals is the third dark room, on his explicit instruction**
  (2026-10-25: "you're free to adjust any colors", after approving the HabitKit
  mockup claude.ai/artifact/WSuH22RPsKzs6TYW8zMSHt). `src/hkroom.tsx`: one card
  per routine, habit, goal or quit, each in its own colour with a grid of day
  tiles, one button per card, three views in a floating pill. Its tokens are
  local to `.hk`; the header and phone tab bar go dark on its pages only. The
  routine run is still `RoutineRunner`, restyled inside the sheet. The old
  `habits.tsx`, `goals.tsx`, `quitting.tsx` and `hgroom.tsx` stay in the repo
  (other pages import pieces of them) but no route renders their pages.
- **Icons come from one set, and it lives in `src/icons.tsx`.** Hicon Circular
  Interface Icons (MIT, credited in `LICENSES.md`), 24x24, stroke 2, `currentColor`.
  Never inline a new `<svg>` in a page: add the icon to `icons.tsx` or reuse the one
  that already means what you mean. Two exports doing the same job are one icon.
  Six house glyphs in that file (table, add-row, add-column, clear-formatting, the
  drag grip, the apps-launcher grid) exist only because Hicon has no sourced
  equivalent, and are labelled.
  Exempt, and not icons: the Iron Man helmet, the logo mark,
  the Zone timer ring, the sparkline, the board art.
- **The look, his call (2026-10-28).** The desktop is always Classic and has no look choice. A phone is always the Nothing app (Light or Dark, Settings > Look, per device in `mc:skin`, default Light): on a phone the Nothing app's Home (page id `today`, hosted only on a phone, see `homePage()` in `src/store/route.ts`) is the approved Nothing prototype itself, `src/shells/nothing/` in a shadow root (Doto and Space Mono, an exception to the two-typeface rule), fed by `src/shells/bridge.ts`; every write goes through store functions. Pages the shell hands back to (Settings, Bills) are the classic pages, restyled by the `skin-nothing-*` block in `src/skins.css`. There is no Classic option on a phone and no Night Wallet or Lime anywhere.
- **Light only.** There is no dark mode and no `data-theme` anywhere in the CSS. Do not write docs, tokens or review notes that assume one; if dark mode is ever wanted, it is a project, not an afterthought. The Zone being dark is not a theme: it repaints itself on one page, it does not switch one.
- **No subtitles anywhere.** Jarvis DESIGN.md's hard rule applies in full: no line under a page title, section heading or card title, no eyebrow, no cadence label beside a title that implies it. Do not add a `sub`/`note`/`description` prop to a heading component. The only thing allowed under a heading is a fact that appears nowhere else and that he can act on.
- Jarvis DESIGN.md anti-slop canon applies, EXCEPT the color system is a deliberate documented expansion: see `COLOR.md`. Semantic roles: accent = interactive and the active space's identity (**All red `#D71921`, Personal emerald `#00874A`, Work cobalt `#2453E6`**), coral `--alert` = urgent/debt, amber `--warn` = at-risk, green `--progress` = yours/progress (never debt), info-slate = plain data, plus muted category dots. Read COLOR.md before touching any color; keep its discipline or it becomes slop.
- Layout truth is ORDER + size presets, never per-breakpoint coordinates. Phone (<640px) is a stacked reorder-only list by design; do not enable grid drag on touch.
- `npm run build` outputs to `docs/` for GitHub Pages with base `/mission-control/`. Keep the demo build free of network calls and secrets; the real backend (Netlify + Supabase) is a separate build profile, never this one.
- The app holds his real life now, so the old "mock data must stay obviously invented" rule is about what ships in the repo, not what he types: no real creditor names, balances or personal identifiers in `src/mock.ts` or anywhere else committed.
- **Nothing that reaches Supabase may be readable without a session.** The anon key ships inside the page, so an open anon RLS policy means public data; that shipped once and was fixed on 2026-07-27. Every `mc_state` row is owned and scoped to `auth.uid()`. Sign-in is an 8-digit emailed code (the shared project's template is Compass's and sends a code, not a link). The Groq key lives in localStorage only and is never synced.
- Playwright checks must run against `?noremote`, which disables Supabase entirely, so a test can never touch his live data.
- This project's memory lives in Jarvis (`project_life_command_center`). Log meaningful decisions in Jarvis `decisions/log.md`.
- **A big page is a page file plus a folder of its parts** (refactor of 2026-11-12). `src/plan.tsx` holds `PlanPage`; its task rows, search box and project filter live in `src/plan/`. The same goes for `store.tsx` + `src/store/` (one hook per domain, types in `state.ts`, the loader and its migrations in `load.ts`), `assistantcore`, `assistantpage`, `timeline`, `habits`, `notes`, `invoicespage` + `src/invoices/`, `billspage` + `src/bills/`, `people`, `hkroom` and `App.tsx` + `src/appshell/`. New components go in the folder, not back into the page file. The page file re-exports whatever other files import from it, so `from './plan'` style imports keep working. `styles.css` is deliberately still one file: its rules depend on their order.
- One vault folder mirrors one Notes folder, both ways: `OBSIDIAN.md`. It is a launchd job on his Mac (`tools/obsidian-sync.mjs`), not part of the app, and it touches nothing in `src/`. Its `bodyHash` must stay byte for byte identical to the one in `src/sync-merge.ts`, or every ordinary Obsidian save reads as a divergence in the app; `tools/obsidian-test.mjs` asserts that.

- **Business mode** (2026-11-07, `src/business.tsx`, approved prototype claude.ai/artifact/82kF7Ufc6j8TsBqKwosGNw): a Life/Business switch beside the brand (`mc:mode` in localStorage, per device like HUD; on a phone the Nothing drawer's Business entry turns it on and the Business tab bar's Life tab turns it off). In Business the menu is Today, Clients, Meetings, Outreach, Plan (the Off-Plate project's Plan) and Invoices, the accent is Off-Plate navy (`data-mode` + `data-space="business"` on `<html>`; the store's space effect stands back while it is on), and the header keeps only sync (dot), Jarvis, the Zone, Notes and the Transcript button. Colour (end of styles.css, BUSINESS MODE COLOUR): primary = logo navy for selected and primary actions, secondary = logo lime for counts, hovers and text on navy, statuses filled, pale washes only on white cards. People is personal only since 2026-11-07; prospects live in Outreach. A MODE, not a space: Off-Plate stopped being a workspace on 2026-10-02 and `foldSpaces` keeps it folded, so never add a `business` space. Clients are the Sheet-synced prospect cards in five columns (Outreach, Contacted, In conversation, Active, Done); additive card fields `next`, `closed`, `prep`. A board drop writes the Sheet status, and the Sheet stays master: /offplate-sync overwrites it on its next run. No due dates: the clock is quiet days. Transcripts are notes titled `Transcript: <client>, <day>`, Done = recap sent. Meetings are calendar events whose title, place or guests name a client. Check: `node scripts/business-check.mjs` after a build (desktop + phone, seeded fake clients, ?noremote).

- **Removed 2026-11-28, his instruction:** the desktop Today page, the Prompts page and everything behind it (store slice, assistant actions, phone Prompts tab, `prompts` MCP tools; saved prompts stay in the synced blob untouched), the Challengers embedded app, Calendar in the top nav (it is a button on the Plan toolbar now) and Reminders in the floating dock menu. Notes, Reminders and Ideas are one **Capture** door in the Life header (`src/capture.tsx`: a field with a type plus three rows that open the pages); Business keeps its plain Notes button. Saved prompts are carried untouched in the synced data (`prompts` in the store, no UI) so nothing is ever lost. The Daily Review reuses the Today room's `.troom` CSS, so that CSS stays.

- **The side pane (2026-11-28, his pick of three navigation models)** (`src/companion.tsx`, `src/companion/`): a rail on the right edge opens the Zone (first item, with its own deep-water tokens on `.cp-zone`, laid out phone-width), today's habits, Reminders, Notes and Ideas in a 440px pane beside the page, so a tool no longer replaces the page. Each pane renders the real page (Habits & Goals, Reminders, Notes, Ideas), laid out phone-width through the `InPane` context and the `.cp-body` rules at the end of styles.css; a simplified copy was shipped once and rejected, and Capture's rows open the pane. People and the Jar are header tabs now, and the header has no Capture button (removed 2026-11-29, the rail holds everything); the Zone button returns only in a window too narrow for the rail. The full-screen Zone room (Open full page) has no companion. Business has the Zone and Notes on the rail. Desktop only: under 900px there is no rail and the Jarvis button returns to the header. Pages answer to the window's width, not the room left beside the pane, so a page that breaks while a pane is open needs a `.work:has(.cp-pane)` rule like Plan's `.pf-grid` one at the end of `styles.css`. The pane state is `mc:pane` in localStorage.
