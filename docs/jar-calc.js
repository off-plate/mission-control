// shim/momentum.ts
var localDateKey = (d = /* @__PURE__ */ new Date()) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
var TARGET_HABIT_NAME = "workout / gym / fitness";
var WEIGHTS = { habits: 25, tasks: 15, focus: 20, body: 20, outreach: 10, hard: 10 };
var STEPS_TARGET = 8e3;
var SLEEP_TARGET_H = 7;
var POINTS = {
  habit: WEIGHTS.habits / 5,
  task: WEIGHTS.tasks / 3,
  focusPer10: WEIGHTS.focus / 12,
  hard: WEIGHTS.hard,
  outreach: WEIGHTS.outreach / 10,
  workout: WEIGHTS.body
};
var CAPS = {
  habit: 5,
  task: 3,
  focusMin: 120,
  outreach: 10
};
var HARD_MIN_DAYS = 7;
var HABIT_TARGET = 5;
var TASK_TARGET = 3;
var FOCUS_TARGET_MIN = 120;
var HARD_TARGET = 1;
var OUTREACH_TARGET = 10;
var OUTREACH_FROM = "2026-10-15";
var GAIN = 4.2;
var FRICTION = 0.96;
var EMPTY_WIPE = 0.5;
var CEILING = 100;
var KEPT_AT = 0.5;
var addDays = (d, n) => {
  const x = new Date(d);
  x.setDate(x.getDate() + n);
  return x;
};
function curveFor(ratio) {
  const r = Math.max(0, Math.min(1, ratio));
  return r >= 0.25 ? (r - 0.25) / 0.75 : (r - 0.25) / 0.75;
}
function momentumRun(input, days = 60, today = /* @__PURE__ */ new Date()) {
  const { habits, habitLog, tasks, focusSessions, inView } = input;
  const build = habits.filter((h) => inView(h.space) && !h.archivedAt && !h.paused && h.kind !== "break" && h.frequency === "daily");
  const buildIds = new Set(build.map((h) => h.id));
  const habitTarget = Math.min(build.length, HABIT_TARGET);
  const keptByDay = /* @__PURE__ */ new Map();
  for (const t of habitLog) {
    if (!buildIds.has(t.habitId)) continue;
    if (!keptByDay.has(t.day)) keptByDay.set(t.day, /* @__PURE__ */ new Set());
    keptByDay.get(t.day).add(t.habitId);
  }
  const doneByDay = /* @__PURE__ */ new Map();
  const hardByDay = /* @__PURE__ */ new Map();
  for (const t of tasks) {
    if (!t.done || !t.doneAt || !inView(t.space)) continue;
    const finished = new Date(t.doneAt);
    const k = localDateKey(finished);
    doneByDay.set(k, (doneByDay.get(k) ?? 0) + 1);
    if (!t.createdAt) continue;
    const born = /* @__PURE__ */ new Date(`${t.createdAt}T00:00:00`);
    const waited = Math.floor((finished.getTime() - born.getTime()) / 864e5);
    if (waited < HARD_MIN_DAYS) continue;
    const held = hardByDay.get(k);
    if (!held || waited > held.waited) hardByDay.set(k, { title: t.title, waited });
  }
  const focusByDay = /* @__PURE__ */ new Map();
  for (const f of focusSessions) {
    if (!inView(f.space)) continue;
    focusByDay.set(f.day, (focusByDay.get(f.day) ?? 0) + f.minutes);
  }
  const workoutIds = new Set(habits.filter((h) => h.name.trim().toLowerCase() === TARGET_HABIT_NAME).map((h) => h.id));
  const workoutByDay = new Set(input.workoutDays ?? []);
  if (workoutIds.size) {
    for (const t of habitLog) if (workoutIds.has(t.habitId)) workoutByDay.add(t.day);
  }
  const outreachByDay = /* @__PURE__ */ new Map();
  for (const t of input.outreach ?? []) outreachByDay.set(t.day, (outreachByDay.get(t.day) ?? 0) + 1);
  const remindersByDay = /* @__PURE__ */ new Map();
  for (const r of input.reminders ?? []) {
    if (!r.doneAt) continue;
    const k = localDateKey(new Date(r.doneAt));
    remindersByDay.set(k, (remindersByDay.get(k) ?? 0) + 1);
  }
  const bodyByDay = /* @__PURE__ */ new Map();
  for (const b of input.body ?? []) bodyByDay.set(b.day, { steps: b.steps ?? null, sleepH: b.sleep_secs != null ? b.sleep_secs / 3600 : null });
  const out = [];
  let m = 0;
  for (let i = days; i >= 0; i--) {
    const day = localDateKey(addDays(today, -i));
    const hkRaw = keptByDay.get(day)?.size ?? 0;
    const tasksDone = doneByDay.get(day) ?? 0;
    const remDone = remindersByDay.get(day) ?? 0;
    const fmRaw = focusByDay.get(day) ?? 0;
    const hard = hardByDay.get(day) ?? null;
    const sent = outreachByDay.get(day) ?? 0;
    const outreachScored = day >= OUTREACH_FROM;
    const worked = workoutByDay.has(day);
    const body = bodyByDay.get(day);
    const steps = body?.steps ?? null;
    const sleepH = body?.sleepH ?? null;
    const bodyScored = worked || steps != null || sleepH != null;
    const fill = {
      habits: habitTarget > 0 ? Math.min(1, hkRaw / habitTarget) : 0,
      tasks: Math.min(1, (tasksDone + remDone) / TASK_TARGET),
      focus: Math.min(1, fmRaw / FOCUS_TARGET_MIN),
      hard: hard ? 1 : 0,
      outreach: Math.min(1, sent / OUTREACH_TARGET),
      body: (worked ? 1 : Math.min(1, (steps ?? 0) / STEPS_TARGET)) * 0.6 + (sleepH != null ? Math.min(1, sleepH / SLEEP_TARGET_H) : 0) * 0.4
    };
    const parts = {
      habits: Math.round(fill.habits * WEIGHTS.habits),
      tasks: Math.round(fill.tasks * WEIGHTS.tasks),
      focus: Math.round(fill.focus * WEIGHTS.focus),
      hard: fill.hard * WEIGHTS.hard,
      outreach: outreachScored ? Math.round(fill.outreach * WEIGHTS.outreach) : 0,
      workout: bodyScored ? Math.round(fill.body * WEIGHTS.body) : 0
    };
    const dayBaseline = (habitTarget > 0 ? WEIGHTS.habits : 0) + WEIGHTS.tasks + WEIGHTS.focus + WEIGHTS.hard + (outreachScored ? WEIGHTS.outreach : 0) + (bodyScored ? WEIGHTS.body : 0);
    const earned = parts.habits + parts.tasks + parts.focus + parts.hard + parts.outreach + parts.workout;
    const ratio = dayBaseline > 0 ? Math.min(1, earned / dayBaseline) : 0;
    const active = hkRaw + tasksDone + remDone + fmRaw + sent + (hard ? 1 : 0) + (worked ? 1 : 0);
    const before = m;
    m *= FRICTION;
    if (active === 0) m *= EMPTY_WIPE;
    else m += GAIN * curveFor(ratio);
    m = Math.max(0, Math.min(CEILING, m));
    out.push({
      day,
      earned,
      baseline: dayBaseline,
      ratio,
      parts,
      hard,
      counts: { habits: hkRaw, habitTarget, tasks: tasksDone, reminders: remDone, focusMin: fmRaw, outreach: sent, outreachScored, workout: worked, steps, sleepH, bodyScored },
      delta: +(m - before).toFixed(2),
      momentum: +m.toFixed(2),
      empty: active === 0,
      kept: ratio >= KEPT_AT
    });
  }
  return out;
}
function momentumNow(run) {
  return run.length ? run[run.length - 1].momentum : 0;
}
function chainOf(run) {
  if (run.length === 0) return { current: 0, longest: 0, todayPending: false, toBeat: 0 };
  const today = run[run.length - 1];
  const past = run.slice(0, -1);
  let longest = 0, streak = 0;
  for (const r of past) {
    if (r.kept) {
      streak++;
      if (streak > longest) longest = streak;
    } else streak = 0;
  }
  let current = streak;
  const todayPending = !today.kept;
  if (today.kept) {
    current += 1;
    if (current > longest) longest = current;
  }
  return { current, longest, todayPending, toBeat: Math.max(0, longest - current + 1) };
}
var WD = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
var MO = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
var dateOf = (iso) => {
  const [y, m, d] = iso.split("-").map(Number);
  return new Date(y, m - 1, d);
};
function isoWeek(d) {
  const x = new Date(d.getFullYear(), d.getMonth(), d.getDate());
  x.setDate(x.getDate() + 4 - (x.getDay() || 7));
  const start = new Date(x.getFullYear(), 0, 1);
  return { year: x.getFullYear(), week: Math.ceil(((x.getTime() - start.getTime()) / 864e5 + 1) / 7) };
}
var avgOf = (xs) => {
  const v = xs.filter((x) => x != null);
  return v.length ? v.reduce((a, b) => a + b, 0) / v.length : null;
};
function dayToPeriod(r) {
  const d = dateOf(r.day);
  return {
    key: r.day,
    label: String(d.getDate()),
    sub: WD[d.getDay()],
    earned: r.earned,
    baseline: r.baseline,
    ratio: r.ratio,
    counts: { habits: r.counts.habits, habitTarget: r.counts.habitTarget, tasks: r.counts.tasks, reminders: r.counts.reminders, focusMin: r.counts.focusMin, outreach: r.counts.outreach, outreachDays: r.counts.outreachScored ? 1 : 0, workoutDays: r.counts.workout ? 1 : 0, bodyPts: r.parts.workout, bodyBar: r.counts.bodyScored ? WEIGHTS.body : 0, steps: r.counts.steps, sleepH: r.counts.sleepH },
    hardCount: r.hard ? 1 : 0,
    hard: r.hard,
    keptDays: r.kept ? 1 : 0,
    totalDays: 1,
    delta: r.delta,
    momentum: r.momentum,
    empty: r.empty,
    kept: r.kept,
    days: [r]
  };
}
function rollUp(run, zoom) {
  if (zoom === "d") return run.map(dayToPeriod);
  const groups = /* @__PURE__ */ new Map();
  for (const r of run) {
    const d = dateOf(r.day);
    const key = zoom === "w" ? (() => {
      const { year, week } = isoWeek(d);
      return `${year}-W${String(week).padStart(2, "0")}`;
    })() : `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`;
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key).push(r);
  }
  return [...groups.entries()].map(([key, days]) => {
    const earned = days.reduce((a, r) => a + r.earned, 0);
    const baseline = days.reduce((a, r) => a + r.baseline, 0);
    const hardDays = days.filter((r) => r.hard);
    const biggest = hardDays.reduce((best, r) => !best || r.hard.waited > best.waited ? r.hard : best, null);
    const first = dateOf(days[0].day), last = dateOf(days[days.length - 1].day);
    return {
      key,
      label: zoom === "w" ? `Wk ${key.slice(-2).replace(/^0/, "")}` : MO[last.getMonth()],
      sub: zoom === "w" ? `${first.getDate()} ${MO[first.getMonth()]} \u2013 ${last.getDate()} ${MO[last.getMonth()]}` : String(last.getFullYear()),
      earned,
      baseline,
      ratio: baseline > 0 ? earned / baseline : 0,
      counts: {
        habits: days.reduce((a, r) => a + r.counts.habits, 0),
        habitTarget: days[0].counts.habitTarget * days.length,
        tasks: days.reduce((a, r) => a + r.counts.tasks, 0),
        focusMin: days.reduce((a, r) => a + r.counts.focusMin, 0),
        outreach: days.reduce((a, r) => a + r.counts.outreach, 0),
        outreachDays: days.filter((r) => r.counts.outreachScored).length,
        workoutDays: days.filter((r) => r.counts.workout).length,
        reminders: days.reduce((a, r) => a + r.counts.reminders, 0),
        bodyPts: days.reduce((a, r) => a + r.parts.workout, 0),
        bodyBar: days.reduce((a, r) => a + (r.counts.bodyScored ? WEIGHTS.body : 0), 0),
        steps: avgOf(days.map((r) => r.counts.steps)),
        sleepH: avgOf(days.map((r) => r.counts.sleepH))
      },
      hardCount: hardDays.length,
      hard: biggest,
      keptDays: days.filter((r) => r.kept).length,
      totalDays: days.length,
      delta: +days.reduce((a, r) => a + r.delta, 0).toFixed(2),
      momentum: days[days.length - 1].momentum,
      empty: earned === 0,
      kept: baseline > 0 && earned / baseline >= KEPT_AT,
      days: [...days].reverse()
    };
  });
}
var STATES = [
  { at: 0, label: "Cold" },
  { at: 8, label: "Turning over" },
  { at: 22, label: "Carrying itself" },
  { at: 48, label: "Hard to stop" },
  { at: 78, label: "Runs without you" }
];
function stateFor(m) {
  let s = STATES[0].label;
  for (const x of STATES) if (m >= x.at) s = x.label;
  return s;
}
function project(run, chainNow, days, window = 28) {
  const recent = run.slice(-window);
  const from = recent.length;
  const mean = (f) => from ? recent.reduce((a, r) => a + f(r), 0) / from : 0;
  const rate = mean((r) => r.ratio);
  const tasksPerDay = mean((r) => r.counts.tasks);
  const focusPerDay = mean((r) => r.counts.focusMin);
  const hardPerDay = mean((r) => r.hard ? 1 : 0);
  const keptShare = from ? recent.filter((r) => r.kept).length / from : 0;
  const assumed = rate < 0.05;
  const useRate = assumed ? 1 : rate;
  const useKept = assumed ? 1 : keptShare;
  const useTasks = assumed ? TASK_TARGET : tasksPerDay;
  const useFocus = assumed ? FOCUS_TARGET_MIN : focusPerDay;
  const useHard = assumed ? HARD_TARGET : hardPerDay;
  const start = momentumNow(run);
  let up = start, down = start, stoppedOn = down < 0.5 ? 0 : -1;
  for (let d = 1; d <= days; d++) {
    up = Math.max(0, Math.min(CEILING, up * FRICTION + GAIN * curveFor(useRate)));
    down = Math.max(0, down * FRICTION * EMPTY_WIPE);
    if (stoppedOn < 0 && down < 0.5) stoppedOn = d;
  }
  return {
    days,
    rate,
    from,
    assumed,
    push: {
      momentum: +up.toFixed(1),
      /* Days kept, not days elapsed: at his own rate the chain grows by the
         share of days he actually keeps, and claiming every one of them would
         be the only invented figure on the screen. */
      chain: chainNow + Math.round(days * useKept),
      tasks: Math.round(useTasks * days),
      focusMin: Math.round(useFocus * days),
      hard: Math.round(useHard * days)
    },
    drift: { momentum: +down.toFixed(1), chain: 0, tasks: 0, focusMin: 0, hard: 0 },
    stoppedOn: stoppedOn < 0 ? days : stoppedOn
  };
}
function daysBetween(from, to) {
  const a = /* @__PURE__ */ new Date(`${from}T00:00:00`), b = /* @__PURE__ */ new Date(`${to}T00:00:00`);
  return Math.round((b.getTime() - a.getTime()) / 864e5);
}
export {
  CAPS,
  CEILING,
  EMPTY_WIPE,
  FOCUS_TARGET_MIN,
  FRICTION,
  GAIN,
  HABIT_TARGET,
  HARD_MIN_DAYS,
  HARD_TARGET,
  KEPT_AT,
  OUTREACH_FROM,
  OUTREACH_TARGET,
  POINTS,
  SLEEP_TARGET_H,
  STATES,
  STEPS_TARGET,
  TASK_TARGET,
  WEIGHTS,
  chainOf,
  curveFor,
  daysBetween,
  momentumNow,
  momentumRun,
  project,
  rollUp,
  stateFor
};
