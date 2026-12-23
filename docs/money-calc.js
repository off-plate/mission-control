// mc/src/compassCalc.ts
var iso = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
var todayISO = () => iso(/* @__PURE__ */ new Date());
function addMonths(d, n) {
  const r = new Date(d);
  r.setMonth(r.getMonth() + n);
  return r;
}
function clampDay(year, month, day) {
  const last = new Date(year, month + 1, 0).getDate();
  return Math.min(day, last);
}
function relativeDay(isoDate) {
  const today = /* @__PURE__ */ new Date();
  const d = new Date(isoDate);
  const diff = Math.round(
    (new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime() - new Date(today.getFullYear(), today.getMonth(), today.getDate()).getTime()) / 864e5
  );
  if (diff === 0) return "Today";
  if (diff === -1) return "Yesterday";
  if (diff === 1) return "Tomorrow";
  return new Date(isoDate).toLocaleDateString("en-GB", { day: "numeric", month: "short" });
}
function monthKey(d) {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`;
}
var CYCLE_START_DAY = 14;
function cycleForKey(key) {
  const [y, m] = key.split("-").map(Number);
  const start = new Date(y, m - 1, clampDay(y, m - 1, CYCLE_START_DAY));
  const end = new Date(y, m, clampDay(y, m, CYCLE_START_DAY));
  const dm = (d) => d.toLocaleDateString("en-GB", { day: "numeric", month: "short" });
  const label = start.getFullYear() === end.getFullYear() ? `${dm(start)} \u2013 ${dm(end)} ${end.getFullYear()}` : `${dm(start)} ${start.getFullYear()} \u2013 ${dm(end)} ${end.getFullYear()}`;
  return { start, end, key, label };
}
function cycleKeyOn(d) {
  const anchor = new Date(d.getFullYear(), d.getMonth(), clampDay(d.getFullYear(), d.getMonth(), CYCLE_START_DAY));
  return iso(d) < iso(anchor) ? monthKey(new Date(d.getFullYear(), d.getMonth() - 1, 1)) : monthKey(d);
}
function addMonthsToKey(key, n) {
  const [y, m] = key.split("-").map(Number);
  return monthKey(new Date(y, m - 1 + n, 1));
}
function activeCycleKey(profile) {
  const stored = profile?.settings?.active_cycle;
  return typeof stored === "string" && /^\d{4}-\d{2}$/.test(stored) ? stored : cycleKeyOn(/* @__PURE__ */ new Date());
}
function occurrenceInWindow(c, day) {
  const c1 = new Date(c.start.getFullYear(), c.start.getMonth(), clampDay(c.start.getFullYear(), c.start.getMonth(), day));
  if (iso(c1) >= iso(c.start) && iso(c1) < iso(c.end)) return c1;
  const c2 = new Date(c.end.getFullYear(), c.end.getMonth(), clampDay(c.end.getFullYear(), c.end.getMonth(), day));
  if (iso(c2) >= iso(c.start) && iso(c2) < iso(c.end)) return c2;
  return null;
}
function recurringDueInCycle(r, c) {
  if (!r.is_active) return false;
  const s = iso(c.start), e = iso(c.end);
  if (r.start_on >= e) return false;
  if (r.end_on && r.end_on < s) return false;
  if (r.cadence === "monthly") return !!occurrenceInWindow(c, r.day_of_month ?? c.start.getDate());
  if (r.cadence === "weekly") return true;
  if (r.cadence === "yearly") {
    const m = (r.month_of_year ?? 1) - 1;
    const day = r.day_of_month ?? 1;
    const o1 = new Date(c.start.getFullYear(), m, clampDay(c.start.getFullYear(), m, day));
    const o2 = new Date(c.end.getFullYear(), m, clampDay(c.end.getFullYear(), m, day));
    return iso(o1) >= s && iso(o1) < e || iso(o2) >= s && iso(o2) < e;
  }
  return false;
}
function cycleChecklist(recurring2, planned, debts, tx, c, income, dismissed = /* @__PURE__ */ new Set()) {
  const s = iso(c.start), e = iso(c.end);
  const inWin = (t) => t.occurred_on >= s && t.occurred_on < e;
  const items = [];
  for (const r of recurring2) {
    if (r.kind === "income" || r.kind === "debt_payment") continue;
    if (!recurringDueInCycle(r, c)) continue;
    const matches = tx.filter((t) => t.recurring_id === r.id && inWin(t));
    items.push({
      id: r.id,
      source: "fixed",
      name: r.name,
      amount: r.amount,
      kind: r.kind,
      priority: r.priority ?? "mandatory",
      dueOn: r.day_of_month ? iso(occurrenceInWindow(c, r.day_of_month) ?? c.start) : null,
      paid: matches.length > 0,
      paidTxId: matches[0]?.id ?? null,
      overdue: false,
      categoryId: r.category_id ?? null,
      debtId: r.debt_id ?? null,
      goalId: r.goal_id ?? null,
      link: { recurring_id: r.id }
    });
  }
  for (const p of planned) {
    if (!p.due_on) continue;
    const matches = tx.filter((t) => t.planned_id === p.id);
    const paid = matches.length > 0;
    const inThisCycle = p.due_on >= s && p.due_on < e;
    const overdue = p.due_on < s && !paid;
    if (!inThisCycle && !overdue) continue;
    if (!inThisCycle && overdue && dismissed.has(p.id)) continue;
    items.push({
      id: p.id,
      source: "adhoc",
      name: p.name,
      amount: p.amount,
      kind: p.kind,
      priority: p.priority ?? "mandatory",
      dueOn: p.due_on,
      paid,
      paidTxId: matches[0]?.id ?? null,
      overdue,
      categoryId: p.category_id ?? null,
      debtId: null,
      goalId: null,
      link: { planned_id: p.id }
    });
  }
  for (const p of planned) {
    if (p.due_on) continue;
    if (!p.cycle_start || p.cycle_start < s || p.cycle_start >= e) continue;
    const matches = tx.filter((t) => t.planned_id === p.id);
    items.push({
      id: p.id,
      source: "unreasonable",
      name: p.name,
      amount: p.amount,
      kind: "expense",
      priority: p.priority ?? "optional",
      dueOn: null,
      paid: matches.length > 0,
      paidTxId: matches[0]?.id ?? null,
      overdue: false,
      categoryId: null,
      debtId: null,
      goalId: null,
      tag: p.tag ?? null,
      link: { planned_id: p.id }
    });
  }
  for (const d of debts) {
    if (d.status !== "active" || d.monthly_payment <= 0) continue;
    const dueOn = d.due_day != null ? iso(occurrenceInWindow(c, d.due_day) ?? c.start) : null;
    const matches = tx.filter((t) => t.kind === "debt_payment" && t.debt_id === d.id && inWin(t));
    items.push({
      id: `debt:${d.id}`,
      source: "fixed",
      name: d.name,
      amount: d.monthly_payment,
      kind: "debt_payment",
      priority: "mandatory",
      dueOn,
      paid: matches.length > 0,
      paidTxId: matches[0]?.id ?? null,
      overdue: false,
      categoryId: null,
      debtId: d.id,
      goalId: null,
      link: {}
    });
  }
  items.sort((a, b) => Number(b.overdue) - Number(a.overdue) || Number(a.paid) - Number(b.paid) || (a.dueOn ?? "").localeCompare(b.dueOn ?? ""));
  const mandatory = items.filter((i) => i.priority === "mandatory");
  const mandatoryTotal = mandatory.reduce((sum, i) => sum + i.amount, 0);
  const surplusThisCycle = income != null ? income - mandatoryTotal : 0;
  return { items, mandatoryTotal, surplusThisCycle };
}
function resolveCycleIncome(cycle, cycleIncome) {
  const s = iso(cycle.start), e = iso(cycle.end);
  const entries = cycleIncome.filter((ci) => ci.cycle_start >= s && ci.cycle_start < e);
  const amount = entries.reduce((sum, ci) => sum + (ci.expected_income || 0), 0);
  return { amount, entries };
}
function cycleFree(recurring2, planned, debts, transactions, cycle, income, skips = [], dismissed = /* @__PURE__ */ new Set(), carryover = 0) {
  const chk = cycleChecklist(recurring2, planned, debts, transactions, cycle, income, dismissed);
  const live = chk.items.filter((i) => !skips.includes(i.id));
  const sum = (f) => live.filter(f).reduce((acc, i) => acc + i.amount, 0);
  const paidTotal = sum((i) => i.paid);
  const recurringOut = sum((i) => i.source === "fixed" && i.kind !== "debt_payment" && !i.paid);
  const debtOut = sum((i) => i.kind === "debt_payment" && !i.paid);
  const unexpectedOut = sum((i) => i.source === "adhoc" && !i.paid);
  const unreasonableOut = sum((i) => i.source === "unreasonable" && !i.paid);
  const comingIn = income - paidTotal;
  const committed = recurringOut + debtOut + unexpectedOut + unreasonableOut;
  return { income, comingIn, paidTotal, recurringOut, debtOut, unexpectedOut, unreasonableOut, carryover, committed, free: comingIn + carryover - committed };
}
function payoffMonths(balance, monthlyPayment, annualRatePct = 0) {
  if (balance <= 0) return 0;
  if (monthlyPayment <= 0) return Infinity;
  const r = annualRatePct / 100 / 12;
  if (r === 0) return Math.ceil(balance / monthlyPayment);
  if (monthlyPayment <= balance * r) return Infinity;
  const n = Math.log(monthlyPayment / (monthlyPayment - balance * r)) / Math.log(1 + r);
  return Math.ceil(n);
}
function debtView(debt, tx) {
  const paid = tx.filter((t) => t.kind === "debt_payment" && t.debt_id === debt.id && t.occurred_on >= debt.start_on).reduce((s, t) => s + t.amount, 0);
  const remaining = Math.max(0, debt.principal_start - paid);
  const start = debt.principal_start || 1;
  const progress = Math.min(1, paid / start);
  const monthsLeft = remaining <= 0 ? 0 : payoffMonths(remaining, debt.monthly_payment, debt.interest_rate);
  const payoffDate = monthsLeft === Infinity || remaining <= 0 ? null : addMonths(/* @__PURE__ */ new Date(), monthsLeft);
  return { debt, paid, remaining, progress, monthsLeft, payoffDate };
}
function debtFreeView(debts, tx) {
  const active = debts.filter((d) => d.status === "active");
  const open = active.map((d) => ({ debt: d, view: debtView(d, tx) })).filter((x) => x.view.remaining > 0);
  if (open.length === 0) return { freeDate: null, freeMonths: 0, stalled: [] };
  const stalled = open.filter((x) => x.view.monthsLeft === Infinity).map((x) => x.debt);
  if (stalled.length > 0) return { freeDate: null, freeMonths: Infinity, stalled };
  let freeMonths = 0;
  let freeDate = null;
  for (const x of open) {
    if (x.view.monthsLeft > freeMonths) {
      freeMonths = x.view.monthsLeft;
      freeDate = x.view.payoffDate;
    }
  }
  return { freeDate, freeMonths, stalled: [] };
}
function totalDebt(debts, tx) {
  return debts.filter((d) => d.status === "active").reduce((s, d) => s + debtView(d, tx).remaining, 0);
}
function debtFreedom(debts, tx) {
  const baseline = debts.filter((d) => d.status === "active").reduce((s, d) => s + (d.original_amount ?? d.principal_start), 0);
  const owed = totalDebt(debts, tx);
  const paid = Math.max(0, baseline - owed);
  const pct = baseline > 0 ? paid / baseline : 1;
  return { baseline, paid, owed, pct };
}
function debtRunway(debts, tx) {
  const open = debts.filter((d) => d.status === "active").map((d) => ({ d, view: debtView(d, tx) })).filter((x) => x.view.remaining > 0);
  const paying = open.filter((x) => x.d.monthly_payment > 0);
  const startTotal = paying.reduce((s, x) => s + x.d.monthly_payment, 0);
  if (open.length === 0) return { milestones: [], startTotal: 0, debtFreeMonth: null, debtFreeDate: null };
  const finishes = paying.map((x) => ({ debtId: x.d.id, debtName: x.d.name, freed: x.d.monthly_payment, month: x.view.monthsLeft })).filter((f) => f.month !== Infinity && f.month > 0).sort((a, b) => a.month - b.month);
  let total = startTotal;
  const milestones = finishes.map((f) => {
    total = Math.max(0, total - f.freed);
    return { monthIndex: f.month, date: addMonths(/* @__PURE__ */ new Date(), f.month), debtId: f.debtId, debtName: f.debtName, freed: f.freed, totalAfter: total };
  });
  const allPayable = finishes.length === open.length;
  const last = milestones[milestones.length - 1];
  return {
    milestones,
    startTotal,
    debtFreeMonth: allPayable ? last?.monthIndex ?? null : null,
    debtFreeDate: allPayable ? last?.date ?? null : null
  };
}

// mc/src/revolutinsights.ts
var czk = (n, signed = false) => {
  const r = Math.round(Math.abs(n));
  const s = r.toLocaleString("cs-CZ");
  return `${signed ? n < 0 ? "-" : n > 0 ? "+" : "" : n < 0 && r !== 0 ? "-" : ""}${s}\xA0K\u010D`;
};
var addDays = (day, n) => {
  const d = /* @__PURE__ */ new Date(day + "T12:00:00Z");
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
};
var daysBetween = (a, b) => Math.round((Date.parse(b + "T12:00:00Z") - Date.parse(a + "T12:00:00Z")) / 864e5);
var cap = (s) => s.charAt(0).toUpperCase() + s.slice(1);
var niceDay = (d) => (/* @__PURE__ */ new Date(d + "T12:00:00Z")).toLocaleDateString("en-GB", { day: "numeric", month: "long", timeZone: "UTC" });
var WEEKDAYS = ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday", "Sunday"];
var weekdayOf = (day) => ((/* @__PURE__ */ new Date(day + "T12:00:00Z")).getUTCDay() + 6) % 7;
var isReal = (r) => !r.internal && (r.state === "COMPLETED" || r.state === "PENDING");
var inRange = (r, from, to) => r.day >= from && r.day <= to;
var isInvest = (r) => r.category === "investing";
var isRefund = (r) => r.category === "refund" && r.amount > 0;
var outOf = (r) => isInvest(r) ? 0 : r.amount < 0 ? -r.amount : isRefund(r) ? -r.amount : 0;
function totals(rows, from, to) {
  let income = 0, spending = 0, invested = 0;
  for (const r of rows) {
    if (!isReal(r) || !inRange(r, from, to)) continue;
    if (isInvest(r)) {
      invested += -r.amount;
      continue;
    }
    spending += outOf(r);
    if (r.amount > 0 && !isRefund(r)) income += r.amount;
  }
  const days = daysBetween(from, to) + 1;
  return { income, spending, invested, net: income - spending - invested, days, avgDaily: spending / Math.max(days, 1) };
}
function categories(rows, from, to, prevFrom, prevTo) {
  const cur = /* @__PURE__ */ new Map();
  const prev = /* @__PURE__ */ new Map();
  for (const r of rows) {
    if (!isReal(r)) continue;
    const o = outOf(r);
    if (!o && !isRefund(r)) continue;
    if (inRange(r, from, to)) {
      const c = cur.get(r.category) ?? { s: 0, n: 0 };
      c.s += o;
      c.n++;
      cur.set(r.category, c);
    } else if (inRange(r, prevFrom, prevTo)) prev.set(r.category, (prev.get(r.category) ?? 0) + o);
  }
  const total = [...cur.values()].filter((c) => c.s > 0).reduce((s, c) => s + c.s, 0) || 1;
  return [...cur.entries()].filter(([, c]) => c.s > 0).map(([category, c]) => {
    const p = prev.get(category) ?? 0;
    return { category, spending: c.s, share: c.s / total, prev: p, deltaPct: p > 0 ? (c.s - p) / p : null, n: c.n };
  }).sort((a, b) => b.spending - a.spending);
}
function merchants(rows, from, to, max = 10) {
  const m = /* @__PURE__ */ new Map();
  for (const r of rows) {
    if (!isReal(r) || !inRange(r, from, to) || r.amount >= 0 || isInvest(r)) continue;
    const key = r.description.trim().toLowerCase();
    const e = m.get(key) ?? { name: r.description.trim(), total: 0, n: 0, avg: 0 };
    e.total += -r.amount;
    e.n++;
    m.set(key, e);
  }
  return [...m.values()].map((e) => ({ ...e, avg: e.total / e.n })).sort((a, b) => b.total - a.total).slice(0, max);
}
var merchantsAll = (rows, from, to) => merchants(rows, from, to, 1e3);
function biggest(rows, from, to, max = 8) {
  return rows.filter((r) => isReal(r) && inRange(r, from, to) && r.amount < 0 && !isInvest(r)).sort((a, b) => a.amount - b.amount).slice(0, max).map((r) => ({ day: r.day, description: r.description.trim(), amount: -r.amount, category: r.category }));
}
function pattern(rows, from, to) {
  const weekday = WEEKDAYS.map((name) => ({ name, spending: 0, n: 0 }));
  const hours = new Array(24).fill(0);
  const night = /* @__PURE__ */ new Set();
  let nightSpending = 0;
  for (const r of rows) {
    if (!isReal(r) || !inRange(r, from, to) || r.amount >= 0 || isInvest(r)) continue;
    const w = weekday[weekdayOf(r.day)];
    w.spending += -r.amount;
    w.n++;
    const h = Number(r.started.slice(11, 13));
    if (h >= 0 && h < 24) hours[h] += -r.amount;
    if (h < 5) {
      night.add(r.day);
      nightSpending += -r.amount;
    }
  }
  return { weekday, hours, nightDays: night.size, nightSpending };
}
function recurring(rows, asOf) {
  const groups = /* @__PURE__ */ new Map();
  for (const r of rows) {
    if (!isReal(r) || r.amount >= 0 || isInvest(r) || r.day < addDays(asOf, -400)) continue;
    const key = r.description.trim().toLowerCase();
    const g = groups.get(key) ?? [];
    g.push(r);
    groups.set(key, g);
  }
  const out = [];
  const median = (xs) => {
    const s = [...xs].sort((a, b) => a - b);
    return s[Math.floor(s.length / 2)];
  };
  for (const g of groups.values()) {
    if (g.length < 3) continue;
    g.sort((a, b) => a.day.localeCompare(b.day));
    const gaps = [];
    for (let i = 1; i < g.length; i++) gaps.push(daysBetween(g[i - 1].day, g[i].day));
    const mg = median(gaps);
    if (mg < 25 || mg > 35) continue;
    const amt = median(g.map((r) => -r.amount));
    const close = g.filter((r) => Math.abs(-r.amount - amt) <= amt * 0.2).length;
    if (close / g.length < 0.7) continue;
    const last = g[g.length - 1].day;
    if (daysBetween(last, asOf) > 45) continue;
    out.push({ name: g[0].description.trim(), monthly: amt, n: g.length, last, yearly: amt * 12 });
  }
  return out.sort((a, b) => b.monthly - a.monthly);
}
function balanceSeries(rows, from, to) {
  const sorted = rows.filter((r) => r.balance !== null).sort((a, b) => a.started.localeCompare(b.started));
  const last = /* @__PURE__ */ new Map();
  const out = [];
  let i = 0;
  const first = sorted.length ? sorted[0].day : to;
  for (let d = first < from ? from : first; d <= to; d = addDays(d, 1)) {
    while (i < sorted.length && sorted[i].day <= d) {
      last.set(sorted[i].product, sorted[i].balance);
      i++;
    }
    if (d < from) continue;
    let total = 0;
    for (const v of last.values()) total += v;
    out.push({ day: d, total });
  }
  return out;
}
function monthly(rows, asOf, count = 12) {
  const keys = [];
  const [y, m] = asOf.split("-").map(Number);
  for (let k = count - 1; k >= 0; k--) {
    const d = new Date(Date.UTC(y, m - 1 - k, 1));
    keys.push(d.toISOString().slice(0, 7));
  }
  const by = new Map(keys.map((k) => [k, { month: k, income: 0, spending: 0, invested: 0, net: 0 }]));
  for (const r of rows) {
    if (!isReal(r)) continue;
    const e = by.get(r.day.slice(0, 7));
    if (!e) continue;
    if (isInvest(r)) {
      e.invested += -r.amount;
      continue;
    }
    e.spending += outOf(r);
    if (r.amount > 0 && !isRefund(r)) e.income += r.amount;
  }
  for (const e of by.values()) e.net = e.income - e.spending - e.invested;
  return keys.map((k) => by.get(k));
}
function frequent(rows, from, to, max = 8) {
  const m = /* @__PURE__ */ new Map();
  for (const r of rows) {
    if (!isReal(r) || !inRange(r, from, to) || r.amount >= 0 || isInvest(r)) continue;
    const key = r.description.trim().toLowerCase();
    const e = m.get(key) ?? { name: r.description.trim(), total: 0, n: 0, avg: 0 };
    e.total += -r.amount;
    e.n++;
    m.set(key, e);
  }
  return [...m.values()].filter((e) => e.n >= 2).map((e) => ({ ...e, avg: e.total / e.n })).sort((a, b) => b.n - a.n || b.total - a.total).slice(0, max);
}
function cuts(a, days) {
  const perMonth = (n) => n * 30 / Math.max(days, 1);
  const out = [];
  for (const r of a.recurring.filter((x) => x.monthly <= 3e3).slice(0, 6)) {
    out.push({ id: "rec:" + r.name, title: `Review ${r.name}`, detail: `Charged about monthly, ${czk(r.monthly)} a time. That is ${czk(r.yearly)} a year.`, monthly: r.monthly });
  }
  for (const c of a.cats) {
    if (c.category !== "betting" && c.deltaPct !== null && c.prev >= 500 && c.n >= 3 && c.deltaPct >= 0.25 && c.spending - c.prev >= 300) {
      out.push({ id: "up:" + c.category, title: `${cap(c.category)} went up ${Math.round(c.deltaPct * 100)}%`, detail: `${czk(c.spending)} now against ${czk(c.prev)} in the period before. Back to that level frees ${czk(perMonth(c.spending - c.prev))} a month.`, monthly: perMonth(c.spending - c.prev) });
    }
  }
  const bet = a.cats.find((c) => c.category === "betting");
  if (bet && bet.spending > 0) out.push({ id: "betting", title: "Betting", detail: `${czk(bet.spending)} over ${bet.n} payments in this period, ${Math.round(bet.share * 100)}% of spending.`, monthly: perMonth(bet.spending) });
  if (a.pattern.nightSpending > 0) out.push({ id: "night", title: "Midnight to 5 am spending", detail: `${czk(a.pattern.nightSpending)} on ${a.pattern.nightDays} ${a.pattern.nightDays === 1 ? "day" : "days"}. A rule of no card after midnight removes it.`, monthly: perMonth(a.pattern.nightSpending) });
  const recNames = new Set(a.recurring.map((r) => r.name.trim().toLowerCase()));
  for (const m of a.merchants.filter((x) => x.n >= 6 && x.avg < 400 && !recNames.has(x.name.trim().toLowerCase())).slice(0, 3)) {
    out.push({ id: "often:" + m.name, title: `${m.name}, ${m.n} times`, detail: `${czk(m.total)} in small payments, ${czk(m.avg)} on average. Halving the visits frees ${czk(perMonth(m.total / 2))} a month.`, monthly: perMonth(m.total / 2) });
  }
  return out.filter((c) => c.monthly >= 50).sort((x, y) => y.monthly - x.monthly);
}
function analyse(rows, asOf, days) {
  const to = asOf, from = addDays(asOf, -(days - 1));
  const prevTo = addDays(from, -1), prevFrom = addDays(prevTo, -(days - 1));
  const cur = totals(rows, from, to), prev = totals(rows, prevFrom, prevTo);
  const cats = categories(rows, from, to, prevFrom, prevTo);
  const ms = merchants(rows, from, to), big = biggest(rows, from, to), pat = pattern(rows, from, to);
  const rec = recurring(rows, asOf);
  const bal = balanceSeries(rows, from, to);
  const lines = [];
  const pct = (a, b) => Math.round(Math.abs(a - b) / b * 100);
  if (prev.spending > 0 && cur.spending > 0) lines.push(`Spending is ${pct(cur.spending, prev.spending)}% ${cur.spending >= prev.spending ? "higher" : "lower"} than the ${days} days before (${czk(cur.spending)} against ${czk(prev.spending)}).`);
  if (cur.income > 0 || cur.spending > 0) {
    lines.push(cur.net >= 0 ? `Your balance grew by ${czk(cur.net)} (income ${czk(cur.income)}, spending ${czk(cur.spending)}${cur.invested ? `, invested ${czk(cur.invested)}` : ""}).` : `Your balance fell by ${czk(-cur.net)}: ${czk(cur.spending)} spent against ${czk(cur.income)} that came in${cur.invested ? `, plus ${czk(cur.invested)} invested` : ""}.`);
  }
  if (cats[0]) lines.push(`${cap(cats[0].category)} is the biggest category: ${czk(cats[0].spending)}, ${Math.round(cats[0].share * 100)}% of spending.`);
  const bet = cats.find((c) => c.category === "betting");
  if (bet && cats[0].category !== "betting") lines.push(`Betting: ${czk(bet.spending)} over ${bet.n} payments, ${Math.round(bet.share * 100)}% of spending.`);
  if (big[0]) lines.push(`Biggest single payment: ${big[0].description} for ${czk(big[0].amount)} on ${niceDay(big[0].day)}.`);
  const busiest = [...pat.weekday].sort((a, b) => b.spending - a.spending)[0];
  if (busiest && busiest.spending > 0) lines.push(`${busiest.name} is the heaviest spending day of the week (${czk(busiest.spending)} in this period). You average ${czk(cur.avgDaily)} a day.`);
  if (pat.nightDays > 0) lines.push(`${pat.nightDays} ${pat.nightDays === 1 ? "day" : "days"} with spending between midnight and 5 am, ${czk(pat.nightSpending)} in total.`);
  if (rec.length) lines.push(`${rec.length} recurring ${rec.length === 1 ? "payment" : "payments"} found, about ${czk(rec.reduce((s, r) => s + r.monthly, 0))} a month.`);
  const often = frequent(rows, from, to);
  const ideas = cuts({ cur, cats, merchants: [...merchantsAll(rows, from, to)], recurring: rec, pattern: pat }, days);
  return { cur, prev, cats, merchants: ms, frequent: often, cuts: ideas, biggest: big, pattern: pat, recurring: rec, balance: bal, months: monthly(rows, asOf, 12), lines, from, to, prevFrom, prevTo };
}

// mc/src/money/calc.ts
var PARTS = [
  { id: "saved", name: "Saved" },
  { id: "bills", name: "Bills paid" },
  { id: "debt", name: "Debt paid" },
  { id: "spent", name: "Spent" },
  { id: "due", name: "Still due" },
  { id: "left", name: "Left at payday" }
];
var GENERIC = new Set("loan bank card credit debt plan home house insurance payment pay bill fee rent demo car mobile phone tarif premium code office space monthly splatka pujcka uver pojisteni pojistne platba poplatek najem pravidelne mesicni dluh".split(" "));
var words = (s) => s.toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "").split(/[^a-z0-9]+/).filter((w) => w.length > 1);
function inStatement(paid, rows, from, to) {
  const out = rows.filter((r) => isReal(r) && r.amount < 0 && r.category !== "investing" && r.day >= from && r.day <= to);
  const used = /* @__PURE__ */ new Set();
  const off = (i, r) => Math.abs(-r.amount - i.amount);
  const named = (i, r) => {
    const need = words(i.name).filter((w) => !GENERIC.has(w) && !/^\d+$/.test(w)), has = words(r.description);
    return need.length > 0 && need.every((w) => has.includes(w));
  };
  let sum = 0;
  const take = (list, fits) => list.filter((i) => {
    const hit = out.filter((r) => !used.has(r) && fits(i, r)).sort((a, b) => off(i, a) - off(i, b))[0];
    if (!hit) return true;
    used.add(hit);
    sum += i.amount;
    return false;
  });
  const rest = take(take(paid, (i, r) => off(i, r) <= 1 && named(i, r)), (i, r) => off(i, r) <= 1);
  take(rest, (i, r) => off(i, r) <= i.amount * 0.25 && named(i, r));
  return sum;
}
function split(o) {
  const live = o.items.filter((i) => !o.skips.includes(i.id));
  const sum = (f) => live.filter(f).reduce((s, i) => s + i.amount, 0);
  const bills = sum((i) => i.paid && i.kind === "expense" && i.source !== "unreasonable");
  const debt = sum((i) => i.paid && i.kind === "debt_payment");
  const savedItems = sum((i) => i.paid && i.kind === "saving");
  const due = sum((i) => !i.paid && i.source !== "unreasonable");
  const impulse = sum((i) => i.source === "unreasonable");
  let pocketMoves = 0, invested = 0, statementSpent = 0, counted = 0;
  if (o.rows && o.from <= o.to) {
    for (const r of o.rows) {
      if (r.day < o.from || r.day > o.to || r.state !== "COMPLETED" || !r.internal || r.product === "Current") continue;
      pocketMoves += r.amount;
    }
    const t = totals(o.rows, o.from, o.to);
    invested = t.invested;
    statementSpent = t.spending;
    counted = inStatement(live.filter((i) => i.paid && i.source !== "unreasonable" && i.kind !== "saving"), o.rows, o.from, o.to);
  }
  const saved = Math.max(0, Math.max(savedItems, pocketMoves + invested));
  const spent = Math.max(impulse, statementSpent - counted);
  const total = o.income + o.carry;
  return { income: o.income, carry: o.carry, total, saved, pocketMoves, invested, savedItems, bills, debt, spent, statementSpent, impulse, due, left: total - saved - bills - debt - spent - due };
}
var cap2 = (s) => s.charAt(0).toUpperCase() + s.slice(1);
var WEEKDAY_PLURAL = ["Mondays", "Tuesdays", "Wednesdays", "Thursdays", "Fridays", "Saturdays", "Sundays"];
var SMALL = 250;
function habits(rows, a, days) {
  const out = [];
  const spend = a.cur.spending;
  if (spend <= 0) return out;
  const share = (n) => Math.round(n / spend * 100);
  let smallN = 0, smallSum = 0;
  for (const r of rows) {
    if (!isReal(r) || r.day < a.from || r.day > a.to || r.amount >= 0 || r.category === "investing") continue;
    if (-r.amount < SMALL) {
      smallN++;
      smallSum += -r.amount;
    }
  }
  if (smallN >= 8) out.push({ id: "small", amount: smallSum, text: `${smallN} payments under ${czk(SMALL)} added up to ${czk(smallSum)}, ${share(smallSum)}% of all spending.` });
  const top = a.frequent[0];
  if (top && top.n >= 4) out.push({ id: "often", amount: top.total, text: `${top.name} ${top.n} times, about once every ${Math.max(1, Math.round(days / top.n))} days, ${czk(top.total)} in total.` });
  if (a.pattern.nightDays > 0) out.push({ id: "night", amount: a.pattern.nightSpending, text: `Spending after midnight on ${a.pattern.nightDays} ${a.pattern.nightDays === 1 ? "night" : "nights"}, ${czk(a.pattern.nightSpending)} in total.` });
  const wk = a.pattern.weekday;
  const heavy = wk.map((w, i) => ({ ...w, i })).sort((x, y) => y.spending - x.spending)[0];
  if (heavy && heavy.spending > spend / 7 * 1.5 && heavy.n >= 3) out.push({ id: "day", amount: heavy.spending, text: `${WEEKDAY_PLURAL[heavy.i]} carry ${share(heavy.spending)}% of spending, ${czk(heavy.spending)}, against ${czk(spend / 7)} on an average day of the week.` });
  const rising = a.cats.filter((c) => c.prev >= 500 && c.deltaPct !== null && c.deltaPct >= 0.25 && c.spending - c.prev >= 300).sort((x, y) => y.spending - y.prev - (x.spending - x.prev))[0];
  if (rising) out.push({ id: "up", amount: rising.spending - rising.prev, text: `${cap2(rising.category)} is up ${Math.round(rising.deltaPct * 100)}% on the ${days} days before, ${czk(rising.spending)} against ${czk(rising.prev)}.` });
  out.push({ id: "pace", amount: a.cur.avgDaily, text: `${czk(a.cur.avgDaily)} a day on average, about ${czk(a.cur.avgDaily * 30)} a month at this pace.` });
  return out;
}
function frequentCategory(a, days) {
  const c = [...a.cats].sort((x, y) => y.n - x.n)[0];
  if (!c || c.n < 3) return null;
  return `${cap2(c.category)} is paid most often: ${c.n} times in ${days} days, ${czk(c.spending / c.n)} a time.`;
}

// mc/src/debtimport.ts
function parseAmount(text) {
  let t = text.replace(/\s/g, "");
  if (/,\d{1,2}$/.test(t)) t = t.replace(/\./g, "").replace(",", ".");
  else t = t.replace(/[.,]/g, "");
  const n = Number(t);
  return Number.isFinite(n) && n > 0 ? Math.round(n) : null;
}
function parseDebtLines(text) {
  const rows = [];
  for (const raw of text.split(/\r?\n/)) {
    const line = raw.trim();
    if (!line) continue;
    const m = line.match(/(\d[\d\s.,]*)\s*(?:kč|kc|czk|,-)?\.?\s*$/i);
    if (!m || m.index === void 0) {
      rows.push({ name: line, amount: null, raw: line });
      continue;
    }
    const name = line.slice(0, m.index).replace(/[\s:;=|,–—-]+$/, "").trim();
    rows.push({ name: name || line, amount: name ? parseAmount(m[1]) : null, raw: line });
  }
  return rows;
}
export {
  CYCLE_START_DAY,
  PARTS,
  SMALL,
  activeCycleKey,
  addDays,
  addMonths,
  addMonthsToKey,
  analyse,
  clampDay,
  cycleChecklist,
  cycleForKey,
  cycleFree,
  cycleKeyOn,
  czk,
  debtFreeView,
  debtFreedom,
  debtRunway,
  debtView,
  frequentCategory,
  habits,
  isReal,
  iso,
  monthKey,
  parseDebtLines,
  payoffMonths,
  recurringDueInCycle,
  relativeDay,
  resolveCycleIncome,
  split,
  todayISO,
  totalDebt,
  totals
};
