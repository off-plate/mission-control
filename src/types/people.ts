/* The People page: everyone he keeps in his life, how close they are, and
   when he last spoke to them. Three collections rather than one nested row, so
   a contact logged on the phone and another on the laptop both survive the
   merge instead of one list of contacts replacing the other. */

/** Which ring a person sits on. The order is the order of the rings. */
export type PersonTier = 'core' | 'close' | 'friends' | 'business' | 'wider' | 'distant'

export interface Person {
  id: string
  name: string
  /** Who they are to him, in his words ("brother", "accountant"). */
  rel: string
  tier: PersonTier
  /** How often he wants to be in touch, in days. */
  cadenceDays: number
  /** Off means don't run the reminder for this person: no health colour, no
   *  place in Who to reach, not counted in the tallies. On by default --
   *  it's set only when he's turned it off. */
  remindersOff?: boolean
  /** What they do. */
  job?: string
  /** Birthday as MM-DD, and the year when he knows it. */
  birthday?: string
  birthYear?: number
  /** The calendar name their name day follows, when their first name is not
   *  one ("Verů" celebrates Veronika). Empty means use the first name. */
  nameDayAs?: string
  /** Where he left them on the canvas, in canvas units, the centre being him. */
  x: number
  y: number
  createdAt: number
  updatedAt: number
}

/** Two people who know each other, and what they are to each other. Each side
 *  is its own word, because "brother" one way can be "sister" the other. */
export interface PersonBond {
  id: string
  a: string
  b: string
  /** What `a` is to `b` ("brother", "boss"). Empty when not set. */
  aToB?: string
  /** What `b` is to `a`. */
  bToA?: string
  createdAt: number
  updatedAt?: number
}

export type ContactChannel = 'inperson' | 'call' | 'message' | 'video' | 'email'

/** One time he was actually in touch with someone. */
export interface PersonContact {
  id: string
  personId: string
  /** Local date, YYYY-MM-DD. */
  day: string
  channel: ContactChannel
  createdAt: number
}

/* ---------- Business: prospects (his ask, 2026-10-04) ----------
   One row per business he is reaching out to. People and touches live inside
   the row, so a prospect syncs, merges and is deleted as one thing. */

/** The Status column of his Off-Plate Prospects Sheet, verbatim (his ask,
 *  2026-10-13: Business mirrors the Sheet; since 2026-10-14 the Sheet holds
 *  the end states too: Acquired, Lost, Rejected). A string, not a
 *  union: a status he adds to the Sheet dropdown still arrives and shows. */
export type ProspectStage = string
/** Where the lead came from. */
export type ProspectSource = 'found' | 'inbound' | 'friend' | 'referral' | 'met'
/** His outreach order: work email, reminder, personal email, then a call or a
 *  visit if it comes to that. */
export type TouchStep = 'work' | 'reminder' | 'personal' | 'call' | 'visit'

export interface ProspectPerson {
  id: string
  name: string
  role?: string
  email?: string
  phone?: string
  /** The one who can say yes. */
  decides?: boolean
}

export interface ProspectLinks {
  drive?: string
  outreach?: string
  proposal?: string
}

/** One Sheet row, its columns as text, in the Sheet's order. */
export interface ProspectSheetRow {
  country: string
  niche?: string
  location?: string
  rating?: string
  reviews?: string
  webProblem?: string
  socialProblem?: string
  /** The Sheet's Date column, as he typed it. */
  date?: string
  notes?: string
  finance?: string
  financePriority?: string
  /** The Sheet's own # column, numbered per tab. */
  num?: string
  /** Its position across all tabs, so the table can keep the Sheet's order. */
  row: number
  /* Sent by /offplate-sync since 2026-12-03, all optional text. Dates are YYYY-MM-DD;
     `yes` where only the fact is known. The Business Overview counts from these. */
  /** The status the evidence supports (same as `status` after a run). */
  stage?: string
  auditMade?: string
  /** Day email 1, with the audit PDF, went out. */
  auditSent?: string
  demoBuilt?: string
  demoUrl?: string
  /** Sequence emails sent (email 1 and reminders), an integer as text. */
  emailsSent?: string
  remindersSent?: string
  lastSentAt?: string
  lastReplyAt?: string
  /** The last email either way, conversation included. */
  lastTouchAt?: string
  /** A postponed client: the day to come back to them. */
  followUpOn?: string
  /** Day an invoice went to them, or `yes` when the status is Acquired. */
  won?: string
  /** `yes` for Lost, Rejected and Dropped. */
  dropped?: string
  nextStep?: string
  /** Who owes the next move. */
  nextOn?: 'me' | 'them' | string
}

export interface ProspectTouch {
  id: string
  step: TouchStep
  /** Local date, YYYY-MM-DD. */
  day: string
  /** ProspectPerson id it went to. */
  to?: string
  subject?: string
  /** What he actually sent, so the next message can build on it. */
  body?: string
}

export interface Prospect {
  id: string
  name: string
  /** Bare host, "pekarna.cz": no scheme, no www, no path. */
  domain?: string
  source: ProspectSource
  stage: ProspectStage
  /** How much value he can bring them, 0 to 100, his own judgement. */
  value?: number
  /** Why this business caught his eye. */
  why?: string
  lostReason?: string
  notes?: string
  /** Where its files live. Plain URLs he pastes; nothing here moves them. */
  links?: ProspectLinks
  /** The row from his Off-Plate Prospects Sheet, overwritten on every
   *  /eco-sync. The Sheet is the master for these and for the status. */
  sheet?: ProspectSheetRow
  /** A reply the Gmail sync found, waiting for his yes before the stage moves. */
  replied?: { day: string; subject?: string; body?: string }
  /** The Business room: the one next step with this client and who it waits on.
   *  `at` is when it was set, so the room can say how long it has been quiet.
   *  No date to hit: this app is against due dates (2026-08-20). */
  next?: { text: string; on: 'me' | 'client'; at: number }
  /** Business mode: a finished client (Acquired, work delivered). Sits in Done, not Active. */
  closed?: number
  /** Business mode: calendar event uids whose meeting prep is ready. */
  prep?: string[]
  people: ProspectPerson[]
  touches: ProspectTouch[]
  createdAt: number
  updatedAt: number
}
