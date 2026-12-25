/* ===================== the Invoices page (V1 src/invoicespage.tsx + src/invoices/*) =====================
   Data: his invoice tables (mc_invoices, mc_invoice_contacts, mc_invoice_accounts, mc_invoice_settings) merged
   with the app's own copy in the state blob, exactly as the connector's tools-invoices.ts load() does. Every change
   is a connector operation through core.op(..., { server: true }): create_invoice, update_invoice,
   set_invoice_status, delete_invoice, save_invoice_contact. Signed out, the same pure functions
   (core.M.ops_invoices) run on an invented demo copy. */
import { core } from './core.js?v=250841x'

/* ---------- V1 src/qr.ts and src/invoicecalc.ts, transpiled unchanged ---------- */
const ECC_PER_BLOCK = [-1, 10, 16, 26, 18, 24, 16, 18, 22, 22, 26, 30, 22, 22, 24, 24, 28, 28, 26, 26, 26];
const BLOCKS = [-1, 1, 1, 1, 2, 2, 4, 4, 4, 5, 5, 5, 8, 9, 9, 10, 10, 11, 13, 14, 16];
const rawModules = (v) => {
  let r = (16 * v + 128) * v + 64;
  if (v >= 2) {
    const n = Math.floor(v / 7) + 2;
    r -= (25 * n - 10) * n - 55;
    if (v >= 7) r -= 36;
  }
  return r;
};
const dataCodewords = (v) => Math.floor(rawModules(v) / 8) - ECC_PER_BLOCK[v] * BLOCKS[v];
const gfMul = (x, y) => {
  let z = 0;
  for (let i = 7; i >= 0; i--) {
    z = z << 1 ^ (z >>> 7) * 285;
    z ^= (y >>> i & 1) * x;
  }
  return z;
};
function rsDivisor(degree) {
  const r = new Array(degree - 1).fill(0);
  r.push(1);
  let root = 1;
  for (let i = 0; i < degree; i++) {
    for (let j = 0; j < r.length; j++) {
      r[j] = gfMul(r[j], root);
      if (j + 1 < r.length) r[j] ^= r[j + 1];
    }
    root = gfMul(root, 2);
  }
  return r;
}
function rsRemainder(data, div) {
  const r = div.map(() => 0);
  for (const b of data) {
    const f = b ^ r.shift();
    r.push(0);
    div.forEach((c, i) => {
      r[i] ^= gfMul(c, f);
    });
  }
  return r;
}
function qrMatrix(text) {
  const bytes = Array.from(new TextEncoder().encode(text));
  let ver = 1;
  for (; ver <= 20; ver++) {
    const ccBits = ver < 10 ? 8 : 16;
    if (4 + ccBits + bytes.length * 8 <= dataCodewords(ver) * 8) break;
  }
  if (ver > 20) throw new Error("Too long for a QR code");
  const size = ver * 4 + 17;
  const cap = dataCodewords(ver) * 8;
  const bits = [];
  const put = (val, len) => {
    for (let i2 = len - 1; i2 >= 0; i2--) bits.push(val >>> i2 & 1);
  };
  put(4, 4);
  put(bytes.length, ver < 10 ? 8 : 16);
  for (const b of bytes) put(b, 8);
  put(0, Math.min(4, cap - bits.length));
  put(0, (8 - bits.length % 8) % 8);
  for (let pad = 236; bits.length < cap; pad ^= 236 ^ 17) put(pad, 8);
  const data = [];
  for (let i2 = 0; i2 < bits.length; i2 += 8) data.push(parseInt(bits.slice(i2, i2 + 8).join(""), 2));
  const nBlocks = BLOCKS[ver], eccLen = ECC_PER_BLOCK[ver];
  const raw = Math.floor(rawModules(ver) / 8);
  const nShort = nBlocks - raw % nBlocks, shortLen = Math.floor(raw / nBlocks);
  const div = rsDivisor(eccLen);
  const blocks = [];
  for (let i2 = 0, k = 0; i2 < nBlocks; i2++) {
    const dat = data.slice(k, k + shortLen - eccLen + (i2 < nShort ? 0 : 1));
    k += dat.length;
    const ecc = rsRemainder(dat, div);
    if (i2 < nShort) dat.push(0);
    blocks.push(dat.concat(ecc));
  }
  const words = [];
  for (let i2 = 0; i2 < blocks[0].length; i2++) {
    blocks.forEach((b, j) => {
      if (i2 !== shortLen - eccLen || j >= nShort) words.push(b[i2]);
    });
  }
  const mod = Array.from({ length: size }, () => new Array(size).fill(false));
  const fn = Array.from({ length: size }, () => new Array(size).fill(false));
  const set = (x, y, d) => {
    mod[y][x] = d;
    fn[y][x] = true;
  };
  for (let i2 = 0; i2 < size; i2++) {
    set(6, i2, i2 % 2 === 0);
    set(i2, 6, i2 % 2 === 0);
  }
  const finder = (cx, cy) => {
    for (let dy = -4; dy <= 4; dy++) for (let dx = -4; dx <= 4; dx++) {
      const x = cx + dx, y = cy + dy, d = Math.max(Math.abs(dx), Math.abs(dy));
      if (x >= 0 && x < size && y >= 0 && y < size) set(x, y, d !== 2 && d !== 4);
    }
  };
  finder(3, 3);
  finder(size - 4, 3);
  finder(3, size - 4);
  const align = [];
  if (ver > 1) {
    const n = Math.floor(ver / 7) + 2;
    const step = Math.ceil((ver * 4 + 4) / (n * 2 - 2)) * 2;
    align.push(6);
    for (let pos = size - 7; align.length < n; pos -= step) align.splice(1, 0, pos);
  }
  align.forEach((ax, i2) => align.forEach((ay, j) => {
    const last = align.length - 1;
    if (i2 === 0 && j === 0 || i2 === 0 && j === last || i2 === last && j === 0) return;
    for (let dy = -2; dy <= 2; dy++) for (let dx = -2; dx <= 2; dx++) set(ax + dx, ay + dy, Math.max(Math.abs(dx), Math.abs(dy)) !== 1);
  }));
  const format = (mask) => {
    const d = 0 << 3 | mask;
    let rem = d;
    for (let i2 = 0; i2 < 10; i2++) rem = rem << 1 ^ (rem >>> 9) * 1335;
    const b = (d << 10 | rem) ^ 21522;
    const bit = (i2) => (b >>> i2 & 1) !== 0;
    for (let i2 = 0; i2 <= 5; i2++) set(8, i2, bit(i2));
    set(8, 7, bit(6));
    set(8, 8, bit(7));
    set(7, 8, bit(8));
    for (let i2 = 9; i2 < 15; i2++) set(14 - i2, 8, bit(i2));
    for (let i2 = 0; i2 < 8; i2++) set(size - 1 - i2, 8, bit(i2));
    for (let i2 = 8; i2 < 15; i2++) set(8, size - 15 + i2, bit(i2));
    set(8, size - 8, true);
  };
  format(0);
  if (ver >= 7) {
    let rem = ver;
    for (let i2 = 0; i2 < 12; i2++) rem = rem << 1 ^ (rem >>> 11) * 7973;
    const b = ver << 12 | rem;
    for (let i2 = 0; i2 < 18; i2++) {
      const d = (b >>> i2 & 1) !== 0, a = size - 11 + i2 % 3, c = Math.floor(i2 / 3);
      set(a, c, d);
      set(c, a, d);
    }
  }
  let i = 0;
  for (let right = size - 1; right >= 1; right -= 2) {
    if (right === 6) right = 5;
    for (let vert = 0; vert < size; vert++) for (let j = 0; j < 2; j++) {
      const x = right - j, up = (right + 1 & 2) === 0, y = up ? size - 1 - vert : vert;
      if (!fn[y][x] && i < words.length * 8) {
        mod[y][x] = (words[i >>> 3] >>> 7 - (i & 7) & 1) !== 0;
        i++;
      }
    }
  }
  const MASKS = [
    (x, y) => (x + y) % 2 === 0,
    (_x, y) => y % 2 === 0,
    (x) => x % 3 === 0,
    (x, y) => (x + y) % 3 === 0,
    (x, y) => (Math.floor(x / 3) + Math.floor(y / 2)) % 2 === 0,
    (x, y) => x * y % 2 + x * y % 3 === 0,
    (x, y) => (x * y % 2 + x * y % 3) % 2 === 0,
    (x, y) => ((x + y) % 2 + x * y % 3) % 2 === 0
  ];
  const apply = (m) => {
    for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) if (!fn[y][x] && MASKS[m](x, y)) mod[y][x] = !mod[y][x];
  };
  const penalty = () => {
    let p = 0, dark = 0;
    for (let a = 0; a < size; a++) {
      let rx = 1, ry = 1;
      for (let b = 1; b < size; b++) {
        if (mod[a][b] === mod[a][b - 1]) {
          rx++;
          if (rx === 5) p += 3;
          else if (rx > 5) p++;
        } else rx = 1;
        if (mod[b][a] === mod[b - 1][a]) {
          ry++;
          if (ry === 5) p += 3;
          else if (ry > 5) p++;
        } else ry = 1;
      }
    }
    for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
      if (mod[y][x]) dark++;
      if (x < size - 1 && y < size - 1 && mod[y][x] === mod[y][x + 1] && mod[y][x] === mod[y + 1][x] && mod[y][x] === mod[y + 1][x + 1]) p += 3;
    }
    const total = size * size;
    p += (Math.ceil(Math.abs(dark * 20 - total * 10) / total) - 1) * 10;
    return p;
  };
  let best = 0, bestP = Infinity;
  for (let m = 0; m < 8; m++) {
    apply(m);
    format(m);
    const pm = penalty();
    if (pm < bestP) {
      bestP = pm;
      best = m;
    }
    apply(m);
  }
  apply(best);
  format(best);
  return mod;
}
function qrSvgPath(m) {
  let d = "";
  m.forEach((row, y) => row.forEach((on, x) => {
    if (on) d += `M${x + 4} ${y + 4}h1v1h-1z`;
  }));
  return { d, size: m.length + 8 };
}
const DEFAULT_PROFILE = {
  name: "",
  country: "\u010Cesk\xE1 republika",
  vatPayer: false,
  dueDays: 14,
  numberFormat: "YYYY-NNNN",
  regNote: "Fyzick\xE1 osoba zapsan\xE1 v \u017Eivnostensk\xE9m rejst\u0159\xEDku."
};
function accountsOf(p) {
  if (p?.accounts?.length) return p.accounts;
  if (p?.account || p?.iban) return [{ id: "acc-main", label: "Main account", account: p.account, iban: p.iban, swift: p.swift, isDefault: true }];
  return [];
}
function pickAccount(accounts, currency) {
  return accounts.find((a) => a.currency === currency && a.isDefault) ?? accounts.find((a) => a.currency === currency) ?? accounts.find((a) => a.isDefault) ?? accounts[0];
}
const isoDay = (d = /* @__PURE__ */ new Date()) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
const addDays = (iso, n) => {
  const d = /* @__PURE__ */ new Date(`${iso}T12:00:00`);
  d.setDate(d.getDate() + n);
  return isoDay(d);
};
const daysBetween = (a, b) => Math.round(((/* @__PURE__ */ new Date(`${b}T12:00:00`)).getTime() - (/* @__PURE__ */ new Date(`${a}T12:00:00`)).getTime()) / 864e5);
function formatParts(format, issued) {
  const [y, m] = issued.split("-");
  const f = format.replace(/YYYY/g, y).replace(/YY/g, y.slice(2)).replace(/MM/g, m);
  const run = f.match(/N+/);
  if (!run) return { pre: f, post: "", width: 0 };
  return { pre: f.slice(0, run.index), post: f.slice((run.index ?? 0) + run[0].length), width: run[0].length };
}
const rxEsc = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
function nextNumber(invoices, format, issued) {
  const { pre, post, width } = formatParts(format || "YYYY-NNNN", issued);
  if (!width) return pre;
  const re = new RegExp(`^${rxEsc(pre)}(\\d+)${rxEsc(post)}$`);
  const top = invoices.reduce((n, i) => {
    const m = i.number.match(re);
    return m ? Math.max(n, Number(m[1])) : n;
  }, 0);
  return `${pre}${String(top + 1).padStart(width, "0")}${post}`;
}
const vsFromNumber = (n) => n.replace(/\D/g, "").slice(-10);
const r2 = (n) => Math.round((n + Number.EPSILON) * 100) / 100;
function totals(lines, vatPayer) {
  const rates = /* @__PURE__ */ new Map();
  for (const l of lines) {
    const base2 = r2((Number(l.qty) || 0) * (Number(l.price) || 0));
    const rate = vatPayer ? Number(l.vat) || 0 : 0;
    const cur = rates.get(rate) ?? { base: 0, vat: 0 };
    cur.base = r2(cur.base + base2);
    rates.set(rate, cur);
  }
  const byRate = [...rates.entries()].map(([rate, v]) => ({ rate, base: v.base, vat: r2(v.base * rate / 100) })).sort((a, b) => b.rate - a.rate);
  const base = r2(byRate.reduce((s, r) => s + r.base, 0));
  const vat = r2(byRate.reduce((s, r) => s + r.vat, 0));
  return { base, vat, total: r2(base + vat), byRate };
}
const invoiceTotal = (i) => totals(i.lines, i.supplier.vatPayer).total;
function shownStatus(i, today = isoDay()) {
  if (i.status === "paid" || i.status === "cancelled") return i.status;
  return i.due < today ? "overdue" : i.status;
}
const STATUS_LABEL = { open: "Open", sent: "Sent", overdue: "Overdue", paid: "Paid", cancelled: "Cancelled" };
function money(n, cur = "CZK", decimals = 2) {
  return new Intl.NumberFormat("cs-CZ", { style: "currency", currency: cur, minimumFractionDigits: decimals, maximumFractionDigits: decimals }).format(n);
}
function mod97(digits) {
  let r = 0;
  for (const ch of digits) r = (r * 10 + Number(ch)) % 97;
  return r;
}
function czIban(account) {
  const m = account.replace(/\s/g, "").match(/^(?:(\d{1,6})-)?(\d{2,10})\/(\d{4})$/);
  if (!m) return "";
  const bban = m[3] + (m[1] ?? "").padStart(6, "0") + m[2].padStart(10, "0");
  const check = 98 - mod97(bban + "123500");
  return `CZ${String(check).padStart(2, "0")}${bban}`;
}
const ibanSpaced = (iban) => iban.replace(/\s/g, "").replace(/(.{4})/g, "$1 ").trim();
function spayd(i) {
  const iban = (i.supplier.iban || czIban(i.supplier.account ?? "")).replace(/\s/g, "").toUpperCase();
  if (!iban || i.currency !== "CZK" && i.currency !== "EUR") return "";
  const ascii = (s) => s.normalize("NFD").replace(/[̀-ͯ]/g, "").replace(/[*]/g, " ").replace(/[^\x20-\x7e]/g, "");
  const acc = i.supplier.swift ? `${iban}+${i.supplier.swift.replace(/\s/g, "").toUpperCase()}` : iban;
  const parts = [`SPD*1.0*ACC:${acc}`, `AM:${invoiceTotal(i).toFixed(2)}`, `CC:${i.currency}`];
  if (i.due) parts.push(`DT:${i.due.replace(/-/g, "")}`);
  if (i.vs) parts.push(`X-VS:${i.vs.replace(/\D/g, "").slice(0, 10)}`);
  parts.push(`MSG:${ascii(`Faktura ${i.number}`).slice(0, 60)}`);
  return parts.join("*");
}

let X = null
const L = { live: null, loading: false, err: '', at: 0 }
let F = null, CS = null, PAY = null, PV = null, MENU = null, LB = null, DP = null, SET = null, ARM = null, BUSY = false, POP = '', popRoot = null

const TABS = [['overview', 'Overview', 'ivgrid'], ['invoices', 'All invoices', 'inv'], ['contacts', 'Contacts', 'people'], ['stats', 'Statistics', 'ivbars'], ['settings', 'Settings', 'gear']]
const CARDS = [['all', 'All', 'last 12 months'], ['unpaid', 'Unpaid', 'incl. overdue'], ['overdue', 'Overdue', 'all time'], ['paid', 'Paid', 'last 12 months']]
const METHODS = [['bank', 'Bank'], ['card', 'Card'], ['cash', 'Cash'], ['cod', 'Cash on delivery']]
const CURS = [['CZK', 'CZK'], ['EUR', 'EUR'], ['USD', 'USD']]
const LANGS = [['cs', 'Czech'], ['en', 'English']]
const DUE_PRESETS = [0, 7, 10, 14, 21, 30, 60]
const QUIET_DAYS = 45, VAT_LIMIT = 2000000, VAT_HARD = 2536000
const PARTY = ['name', 'ico', 'dic', 'street', 'city', 'zip', 'country', 'email', 'phone', 'web']

/* ---------- small helpers ---------- */
const esc = (s) => X.esc(s == null ? '' : String(s))
const I = (n, s) => X.I(n, s)
const today = () => core.today()
const fmtDate = (iso) => (iso ? new Date(`${iso}T12:00:00`).toLocaleDateString('cs-CZ') : '')
const fmtShort = (iso) => { const [y, m, d] = String(iso).split('-'); return `${Number(d)}. ${Number(m)}. ${y.slice(2)}` }
const fold = (s) => String(s || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase()
const plural = (n, one, many) => `${n} ${n === 1 ? one : many}`
const partyOf = (c) => Object.fromEntries(PARTY.filter((k) => c[k] !== undefined && c[k] !== null && c[k] !== '').map((k) => [k, c[k]]))
const lineId = () => `ln-${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`
const S = () => X.S
const tab = () => S().iv_tab || 'overview'
const view = () => S().iv_view || { kind: 'list' }
const num = (v) => { const n = Number(String(v ?? '').replace(/\s/g, '').replace(',', '.')); return Number.isFinite(n) ? n : 0 }

function sumText(rows) {
  const by = new Map()
  for (const i of rows) by.set(i.currency, (by.get(i.currency) || 0) + invoiceTotal(i))
  if (!by.size) return money(0, 'CZK', 0)
  return [...by.entries()].sort(([a], [b]) => (a === 'CZK' ? -1 : b === 'CZK' ? 1 : a.localeCompare(b))).map(([c, n]) => money(n, c, 0)).join(' + ')
}
function inFilter(i, f, t) {
  const s = shownStatus(i, t), yearAgo = addDays(t, -365)
  if (f === 'unpaid') return s === 'open' || s === 'sent' || s === 'overdue'
  if (f === 'overdue') return s === 'overdue'
  if (f === 'paid') return s === 'paid' && (i.paidOn || i.issued) >= yearAgo
  if (f === 'cancelled') return s === 'cancelled' && i.issued >= yearAgo
  return i.issued >= yearAgo && s !== 'cancelled'
}
function periodBuckets(invoices, year, period) {
  const live = invoices.filter((i) => i.status !== 'cancelled' && i.currency === 'CZK')
  const sum = (rows) => { const paid = rows.filter((i) => i.status === 'paid').reduce((s, i) => s + invoiceTotal(i), 0); return { paid, unpaid: rows.reduce((s, i) => s + invoiceTotal(i), 0) - paid, count: rows.length } }
  if (period === 'years') { const ys = [...new Set(live.map((i) => i.issued.slice(0, 4)))].sort().slice(-6); return ys.map((y) => ({ key: y, name: y, ...sum(live.filter((i) => i.issued.startsWith(y))) })) }
  if (period === 'quarters') return [1, 2, 3, 4].map((q) => ({ key: `${year}-Q${q}`, name: `Q${q}`, ...sum(live.filter((i) => i.issued.startsWith(year) && Math.ceil(Number(i.issued.slice(5, 7)) / 3) === q)) }))
  return Array.from({ length: 12 }, (_, m) => { const key = `${year}-${String(m + 1).padStart(2, '0')}`; return { key, name: new Date(Number(year), m, 1).toLocaleDateString('en-GB', { month: 'long' }), ...sum(live.filter((i) => i.issued.startsWith(key))) } })
}
const supplierOf = (p, a) => ({ ...partyOf(p), account: a && a.account, iban: (a && a.iban) || czIban((a && a.account) || '') || undefined, swift: a && a.swift, vatPayer: !!p.vatPayer, regNote: p.regNote })

/* ---------- data ---------- */
function data() {
  if (!X.REAL.on) {
    const b = core.blob()
    return { invoices: b.invoices || [], contacts: b.invoiceClients || [], profile: (b.invoiceProfile || [])[0] }
  }
  if ((!L.live || Date.now() - L.at > 60000) && !L.loading) loadLive()
  return L.live
}
/* unpaid invoices in crowns, for the Quarter page */
export function unpaidInvoices() {
  if (!X || !core.ready) return []
  const d = data(); if (!d) return []
  return (d.invoices || []).filter((i) => i.currency === 'CZK' && inFilter(i, 'unpaid', today())).sort((a, b) => a.due.localeCompare(b.due)).map((i) => ({ id: i.id, number: i.number, client: (i.client && i.client.name) || '', total: invoiceTotal(i) }))
}
const J = (r) => { try { return JSON.parse(r.text) } catch { return null } }
async function loadLive() {
  if (!core.ready || !X.REAL.mod) return
  L.loading = true
  try {
    const OI = core.M.ops_invoices, b = core.blob() || {}, mod = X.REAL.mod
    const buried = new Set((b.graveyard || []).map((g) => String(g.k)))
    const local = (b.invoiceProfile || [])[0]
    let invoices, contacts, profile
    if (typeof mod.loadInvoices === 'function') {
      /* tools-invoices.ts load(), line for line */
      const r = await mod.loadInvoices()
      if (!r.ok) throw new Error(r.message || r.reason)
      invoices = OI.combine(r.invoices, b.invoices || [], OI.rowToInv, buried, 'invoices')
      contacts = OI.combine(r.contacts, b.invoiceClients || [], OI.rowToContact, buried, 'invoiceClients')
      const accounts = r.accounts.filter((x) => !x.deleted_at).map(OI.rowToAcc), srow = r.settings
      const remoteAt = srow ? Date.parse(srow.updated_at) : 0
      profile = srow && (!local || remoteAt >= (Number(local.updatedAt) || 0))
        ? { ...srow.profile, accounts: accounts.length ? accounts : local && local.accounts }
        : local ? { ...local, accounts: local.accounts && local.accounts.length ? local.accounts : accounts } : undefined
    } else {
      /* No table reader in data.js yet: the app's own copy, completed through the connector's read tools. */
      const [li, lc] = await Promise.all([mod.run('list_invoices', { status: 'all', limit: 200 }), mod.run('list_invoice_contacts', {})])
      if (!li.ok) throw new Error(li.text)
      const briefs = (J(li) || {}).invoices || [], cj = (lc.ok && J(lc)) || {}
      const mine = new Map((b.invoices || []).filter((x) => !buried.has('invoices:' + x.id)).map((x) => [x.id, x]))
      const same = (x, br) => x && x.number === br.number && x.due === br.due && x.issued === br.issued && shownStatus(x, today()) === br.status && Math.abs(invoiceTotal(x) - br.total) < 0.005 && (x.paidOn || '') === (br.paidOn || '') && (x.sentOn || '') === (br.sentOn || '')
      const need = briefs.filter((br) => !same(mine.get(br.id), br))
      const full = await Promise.all(need.map((br) => mod.run('get_invoice', { invoice: br.id })))
      for (const r of full) {
        const d = r.ok && J(r); if (!d) continue
        mine.set(d.id, { id: d.id, number: d.number, status: d.status === 'overdue' ? (d.sentOn ? 'sent' : 'open') : d.status, clientId: d.contactId, client: d.clientDetails || { name: d.client }, supplier: d.supplier || {}, accountId: d.accountId, issued: d.issued, taxable: d.taxable || d.issued, due: d.due, sentOn: d.sentOn, paidOn: d.paidOn, method: d.method, currency: d.currency, lang: d.lang, vs: d.vs || '', orderNo: d.orderNo, lines: (d.lines || []).map((l) => ({ id: l.id, name: l.name, qty: l.qty, unit: l.unit || '', price: l.price, vat: l.vat ?? 0 })), noteBefore: d.noteBefore, noteAfter: d.noteAfter, footer: d.footer, createdAt: d.createdAt ? Date.parse(d.createdAt) : 0, updatedAt: d.updatedAt ? Date.parse(d.updatedAt) : 0 })
      }
      const ids = new Set(briefs.map((x) => x.id))
      invoices = [...mine.values()].filter((x) => ids.has(x.id) || !briefs.length)
      const cmap = new Map((b.invoiceClients || []).filter((x) => !buried.has('invoiceClients:' + x.id)).map((x) => [x.id, x]))
      for (const c of cj.contacts || []) cmap.set(c.id, { ...(cmap.get(c.id) || {}), ...Object.fromEntries(['id', 'name', 'ico', 'dic', 'street', 'city', 'zip', 'country', 'email', 'phone', 'web', 'note'].filter((k) => c[k] !== undefined).map((k) => [k, c[k]])), ...(c.dueDays != null ? { dueDays: c.dueDays } : {}) })
      contacts = [...cmap.values()]
      profile = local ? { ...local } : cj.settings ? { ...DEFAULT_PROFILE, name: cj.settings.supplier, vatPayer: cj.settings.vatPayer, dueDays: cj.settings.dueDays, numberFormat: cj.settings.numberFormat, accounts: (cj.accounts || []).map((a) => ({ id: a.id, label: a.label, currency: a.currency, isDefault: !!a.default })) } : undefined
    }
    L.live = { invoices, contacts, profile }; L.err = ''; L.at = Date.now()
  } catch (e) { L.err = String(e.message || e); if (!L.live) L.live = null }
  L.loading = false
  X.render()
}

/* One connector operation. Signed in: on the server (it writes his tables), then the tables are read again.
   Signed out: the connector's own pure functions on the demo copy. Resolves to { ok, text, id }. */
async function op(name, args) {
  if (BUSY) return { ok: false, text: 'busy' }
  BUSY = true
  try {
    if (X.REAL.on) {
      const r = await core.op(name, args, { server: true })
      if (r.ok) { L.at = 0; await loadLive() }
      const j = r.ok ? J(r) : null
      const id = j && j.invoice ? j.invoice.id : (/\(id ([^)]+)\)/.exec(r.text || '') || [])[1]
      return { ...r, id }
    }
    return demoOp(name, args)
  } finally { BUSY = false }
}
function demoOp(name, a) {
  const OI = core.M.ops_invoices, b = core.blob()
  b.invoices = b.invoices || []; b.invoiceClients = b.invoiceClients || []
  const ctx = { invoices: b.invoices, contacts: b.invoiceClients, profile: (b.invoiceProfile || [])[0] }
  const find = (ref) => b.invoices.find((x) => x.id === ref || x.number === ref)
  try {
    if (name === 'create_invoice') { const inv = OI.buildInvoice(ctx, a); b.invoices.push(inv); return { ok: true, text: `Invoice ${inv.number} created.`, id: inv.id } }
    if (name === 'update_invoice') { const ex = find(a.invoice); const nx = OI.editInvoice(ctx, ex, a); b.invoices = b.invoices.map((x) => (x.id === ex.id ? nx : x)); return { ok: true, text: `Invoice ${nx.number} saved.`, id: nx.id } }
    if (name === 'set_invoice_status') { const ex = find(a.invoice); const { inv, text } = OI.changeStatus(ex, a.action, a.date); b.invoices = b.invoices.map((x) => (x.id === ex.id ? inv : x)); return { ok: true, text, id: inv.id } }
    if (name === 'delete_invoice') { const ex = find(a.invoice); b.invoices = b.invoices.filter((x) => x.id !== ex.id); return { ok: true, text: `Invoice ${ex.number} deleted.` } }
    if (name === 'restore_invoice') { if (!b.invoices.some((x) => x.id === a.invoice.id)) b.invoices = [...b.invoices, a.invoice]; return { ok: true, text: 'Restored' } }
    if (name === 'save_invoice_contact') { const { row, created } = OI.saveContact(b.invoiceClients, a); b.invoiceClients = created ? [...b.invoiceClients, row] : b.invoiceClients.map((x) => (x.id === row.id ? row : x)); return { ok: true, text: `Saved "${row.name}".`, id: row.id } }
  } catch (e) { X.toast(e.message || String(e)); return { ok: false, text: e.message } }
  return { ok: false, text: 'Unknown operation' }
}

/* ---------- demo rows (invented, generic) ---------- */
function seedDemo(b) {
  const t = new Intl.DateTimeFormat('sv-SE', { timeZone: 'Europe/Prague' }).format(new Date())
  const ad = (n) => addDays(t, n), now = Date.now()
  b.invoiceProfile = [{ id: 'me', name: 'Sam Rivers', ico: '12345678', street: 'Long Street 12', city: 'Springfield', zip: '10000', country: 'Česká republika', email: 'hello@example.com', phone: '+420 600 000 000', web: 'example.com', vatPayer: false, dueDays: 14, numberFormat: 'YYYY-NNNN', regNote: 'Fyzická osoba zapsaná v živnostenském rejstříku.', footer: '', accounts: [{ id: 'acc-1', label: 'Main account', account: '123456789/0800', currency: 'CZK', isDefault: true }, { id: 'acc-2', label: 'Euro account', iban: 'CZ6508000000192000145399', swift: 'GIBACZPX', currency: 'EUR' }], updatedAt: now }]
  const C = (id, name, ico, city, dueDays) => ({ id, name, ico, dic: ico ? 'CZ' + ico : undefined, street: 'Main Road ' + (ico ? ico.slice(-2) : '1'), city, zip: '11000', country: 'Česká republika', email: 'office@' + name.toLowerCase().split(' ')[0] + '.example', ...(dueDays ? { dueDays } : {}), createdAt: now, updatedAt: now })
  b.invoiceClients = [C('ivc-a', 'Northwind Studio', '87654321', 'Rivertown'), C('ivc-b', 'Bluebird Bakery', '11223344', 'Hillview', 30), C('ivc-c', 'Harbor Design Co.', '55667788', 'Lakeside'), C('ivc-d', 'Maple Logistics', '99887766', 'Rivertown'), C('ivc-e', 'Greenleaf Cafe', '', 'Hillview')]
  const acc = b.invoiceProfile[0].accounts[0], sup = supplierOf(b.invoiceProfile[0], acc)
  const rows = [
    ['ivc-a', -400, 'paid', [['Website design', 1, '', 42000]]], ['ivc-c', -360, 'paid', [['Brand workshop', 6, 'h', 1800]]], ['ivc-b', -330, 'paid', [['Menu design', 1, '', 9500]]],
    ['ivc-d', -300, 'paid', [['Automation setup', 1, '', 26000]]], ['ivc-a', -250, 'paid', [['Maintenance', 10, 'h', 1200]]], ['ivc-c', -210, 'paid', [['Landing page', 1, '', 18000]]],
    ['ivc-b', -170, 'paid', [['Photo editing', 14, 'ks', 350]]], ['ivc-d', -140, 'paid', [['Reporting dashboard', 1, '', 31000]]], ['ivc-a', -100, 'paid', [['Maintenance', 8, 'h', 1200]]],
    ['ivc-e', -80, 'paid', [['Social media kit', 1, '', 7200]]], ['ivc-c', -60, 'paid', [['Workshop', 4, 'h', 1800]]], ['ivc-d', -40, 'sent', [['Automation support', 12, 'h', 1400]]],
    ['ivc-a', -24, 'sent', [['Website update', 1, '', 15500], ['Hosting', 12, 'měs', 250]]], ['ivc-b', -9, 'sent', [['Seasonal menu', 1, '', 6400]]], ['ivc-c', -3, 'open', [['Design review', 3, 'h', 1800]]],
  ]
  const nums = {}
  b.invoices = rows.map(([cid, off, st, lines], k) => {
    const c = b.invoiceClients.find((x) => x.id === cid), issued = ad(off), y = issued.slice(0, 4)
    nums[y] = (nums[y] || 0) + 1
    const number = `${y}-${String(nums[y]).padStart(4, '0')}`, due = addDays(issued, c.dueDays || 14)
    return { id: 'inv-demo' + k, number, vs: number.replace(/\D/g, ''), issued, taxable: issued, due, clientId: cid, client: partyOf(c), supplier: sup, accountId: acc.id, method: 'bank', currency: 'CZK', lang: 'cs', lines: lines.map(([name, qty, unit, price]) => ({ id: lineId(), name, qty, unit, price, vat: 21 })), noteBefore: '', noteAfter: '', footer: '', orderNo: '', status: st, ...(st !== 'open' ? { sentOn: addDays(issued, 1) } : {}), ...(st === 'paid' ? { paidOn: addDays(issued, 9) } : {}), createdAt: now, updatedAt: now }
  })
}

/* ---------- pickers: custom listbox and day picker ---------- */
function sel(key, val, opts, label, cls = '') {
  const cur = opts.find((o) => String(o[0]) === String(val)), open = LB === key
  if (open) POP = `<div class="ivlb" role="listbox" aria-label="${esc(label)}">${opts.map((o) => `<button type="button" role="option" aria-selected="${String(o[0]) === String(val)}" data-act="x_inv_pick" data-v="${esc(key)}|${esc(o[0])}">${esc(o[1])}</button>`).join('')}</div>`
  return `<div class="ivselw ${cls}"><button type="button" class="pill m press ivsel" data-act="x_inv_lb" data-v="${esc(key)}" aria-haspopup="listbox" aria-expanded="${open}" aria-label="${esc(label)}"><span>${esc(cur ? cur[1] : label)}</span>${I('down', 14)}</button></div>`
}
function dayBtn(key, val, label, maxDay) {
  const open = DP && DP.key === key
  if (open) {
    const [y, m] = DP.m.split('-').map(Number), first = new Date(y, m - 1, 1), lead = (first.getDay() + 6) % 7, days = new Date(y, m, 0).getDate(), t = today()
    const cells = Array.from({ length: lead }, () => '<span></span>').concat(Array.from({ length: days }, (_, k) => {
      const d = `${DP.m}-${String(k + 1).padStart(2, '0')}`, off = maxDay && d > maxDay
      return `<button type="button" class="press${d === t ? ' now' : ''}" aria-selected="${d === val}" ${off ? 'disabled' : ''} data-act="x_inv_dpick" data-v="${esc(key)}|${d}">${k + 1}</button>`
    }))
    POP = `<div class="ivdp" role="dialog" aria-label="${esc(label)}"><div class="ivdph"><button type="button" class="ibs press" data-act="x_inv_dpnav" data-v="-1" aria-label="Previous month">${I('chevl', 16)}</button><b>${first.toLocaleDateString('en-GB', { month: 'long', year: 'numeric' })}</b><button type="button" class="ibs press" data-act="x_inv_dpnav" data-v="1" aria-label="Next month"><span class="ivflip">${I('chevl', 16)}</span></button></div><div class="ivdpg">${['Mo', 'Tu', 'We', 'Th', 'Fr', 'Sa', 'Su'].map((d) => `<small>${d}</small>`).join('')}${cells.join('')}</div></div>`
  }
  return `<div class="ivselw"><button type="button" class="pill m press ivsel" data-act="x_inv_dp" data-v="${esc(key)}" aria-expanded="${!!open}" aria-label="${esc(label)}"><span>${fmtDate(val)}</span>${I('cal', 14)}</button></div>`
}
const segP = (act, cur, opts) => `<div class="pchs ivpch">${opts.map(([k, l]) => `<button type="button" class="pill ${String(cur) === String(k) ? 'w' : 'm'} press" data-act="x_inv_${act}" data-v="${esc(k)}" aria-pressed="${String(cur) === String(k)}">${esc(l)}</button>`).join('')}</div>`
const menu = (key, label, items) => {
  if (MENU === key) POP = `<div class="ivlb ivmenu" role="menu">${items.filter(Boolean).map(([a, v, l, cls]) => `<button type="button" role="menuitem" class="${cls || ''}" data-act="x_inv_${a}" data-v="${esc(v)}">${esc(l)}</button>`).join('')}</div>`
  return `<div class="ivselw ivmw"><button type="button" class="ibs press ivdots" data-act="x_inv_menu" data-v="${esc(key)}" aria-haspopup="menu" aria-expanded="${MENU === key}" aria-label="${esc(label)}">${I('dots', 18)}</button></div>`
}

/* The open list, day picker or menu is drawn in one layer on <body>. Inside a glass card its blur cannot see the
   card's own rows, so the amounts showed through it. */
const popBtns = () => (popRoot ? [...popRoot.querySelectorAll('button:not(:disabled)')] : [])
/* back to the button that opened it, so the keyboard carries on from there */
function popBack() {
  if (!popRoot || !popRoot.__h || !popRoot.contains(document.activeElement)) return
  const v = popRoot.__k
  requestAnimationFrame(() => { const b = [...document.querySelectorAll('.ivselw>[aria-expanded]')].find((x) => x.dataset.v === v); if (b && (document.activeElement === document.body || !document.activeElement)) b.focus({ preventScroll: true }) })
}
function drawPop() {
  if (!isMine()) { POP = ''; closePops() }
  const at = POP && document.querySelector('.ivselw>[aria-expanded=true]')
  if (!at) { popBack(); if (popRoot && popRoot.__h) popRoot.innerHTML = popRoot.__h = ''; return }
  if (!popRoot) { popRoot = document.createElement('div'); popRoot.id = 'ivroot'; document.body.appendChild(popRoot) }
  const shell = document.querySelector('.shell'); if (shell) popRoot.dataset.wall = shell.dataset.wall || ''
  if (popRoot.__h !== POP) {
    const same = popRoot.__k === at.dataset.v && popRoot.firstElementChild, top = same ? same.scrollTop : 0
    const f = document.activeElement, was = same && popRoot.contains(f) && f.dataset.act + '|' + f.dataset.v
    popRoot.innerHTML = popRoot.__h = POP; popRoot.__k = at.dataset.v
    if (same) { popRoot.firstElementChild.style.animation = 'none'; popRoot.firstElementChild.scrollTop = top }
    const bs = popBtns()
    if (was) { const n = bs.find((b) => b.dataset.act + '|' + b.dataset.v === was) || bs[0]; if (n) n.focus({ preventScroll: true }) }
    else if (!same && f === at && at.matches(':focus-visible')) { const n = bs.find((b) => b.getAttribute('aria-selected') === 'true') || bs[0]; if (n) n.focus({ preventScroll: true }) }
  }
  const el = popRoot.firstElementChild, r = at.getBoundingClientRect()
  if (!el.classList.contains('ivdp')) el.style.minWidth = Math.max(r.width, el.classList.contains('ivmenu') ? 200 : 0) + 'px'
  const w = el.offsetWidth, h = el.offsetHeight, x = el.classList.contains('ivmenu') ? r.right - w : r.left
  const up = r.bottom + 6 + h > innerHeight - 12 && r.top - 6 - h > 12
  el.style.left = Math.max(12, Math.min(innerWidth - w - 12, x)) + 'px'
  el.style.top = (up ? r.top - 6 - h : r.bottom + 6) + 'px'
  el.style.transformOrigin = up ? 'bottom' : 'top'
}

/* ---------- pieces ---------- */
const stChip = (s) => `<span class="ivst is-${s}">${STATUS_LABEL[s] || s}</span>`
function rows(list, { hideClient } = {}) {
  const t = today()
  return `<ul class="ivrows${hideClient ? ' nocl' : ''}"><li class="ivrow ivhead" aria-hidden="true"><span>Number</span><span>Status</span><span>Issued</span><span>Due</span>${hideClient ? '' : '<span>Client</span>'}<span class="n">Amount</span><span></span></li>${hideClient ? '' : '<li class="ivrow ivhead ivhead2" aria-hidden="true"><span>Number</span><span>Status</span><span>Issued</span><span>Due</span><span>Client</span><span class="n">Amount</span><span></span></li>'}${list.map((i) => {
    const s = shownStatus(i, t), d = daysBetween(t, i.due)
    const due = s === 'paid' ? `Paid ${fmtShort(i.paidOn || i.due)}` : s === 'cancelled' ? '' : d < 0 ? `${plural(-d, 'day', 'days')} late` : d === 0 ? 'Today' : `In ${plural(d, 'day', 'days')}`
    const items = [s !== 'paid' && s !== 'cancelled' && ['paytoday', i.id, 'Record payment today'], i.status === 'open' && ['sent', i.id, 'Mark as sent'], s === 'paid' && ['unpaid', i.id, 'Mark as unpaid'], ['open', i.id, 'Open']]
    return `<li class="ivrow is-${s}" data-k="${esc(i.id)}"><button type="button" class="ivnum press" data-act="x_inv_open" data-v="${esc(i.id)}">${esc(i.number)}</button><span>${stChip(s)}</span><span class="dim">${fmtShort(i.issued)}</span><span class="ivdue is-${s}">${due}</span>${hideClient ? '' : `<span class="ivcl">${esc(i.client && i.client.name)}</span>`}<span class="ivamt">${money(invoiceTotal(i), i.currency)}</span>${menu('row:' + i.id, 'Options for ' + i.number, items)}</li>`
  }).join('')}</ul>`
}
function niceStep(max) { const raw = max / 4, mag = 10 ** Math.floor(Math.log10(raw)); return [1, 2, 2.5, 5, 10].map((k) => k * mag).find((s) => s >= raw) || mag * 10 }
function chart(buckets, h = 230) {
  const top = Math.max(1, ...buckets.map((m) => m.paid + m.unpaid)), step = niceStep(top), ceil = Math.ceil(top / step) * step
  const ticks = Array.from({ length: Math.round(ceil / step) + 1 }, (_, k) => ceil - k * step)
  return `<div class="ivchart" style="height:calc(${h}px*var(--u))"><div class="ivaxis" aria-hidden="true">${ticks.map((v) => `<span>${money(v, 'CZK', 0)}</span>`).join('')}</div><div class="ivplot" style="grid-template-columns:repeat(${buckets.length},minmax(0,1fr))"><div class="ivgl" aria-hidden="true">${ticks.map((_, k) => `<i style="top:${(k / (ticks.length - 1)) * 100}%"></i>`).join('')}</div>${buckets.map((m, k) => `<div class="ivcol" tabindex="0"><div class="ivstack" style="height:${((m.paid + m.unpaid) / ceil) * 100}%">${m.unpaid > 0 ? `<span class="un" style="flex-grow:${m.unpaid}"></span>` : ''}${m.paid > 0 ? `<span class="ivpd" style="flex-grow:${m.paid}"></span>` : ''}</div><small>${buckets.length > 6 ? m.name.slice(0, 3) : m.name}</small>${m.count ? `<div class="ivtip g${k > buckets.length * 0.6 ? ' left' : ''}" role="status"><b>${esc(m.name)}</b><div><span>Invoiced</span><b>${money(m.paid + m.unpaid, 'CZK', 0)}</b></div><div><span><i class="pd"></i>Paid</span><span>${money(m.paid, 'CZK', 0)}</span></div><div><span><i class="un"></i>Not paid yet</span><span>${money(m.unpaid, 'CZK', 0)}</span></div></div>` : ''}</div>`).join('')}</div></div>`
}
/* Keys per view, so the page morph replaces a card when the view changes instead of patching it (it keeps
   attributes the new markup no longer has). */
const sig = () => (F ? 'form' : tab() + '-' + view().kind)
const card = (inner, cls = '', i = 1) => `<section class="card g ivcard ${cls}" style="--i:${i}" data-k="iv-${sig()}-${i}">${inner}</section>`
const head = (t, extra = '') => `<div class="ch"><h3>${t}</h3>${extra}</div>`
const yearStep = (act, years, y) => { const yi = years.indexOf(y); return `<div class="ivyear"><button type="button" class="ibs press" data-act="x_inv_${act}" data-v="${years[yi - 1] || ''}" ${yi <= 0 ? 'disabled' : ''} aria-label="Previous year">${I('chevl', 16)}</button><b>${y}</b><button type="button" class="ibs press" data-act="x_inv_${act}" data-v="${years[yi + 1] || ''}" ${yi >= years.length - 1 ? 'disabled' : ''} aria-label="Next year"><span class="ivflip">${I('chevl', 16)}</span></button></div>` }
const perSeg = (cur, act = 'per') => `<div class="seg g ivseg" data-seg role="tablist">${[['months', 'Months'], ['quarters', 'Quarters'], ['years', 'Years']].map(([k, l]) => `<button class="press" role="tab" data-act="x_inv_${act}" data-v="${k}" aria-pressed="${cur === k}">${l}</button>`).join('')}<i class="lens g"></i></div>`
const empty = (t, btn = '') => `<div class="ivempty"><p>${t}</p>${btn}</div>`

/* ---------- the printed sheet (V1 src/invoices/paper.tsx) ---------- */
const PL = {
  cs: { title: 'Faktura', supplier: 'Dodavatel', customer: 'Odběratel', ico: 'IČO', dic: 'DIČ', notVat: 'Neplátce DPH', account: 'Bankovní účet', iban: 'IBAN', swift: 'SWIFT', vs: 'Variabilní symbol', method: 'Způsob platby', order: 'Číslo objednávky', issued: 'Datum vystavení', taxable: 'Datum zdan. plnění', due: 'Datum splatnosti', qty: 'Počet', unitPrice: 'Cena za MJ', vatRate: 'DPH', price: 'Cena', base: 'Základ', vat: 'DPH', qr: 'QR Platba', cancelled: 'STORNO', methods: { bank: 'Převodem', cash: 'Hotově', card: 'Kartou', cod: 'Dobírkou' } },
  en: { title: 'Invoice', supplier: 'Supplier', customer: 'Customer', ico: 'Reg. No.', dic: 'VAT No.', notVat: 'Not a VAT payer', account: 'Bank account', iban: 'IBAN', swift: 'SWIFT', vs: 'Variable symbol', method: 'Payment method', order: 'Order number', issued: 'Issue date', taxable: 'Taxable supply date', due: 'Due date', qty: 'Qty', unitPrice: 'Unit price', vatRate: 'VAT', price: 'Price', base: 'Base', vat: 'VAT', qr: 'QR payment', cancelled: 'CANCELLED', methods: { bank: 'Bank transfer', cash: 'Cash', card: 'Card', cod: 'Cash on delivery' } },
}
const zipFmt = (z) => { const d = String(z || '').replace(/\s/g, ''); return /^\d{5}$/.test(d) ? `${d.slice(0, 3)} ${d.slice(3)}` : (z || '') }
function partyBlock(h, p, t, extra = '') {
  return `<div class="ivp-party"><i class="ivp-dash"></i><span class="ivp-k">${h}</span><b class="ivp-name">${esc(p.name || '...')}</b><span class="ivp-addr">${p.street ? `<span>${esc(p.street)}</span>` : ''}${p.zip || p.city ? `<span>${esc([zipFmt(p.zip), p.city].filter(Boolean).join(' '))}</span>` : ''}${p.country && p.country !== 'Česká republika' ? `<span>${esc(p.country)}</span>` : ''}</span>${p.ico || p.dic ? `<dl class="ivp-rows">${p.ico ? `<dt>${t.ico}</dt><dd>${esc(p.ico)}</dd>` : ''}${p.dic ? `<dt>${t.dic}</dt><dd>${esc(p.dic)}</dd>` : ''}</dl>` : ''}${extra}</div>`
}
const qrCache = new Map()
function qrSvg(code, size = 120, label = 'QR') {
  if (!code) return ''
  let q = qrCache.get(code)
  if (!q) { try { q = qrSvgPath(qrMatrix(code)) } catch { q = null } qrCache.set(code, q) }
  return q ? `<svg viewBox="0 0 ${q.size} ${q.size}" width="${size}" height="${size}" shape-rendering="crispEdges" role="img" aria-label="${label}"><rect width="${q.size}" height="${q.size}" fill="#fff"/><path d="${q.d}" fill="#000"/></svg>` : ''
}
function paper(inv) {
  const t = PL[inv.lang] || PL.cs, sup = inv.supplier || {}, vatPayer = !!sup.vatPayer, tot = totals(inv.lines, vatPayer), cur = inv.currency, bank = inv.method === 'bank'
  const iban = sup.iban || czIban(sup.account || ''), showIban = bank && (cur !== 'CZK' || !sup.account), plain = inv.lines.every((l) => Number(l.qty) === 1 && !l.unit)
  const qr = bank ? qrSvg(spayd(inv), 120, t.qr) : ''
  return `<article class="iv-paper" aria-label="${t.title} ${esc(inv.number)}">${inv.status === 'cancelled' ? `<span class="ivp-stamp">${t.cancelled}</span>` : ''}<div class="ivp-grid"><span aria-hidden="true"></span><h2 class="ivp-title">${t.title} <span>${esc(inv.number)}</span></h2>
  ${partyBlock(t.supplier, sup, t, vatPayer ? '' : `<span class="ivp-vatnote">${t.notVat}</span>`)}${partyBlock(t.customer, inv.client || {}, t)}
  <dl class="ivp-rows ivp-pay">${bank && sup.account ? `<dt>${t.account}</dt><dd>${esc(sup.account)}</dd>` : ''}${showIban && iban ? `<dt>${t.iban}</dt><dd>${ibanSpaced(iban)}</dd>` : ''}${showIban && sup.swift ? `<dt>${t.swift}</dt><dd>${esc(sup.swift)}</dd>` : ''}${inv.vs ? `<dt>${t.vs}</dt><dd>${esc(inv.vs)}</dd>` : ''}<dt>${t.method}</dt><dd>${t.methods[inv.method] || ''}</dd>${inv.orderNo ? `<dt>${t.order}</dt><dd>${esc(inv.orderNo)}</dd>` : ''}</dl>
  <dl class="ivp-rows ivp-pay"><dt>${t.issued}</dt><dd>${fmtDate(inv.issued)}</dd>${vatPayer ? `<dt>${t.taxable}</dt><dd>${fmtDate(inv.taxable)}</dd>` : ''}<dt>${t.due}</dt><dd>${fmtDate(inv.due)}</dd></dl></div>
  ${inv.noteBefore ? `<p class="ivp-note">${esc(inv.noteBefore)}</p>` : ''}
  <table class="ivp-lines"><thead><tr><th></th>${plain ? '' : `<th class="n">${t.qty}</th><th class="n">${t.unitPrice}</th>`}${vatPayer ? `<th class="n">${t.vatRate}</th>` : ''}<th class="n">${t.price}</th></tr></thead><tbody>${inv.lines.map((l) => { const base = (Number(l.qty) || 0) * (Number(l.price) || 0); return `<tr><td class="desc">${esc(l.name)}</td>${plain ? '' : `<td class="n">${String(l.qty).replace('.', ',')}${l.unit ? ' ' + esc(l.unit) : ''}</td><td class="n">${money(Number(l.price) || 0, cur)}</td>`}${vatPayer ? `<td class="n">${Number(l.vat) || 0} %</td>` : ''}<td class="n">${money(base, cur)}</td></tr>` }).join('')}</tbody></table>
  <div class="ivp-foot"><div class="ivp-qr">${qr ? `<div class="ivp-qrbox">${qr}</div><span class="ivp-qrcap"><i></i>${t.qr}<i></i></span>` : ''}</div><div class="ivp-sum">${vatPayer ? tot.byRate.map((r) => `<div class="ivp-sumrow"><span>${t.base} ${r.rate} %</span><span>${money(r.base, cur)}</span><span>${t.vat} ${money(r.vat, cur)}</span></div>`).join('') : ''}<b class="ivp-total">${money(tot.total, cur)}</b></div></div>
  ${inv.noteAfter ? `<p class="ivp-note">${esc(inv.noteAfter)}</p>` : ''}
  <footer class="ivp-legal">${sup.regNote ? `<span>${esc(sup.regNote)}</span>` : ''}${inv.footer ? `<span>${esc(inv.footer)}</span>` : ''}${sup.phone || sup.email || sup.web ? `<span class="ivp-contact">${[sup.phone, sup.email, sup.web].filter(Boolean).map((x) => `<span>${esc(x)}</span>`).join('')}</span>` : ''}</footer></article>`
}
const fitPaper = (inv) => `<div class="ivfit"><div class="ivfitbox"><div class="ivfitin">${paper(inv)}</div></div></div>`
/* The sheet is 794px wide; scale it to the width it gets, after every render (the morph resets inline styles). */
function fitAll() {
  document.querySelectorAll('.ivfit').forEach((f) => {
    const box = f.firstElementChild, inner = box && box.firstElementChild; if (!inner) return
    const c = getComputedStyle(f), s = Math.min(1, (f.clientWidth - parseFloat(c.paddingLeft) - parseFloat(c.paddingRight)) / 794), h = inner.firstElementChild ? inner.firstElementChild.offsetHeight : 1123
    inner.style.transform = `scale(${s})`; box.style.width = 794 * s + 'px'; box.style.height = h * s + 'px'
  })
}
function printInv(inv) {
  let root = document.getElementById('ivprint')
  if (!root) { root = document.createElement('div'); root.id = 'ivprint'; root.className = 'iv-print-root'; document.body.appendChild(root) }
  root.innerHTML = `<table class="iv-print-table"><thead><tr><td class="iv-print-gap"></td></tr></thead><tbody><tr><td>${paper(inv)}</td></tr></tbody><tfoot><tr><td class="iv-print-gap"></td></tr></tfoot></table>`
  const was = document.title
  document.title = `${inv.lang === 'en' ? 'Invoice' : 'Faktura'} ${inv.number}`
  const done = () => { document.title = was; window.removeEventListener('afterprint', done) }
  window.addEventListener('afterprint', done)
  window.print()
}

/* ---------- tabs ---------- */
function overview(d) {
  const t = today(), year = t.slice(0, 4), inv = d.invoices
  if (!inv.length) return `<div class="in iv">${card(head('Overview') + empty('Nothing invoiced yet. Once you issue invoices, this shows what came in each month, what is unpaid and what is late.', `<button class="pill w press" data-act="x_inv_new">Create the first invoice</button>`))}</div>`
  const unpaid = inv.filter((i) => inFilter(i, 'unpaid', t)), late = inv.filter((i) => inFilter(i, 'overdue', t))
  const newest = [...inv].sort((a, b) => b.issued.localeCompare(a.issued) || b.number.localeCompare(a.number)).slice(0, 8)
  const quiet = d.contacts.map((c) => { const last = inv.filter((i) => i.clientId === c.id && i.status !== 'cancelled').map((i) => i.issued).sort().at(-1); return { c, days: last ? daysBetween(last, t) : -1 } }).filter((x) => x.days >= QUIET_DAYS).sort((a, b) => b.days - a.days).slice(0, 5)
  const per = S().iv_per || 'months'
  const left = card(head('Invoiced', perSeg(per)) + chart(periodBuckets(inv, year, per)) + `<div class="ivsub">Newest invoices<button class="pill m press" data-act="x_inv_list" data-v="all">All invoices</button></div><div class="ivsc">${rows(newest)}</div>`, 'ivov', 1)
  const sums = card(head('Invoices') + `<dl class="ivsum"><dt><button class="ivlink press" data-act="x_inv_list" data-v="unpaid">Unpaid</button></dt><dd>${sumText(unpaid)}</dd><dt><button class="ivlink press" data-act="x_inv_list" data-v="overdue">Overdue</button></dt><dd class="${late.length ? 'bad' : ''}">${sumText(late)}</dd></dl>`, 'ivside', 2)
  const q = card(head('Not invoiced lately') + `<div class="ivsc">${quiet.length ? `<dl class="ivsum">${quiet.map((x) => `<dt><button class="ivlink press" data-act="x_inv_contact" data-v="${esc(x.c.id)}">${esc(x.c.name)}</button></dt><dd class="dim">${x.days} days ago</dd>`).join('')}</dl>` : `<p class="sub">Everyone you bill was invoiced in the last ${QUIET_DAYS} days.</p>`}</div>`, 'ivside grow', 3)
  return `<div class="in iv iv2">${left}<div class="ivcolR" data-k="ivR-${sig()}">${sums}${vatCard(d, year, 4)}${q}</div></div>`
}
function vatCard(d, year, i) {
  if (d.profile && d.profile.vatPayer) return ''
  const sum = periodBuckets(d.invoices, year, 'months').reduce((s, r) => s + r.paid + r.unpaid, 0), share = Math.min(1, sum / VAT_LIMIT)
  return card(head('Towards compulsory VAT', `<span class="ivfig">${Math.round(share * 100)} %</span>`) + `<p class="ivlead">Turnover in ${year} is <b>${money(sum, 'CZK', 0)}</b> of ${money(VAT_LIMIT, 'CZK', 0)}.</p><div class="ivvat" aria-hidden="true"><i style="transform:scaleX(${share.toFixed(4)})"></i></div><p class="sub">Over ${money(VAT_LIMIT, 'CZK', 0)} in a calendar year makes you a VAT payer from the start of the next year. Over ${money(VAT_HARD, 'CZK', 0)}, from the day after you cross it. CZK invoices only, by issue date.</p>`, 'ivside', i)
}
function listTab(d) {
  const t = today(), q = (S().iv_q || '').trim(), f = S().iv_f || 'all', ord = S().iv_ord || 'new'
  if (!d.invoices.length) return `<div class="in iv">${card(head('All invoices') + empty('Every invoice you issue lives here, with what is paid, what is waiting and what is late.', `<button class="pill w press" data-act="x_inv_new">Create the first invoice</button>`))}</div>`
  const shown = d.invoices.filter((i) => (q ? true : inFilter(i, f, t)))
    .filter((i) => !q || fold(q).split(/\s+/).every((w) => fold([i.number, i.client && i.client.name, i.client && i.client.ico, ...i.lines.map((l) => l.name)].join(' ')).includes(w)))
    .sort((a, b) => (ord === 'new' ? 1 : -1) * (b.issued.localeCompare(a.issued) || b.number.localeCompare(a.number)))
  const cards = `<div class="ivcards" role="group" aria-label="Show invoices">${CARDS.map(([id, l, scope]) => { const r = d.invoices.filter((i) => inFilter(i, id, t)); const on = !q && f === id; return `<button type="button" class="ivscard press is-${id}${on ? ' on' : ''}" aria-pressed="${on}" data-act="x_inv_filter" data-v="${id}"><b>${l}</b><span class="num">${sumText(r)}</span><small>${plural(r.length, 'invoice', 'invoices')}, ${scope}</small></button>` }).join('')}</div>`
  const bar = `<div class="ivbar"><label class="pin ivsearch">${I('search', 17)}<input id="ivQ" type="search" value="${esc(S().iv_q || '')}" placeholder="Number, client or item" aria-label="Search invoices" autocomplete="off"></label>${segP('ord', ord, [['new', 'Newest'], ['old', 'Oldest']])}</div>`
  return `<div class="in iv">${card(cards + bar + `<div class="ivsc">${shown.length ? rows(shown) : `<p class="sub ivpad">${q ? 'Nothing matches that search.' : 'No invoices here.'}</p>`}</div>`, 'ivfull')}</div>`
}
function detail(d, id) {
  const inv = d.invoices.find((i) => i.id === id)
  if (!inv) return `<div class="in iv">${card(head('Invoice') + empty('This invoice was deleted.', `<button class="pill m press" data-act="x_inv_back">Back to invoices</button>`))}</div>`
  const t = today(), s = shownStatus(inv, t), dd = daysBetween(t, inv.due), tot = totals(inv.lines, inv.supplier.vatPayer), vat = !!inv.supplier.vatPayer
  const contact = inv.clientId && d.contacts.find((c) => c.id === inv.clientId)
  const pill = s === 'paid' ? `Paid ${fmtDate(inv.paidOn)}` : s === 'cancelled' ? 'Cancelled' : s === 'overdue' ? `Overdue ${plural(-dd, 'day', 'days')}` : s === 'sent' ? `Sent ${fmtDate(inv.sentOn)}` : `Issued ${fmtDate(inv.issued)}`
  const due = s === 'paid' || s === 'cancelled' ? '' : s === 'overdue' ? `Was due ${fmtDate(inv.due)}` : dd === 0 ? 'Due today' : `Due in ${plural(dd, 'day', 'days')}`
  const more = [inv.status === 'open' && ['sent', inv.id, 'Mark as sent'], inv.status === 'paid' && ['unpaid', inv.id, 'Mark as unpaid'], inv.status === 'cancelled' ? ['restore', inv.id, 'Restore'] : ['cancel', inv.id, 'Cancel invoice'], ['del', inv.id, ARM === 'del:' + inv.id ? 'Click again to delete' : 'Delete', 'danger']]
  const c = inv.client || {}
  const acts = `<div class="ivacts"><button class="pill m press" data-act="x_inv_print" data-v="${esc(inv.id)}">${I('inv', 16)}PDF</button>${s !== 'paid' && s !== 'cancelled' ? `<button class="pill w press" data-act="x_inv_payopen" data-v="${esc(inv.id)}">Record payment</button>` : ''}<button class="pill m press" data-act="x_inv_edit" data-v="${esc(inv.id)}">Edit</button><button class="pill m press" data-act="x_inv_dup" data-v="${esc(inv.id)}">Duplicate</button>${menu('more:' + inv.id, 'More actions', more)}</div>`
  const left = card(`<div class="ivdh"><button class="ibs press" data-act="x_inv_back" aria-label="Back to invoices">${I('chevl', 18)}</button><div class="t"><h2>Invoice ${esc(inv.number)}</h2><div class="ivstate">${stChip(s)}<span>${pill}</span>${due ? `<span class="dim">${due}</span>` : ''}</div></div></div>${acts}
  <div class="ivsc"><div class="ivfacts"><div class="ivclient">${contact ? `<button class="ivlink big press" data-act="x_inv_contact" data-v="${esc(contact.id)}">${esc(c.name)}</button>` : `<b class="big">${esc(c.name)}</b>`}${c.street ? `<span>${esc(c.street)}</span>` : ''}${c.zip || c.city ? `<span>${esc([c.zip, c.city].filter(Boolean).join(' '))}</span>` : ''}${c.ico ? `<span class="dim">IČO ${esc(c.ico)}${c.dic ? `, DIČ ${esc(c.dic)}` : ''}</span>` : ''}</div>
  <dl class="ivkv"><dt>Issued</dt><dd>${fmtDate(inv.issued)}</dd><dt>Due</dt><dd>${fmtDate(inv.due)}</dd>${vat ? `<dt>Taxable supply</dt><dd>${fmtDate(inv.taxable)}</dd>` : ''}<dt>Variable symbol</dt><dd>${esc(inv.vs)}</dd><dt>Payment</dt><dd>${(METHODS.find((m) => m[0] === inv.method) || [])[1] || ''}</dd>${inv.method === 'bank' && (inv.supplier.account || inv.supplier.iban) ? `<dt>Account</dt><dd>${esc(inv.supplier.account || ibanSpaced(inv.supplier.iban || ''))}</dd>` : ''}${inv.orderNo ? `<dt>Order</dt><dd>${esc(inv.orderNo)}</dd>` : ''}</dl></div>
  ${inv.noteBefore ? `<div class="ivnote"><small>Text above the items</small><p>${esc(inv.noteBefore)}</p></div>` : ''}
  <table class="ivitems"><thead><tr><th>Qty</th><th>Item</th><th class="n">Unit price</th>${vat ? '<th class="n">VAT</th>' : ''}<th class="n">Total</th></tr></thead><tbody>${inv.lines.map((l) => { const base = (Number(l.qty) || 0) * (Number(l.price) || 0); return `<tr><td class="dim">${String(l.qty).replace('.', ',')} ${esc(l.unit || '')}</td><td>${esc(l.name)}</td><td class="n dim">${money(l.price, inv.currency)}</td>${vat ? `<td class="n dim">${l.vat} %</td>` : ''}<td class="n">${money(vat ? base * (1 + l.vat / 100) : base, inv.currency)}</td></tr>` }).join('')}</tbody></table>
  <div class="ivtotal"><span>Total</span><b class="num">${money(tot.total, inv.currency)}</b></div>
  ${inv.noteAfter ? `<div class="ivnote"><small>Text below the items</small><p>${esc(inv.noteAfter)}</p></div>` : ''}
  <p class="sub ivpad">Created ${inv.createdAt ? new Date(inv.createdAt).toLocaleDateString('cs-CZ') : ''}${inv.sentOn ? `, sent ${fmtDate(inv.sentOn)}` : ''}${inv.paidOn ? `, paid ${fmtDate(inv.paidOn)}` : ''}</p></div>`, 'ivdet', 1)
  const right = card(head('As printed', `<button class="pill m press" data-act="x_inv_print" data-v="${esc(inv.id)}">Print or save as PDF</button>`) + `<div class="ivsc">${fitPaper(inv)}</div>`, 'ivprev', 2)
  return `<div class="in iv iv2 ivdetail">${left}${right}</div>`
}
function contactsTab(d) {
  const t = today(), q = (S().iv_cq || '').trim(), mode = S().iv_cm || 'all'
  if (!d.contacts.length) return `<div class="in iv">${card(head('Contacts') + empty('Everyone you invoice. Type an IČO and the name and address come from ARES.', `<button class="pill w press" data-act="x_inv_cnew">Add the first contact</button>`))}</div>`
  const lastOf = (cid) => d.invoices.filter((i) => i.clientId === cid && i.status !== 'cancelled').map((i) => i.issued).sort().at(-1)
  const list = d.contacts.filter((c) => !q || fold([c.name, c.ico, c.dic, c.city, c.email].join(' ')).includes(fold(q)))
    .filter((c) => { if (mode === 'all') return true; const l = lastOf(c.id); return !!l && daysBetween(l, t) >= QUIET_DAYS })
    .sort((a, b) => a.name.localeCompare(b.name, 'cs'))
  const groups = list.reduce((m, c) => { const k = (c.name.trim()[0] || '#').toUpperCase(); (m[k] = m[k] || []).push(c); return m }, {})
  const bar = `<div class="ivbar"><label class="pin ivsearch">${I('search', 17)}<input id="ivCQ" type="search" value="${esc(S().iv_cq || '')}" placeholder="Name, IČO or email" aria-label="Search contacts" autocomplete="off"></label>${segP('cm', mode, [['all', 'All contacts'], ['quiet', 'Not invoiced lately']])}</div>`
  const body = list.length ? Object.entries(groups).map(([letter, cs]) => `<div class="ivgrp"><h4>${esc(letter)}</h4>${cs.map((c) => { const l = lastOf(c.id), un = d.invoices.filter((i) => i.clientId === c.id && inFilter(i, 'unpaid', t)); return `<button type="button" class="prow ivcrow press" data-act="x_inv_contact" data-v="${esc(c.id)}"><b>${esc(c.name)}</b><span class="dim">${c.ico ? 'IČO ' + esc(c.ico) : ''}</span><span class="dim">${esc(c.email || '')}</span><span class="${un.length ? 'ivwarn' : 'dim'}">${un.length ? `${sumText(un)} unpaid` : l ? `Last invoice ${fmtDate(l)}` : 'Not invoiced yet'}</span></button>` }).join('')}</div>`).join('') : `<p class="sub ivpad">${mode === 'quiet' ? `Everyone was invoiced in the last ${QUIET_DAYS} days.` : 'Nobody matches that search.'}</p>`
  return `<div class="in iv">${card(bar + `<div class="ivsc">${body}</div>`, 'ivfull')}</div>`
}
function contactDetail(d, id) {
  const c = d.contacts.find((x) => x.id === id)
  if (!c) return `<div class="in iv">${card(head('Contact') + empty('This contact was deleted.', `<button class="pill m press" data-act="x_inv_back">Back to contacts</button>`))}</div>`
  const t = today(), theirs = d.invoices.filter((i) => i.clientId === id)
  const years = [...new Set([t.slice(0, 4), ...theirs.map((i) => i.issued.slice(0, 4))])].sort(), y = years.includes(S().iv_cyear) ? S().iv_cyear : t.slice(0, 4)
  const inYear = theirs.filter((i) => i.issued.startsWith(y) && i.status !== 'cancelled'), unpaid = theirs.filter((i) => inFilter(i, 'unpaid', t)).sort((a, b) => a.due.localeCompare(b.due))
  const events = theirs.flatMap((i) => [{ day: i.issued, text: 'Issued', i }, ...(i.sentOn ? [{ day: i.sentOn, text: 'Sent', i }] : []), ...(i.paidOn ? [{ day: i.paidOn, text: 'Paid', i }] : []), ...(i.status !== 'paid' && i.status !== 'cancelled' && i.due < t ? [{ day: addDays(i.due, 1), text: 'Overdue', i }] : [])]).sort((a, b) => b.day.localeCompare(a.day)).slice(0, 12)
  const det = [c.street && ['Address', [c.street, [c.zip, c.city].filter(Boolean).join(' '), c.country].filter(Boolean).join(', ')], c.dic && ['DIČ', c.dic], c.email && ['Email', c.email], c.phone && ['Phone', c.phone], c.web && ['Web', c.web], c.dueDays != null && ['Due in', plural(c.dueDays, 'day', 'days')], c.note && ['Note', c.note]].filter(Boolean)
  const left = card(`<div class="ivdh"><button class="ibs press" data-act="x_inv_back" aria-label="Back to contacts">${I('chevl', 18)}</button><div class="t"><h2>${esc(c.name)}</h2><div class="ivstate"><span class="dim">Customer</span>${c.ico ? `<span>IČO ${esc(c.ico)}</span>` : ''}</div></div></div>
  <div class="ivacts"><button class="pill w press" data-act="x_inv_new" data-v="${esc(c.id)}">${I('plus', 15)}Invoice</button><button class="pill m press" data-act="x_inv_cedit" data-v="${esc(c.id)}">Edit</button>${menu('cmore:' + c.id, 'More actions', [['cdel', c.id, ARM === 'cdel:' + c.id ? 'Click again to delete' : 'Delete contact', 'danger']])}</div>
  <div class="ivsc">${det.length ? `<dl class="ivkv ivkv1">${det.map(([k, v]) => `<dt>${k}</dt><dd>${esc(v)}</dd>`).join('')}</dl>` : ''}
  <div class="ivsub">${plural(inYear.length, 'invoice', 'invoices')} in ${y}, ${sumText(inYear)}${yearStep('cyear', years, y)}</div>${chart(periodBuckets(theirs, y, 'months'), 190)}</div>`, 'ivdet', 1)
  const right = card(head('Unpaid invoices', unpaid.length ? `<span class="ivfig">${sumText(unpaid)}</span>` : '') + `<div class="ivsc">${unpaid.length ? rows(unpaid, { hideClient: true }) : `<p class="sub">Everything from ${esc(c.name)} is paid.</p>`}
  ${events.length ? `<div class="ivsub">Events</div><ul class="ivev">${events.map((e) => `<li><span class="dim">${fmtDate(e.day)}</span><span class="ivst is-ev-${e.text.toLowerCase()}">${e.text}</span><button class="ivnum press" data-act="x_inv_open" data-v="${esc(e.i.id)}">${esc(e.i.number)}</button><span class="ivamt">${money(invoiceTotal(e.i), e.i.currency)}</span></li>`).join('')}</ul>` : ''}</div>`, 'ivprev', 2)
  return `<div class="in iv iv2">${left}${right}</div>`
}
function statsTab(d) {
  const t = today(), inv = d.invoices, years = [...new Set([t.slice(0, 4), ...inv.map((i) => i.issued.slice(0, 4))])].sort()
  const y = years.includes(S().iv_year) ? S().iv_year : t.slice(0, 4), per = S().iv_sper || 'months'
  const data = periodBuckets(inv, y, per === 'years' ? 'months' : per), rws = per === 'years' ? periodBuckets(inv, y, 'years') : data
  const tot = (r) => r.paid + r.unpaid, ySum = data.reduce((s, r) => s + tot(r), 0), prev = periodBuckets(inv, String(Number(y) - 1), 'months').reduce((s, r) => s + tot(r), 0)
  const pct = (a, b) => (b ? `${a >= b ? '+' : ''}${(((a - b) / b) * 100).toFixed(1).replace('.', ',')} %` : '')
  const table = `<table class="ivstat"><thead><tr><th></th><th class="n">Invoiced</th><th class="n"></th><th class="n">Paid</th><th class="n">Not paid yet</th></tr></thead><tbody>${rws.map((r, k) => { const p = k > 0 ? tot(rws[k - 1]) : 0; return `<tr><th>${esc(r.name)}</th><td class="n">${money(tot(r), 'CZK', 0)}</td><td class="n ${p && tot(r) < p ? 'down' : 'up'}">${pct(tot(r), p)}</td><td class="n">${money(r.paid, 'CZK', 0)}</td><td class="n">${money(r.unpaid, 'CZK', 0)}</td></tr>` }).join('')}</tbody>${per !== 'years' ? `<tfoot><tr><th>${y}</th><td class="n">${money(ySum, 'CZK', 0)}</td><td class="n ${prev && ySum < prev ? 'down' : 'up'}">${pct(ySum, prev)}</td><td class="n">${money(data.reduce((s, r) => s + r.paid, 0), 'CZK', 0)}</td><td class="n">${money(data.reduce((s, r) => s + r.unpaid, 0), 'CZK', 0)}</td></tr></tfoot>` : ''}</table>`
  const left = card(head('Statistics', `${per === 'years' ? '' : yearStep('year', years, y)}${perSeg(per, 'sper')}`) + chart(rws, 220) + `<div class="ivsc">${table}</div>`, 'ivov', 1)
  const yy = periodBuckets(inv, y, 'years')
  const turn = card(head('Turnover by year') + `<div class="ivsc"><dl class="ivsum">${yy.slice().reverse().map((r) => `<dt>${r.name}</dt><dd>${money(tot(r), 'CZK', 0)}</dd>`).join('') || '<dt class="dim">No invoices yet</dt><dd></dd>'}</dl></div>`, 'ivside grow', 3)
  return `<div class="in iv iv2">${left}<div class="ivcolR" data-k="ivR-${sig()}">${vatCard(d, y, 2)}${turn}</div></div>`
}

/* ---------- the invoice form (V1 src/invoices/form.tsx) ---------- */
function startForm(d, { id, copyOf, clientId } = {}) {
  const profile = d.profile || DEFAULT_PROFILE, t = today(), ex = id && d.invoices.find((i) => i.id === id), src = ex || (copyOf && d.invoices.find((i) => i.id === copyOf))
  const accounts = accountsOf(profile)
  if (ex) { F = { ...structuredClone(ex), origClient: ex.clientId || '', origAccount: ex.accountId || '', lines: ex.lines.map((l) => ({ ...l, qty: String(l.qty), price: String(l.price) })), editId: ex.id, pickedByHand: true, origNumber: ex.number }; return }
  const c = d.contacts.find((x) => x.id === (clientId || (src && src.clientId)))
  const number = nextNumber(d.invoices, profile.numberFormat, t), cur = (src && src.currency) || 'CZK', acc = pickAccount(accounts, cur)
  F = { number, autoNumber: number, vs: vsFromNumber(number), issued: t, taxable: t, due: addDays(t, (c && c.dueDays) ?? profile.dueDays ?? 14), clientId: c ? c.id : src && src.clientId, client: c ? partyOf(c) : src ? src.client : { name: '' }, accountId: (src && src.accountId) || (acc && acc.id), method: (src && src.method) || 'bank', currency: cur, lang: (src && src.lang) || 'cs', lines: src ? src.lines.map((l) => ({ ...l, id: lineId(), qty: String(l.qty), price: String(l.price) })) : [{ id: lineId(), name: '', qty: '1', unit: '', price: '', vat: 21 }], noteBefore: (src && src.noteBefore) || '', noteAfter: (src && src.noteAfter) || '', footer: profile.footer || '', orderNo: '', status: 'open', copyOf }
}
/* a price that cannot be read must stop the invoice, not turn into 0. 1.500 is refused because it could mean 1500 or 1,5 */
const priceOk = (v) => { const t = String(v ?? '').replace(/\s/g, ''); return /^-?\d+([.,]\d+)?$/.test(t) && !/^-?\d{1,3}\.\d{3}$/.test(t) }
function formErr(d) {
  const clash = d.invoices.some((i) => i.number === F.number.trim() && i.id !== F.editId)
  return { client: !String(F.client.name || '').trim() ? 'Pick who the invoice is for.' : '', number: !F.number.trim() ? 'The invoice needs a number.' : clash ? `${F.number} is already used.` : '', lines: !F.lines.some((l) => l.name.trim()) ? 'Describe at least one item.' : F.lines.some((l) => l.name.trim() && !(num(l.qty) > 0)) ? 'Every item needs a quantity above 0.' : F.lines.some((l) => l.name.trim() && !priceOk(l.price)) ? 'Write each price as a plain number, like 1500 or 1500,50.' : totals(F.lines.filter((l) => l.name.trim()).map((l) => ({ ...l, qty: num(l.qty), price: num(l.price) })), !!(d.profile || {}).vatPayer).total < 0 ? 'The total is below zero. Make the discount smaller than the items.' : '', due: F.due < F.issued ? 'The due date is before the issue date.' : '' }
}
function draftInv(d) {
  const profile = d.profile || DEFAULT_PROFILE, acc = accountsOf(profile).find((a) => a.id === F.accountId), ex = F.editId && d.invoices.find((i) => i.id === F.editId)
  return { ...F, id: 'preview', number: F.number.trim(), lines: F.lines.filter((l) => l.name.trim()).map((l) => ({ ...l, qty: num(l.qty), price: num(l.price), vat: Number(l.vat) || 0 })), supplier: ex && ex.status !== 'open' && ex.accountId === F.accountId ? ex.supplier : supplierOf(profile, acc), createdAt: 0, updatedAt: 0 }
}
const frow = (label, ctl, err = '') => `<div class="ivfr${err ? ' err' : ''}"><span class="ivfl">${label}</span><div class="ivfc">${ctl}${err ? `<p class="iverr">${err}</p>` : ''}</div></div>`
const finp = (k, v, attrs = '') => `<input class="ivin" data-ivf="${k}" value="${esc(v ?? '')}" autocomplete="off" ${attrs}>`
function formView(d) {
  const profile = d.profile || DEFAULT_PROFILE, ex = F.editId && d.invoices.find((i) => i.id === F.editId), vat = ex ? !!ex.supplier.vatPayer : !!profile.vatPayer
  const err = F.tried ? formErr(d) : {}, accounts = accountsOf(profile), dueDays = daysBetween(F.issued, F.due), cur = F.currency
  const dueOpts = [...new Set([...DUE_PRESETS, dueDays])].filter((n) => n >= 0).sort((a, b) => a - b).map((n) => [n, n === 0 ? 'On issue' : plural(n, 'day', 'days')])
  const contacts = [...d.contacts].sort((a, b) => a.name.localeCompare(b.name, 'cs'))
  const cl = F.client || {}
  const tot = totals(F.lines.map((l) => ({ ...l, qty: num(l.qty), price: num(l.price) })), vat)
  const left = `<div class="ivfgrid"><div>
    ${frow('Customer', `${contacts.length ? sel('f.client', F.clientId || '', contacts.map((c) => [c.id, c.name]), 'Choose a customer', 'wide') : '<span class="sub">No contacts yet</span>'}<div class="ivhint">${cl.name ? esc([cl.street, [cl.zip, cl.city].filter(Boolean).join(' '), cl.ico && 'IČO ' + cl.ico].filter(Boolean).join(', ')) : ''}<button class="ivlink press" data-act="x_inv_cnew" data-v="form">${I('plus', 14)}New customer</button></div>`, err.client)}
    ${frow('Invoice number', F.editNumber ? finp('number', F.number, 'id="ivNum"') : `<div class="ivinl"><b>${esc(F.number)}</b><button class="ivlink press" data-act="x_inv_fnum">Change</button></div>`, err.number)}
    ${frow('Issue date', dayBtn('f.issued', F.issued, 'Issue date'))}
    ${vat ? frow('Taxable supply', `<span class="ivinl"><b>${fmtDate(F.taxable)}</b><span class="sub">same as the issue date</span></span>`) : ''}
    ${frow('Due', `<div class="ivinl">${sel('f.due', dueDays, dueOpts, 'Due in')}<span class="sub">lands on <b>${fmtDate(F.due)}</b></span></div>`, err.due)}
  </div><div>
    ${frow('Payment', segP('fmethod', F.method, METHODS))}
    ${frow('Currency', sel('f.cur', cur, CURS, 'Currency'))}
    ${F.method === 'bank' ? frow('Bank account', accounts.length ? sel('f.acc', F.accountId || '', accounts.map((a) => [a.id, `${a.label}${a.account ? ', ' + a.account : a.iban ? ', ' + ibanSpaced(a.iban) : ''}`]), 'Bank account', 'wide') : '<span class="sub">No bank account yet. Add one under Settings.</span>') : ''}
    ${frow('Language', sel('f.lang', F.lang, LANGS, 'Language'))}
    ${frow('Variable symbol', `<span class="ivinl"><b>${esc(vsFromNumber(F.number))}</b><span class="sub">from the number</span></span>`)}
    ${frow('Order number', finp('orderNo', F.orderNo))}
  </div></div>
  <div class="ivlines${vat ? ' vat' : ''}"><div class="ivline ivhead" aria-hidden="true"><span>Qty</span><span>Unit</span><span>Description</span><span class="n">Unit price</span>${vat ? '<span>VAT</span>' : ''}<span class="n">Total</span><span></span></div>
  ${F.lines.map((l) => { const base = num(l.qty) * num(l.price); return `<div class="ivline" data-k="${l.id}">${finp(`line:${l.id}:qty`, l.qty, 'inputmode="decimal" aria-label="Quantity"')}${finp(`line:${l.id}:unit`, l.unit, 'placeholder="h, ks" aria-label="Unit"')}${finp(`line:${l.id}:name`, l.name, 'placeholder="What you did" aria-label="Description"')}${finp(`line:${l.id}:price`, l.price, 'inputmode="decimal" class="n" placeholder="0" aria-label="Unit price"')}${vat ? sel('f.vat.' + l.id, Number(l.vat) || 0, [[21, '21 %'], [12, '12 %'], [0, '0 %']], 'VAT rate') : ''}<span class="ivamt">${money(vat ? base * (1 + (Number(l.vat) || 0) / 100) : base, cur)}</span><button type="button" class="ibs press" data-act="x_inv_ldel" data-v="${l.id}" aria-label="Remove item" ${F.lines.length === 1 ? 'disabled' : ''}>${I('x', 15)}</button></div>` }).join('')}
  ${err.lines ? `<p class="iverr">${err.lines}</p>` : ''}<button class="pill m press ivadd" data-act="x_inv_ladd">${I('plus', 15)}Add item</button></div>
  <div class="ivgrand">${vat ? `<div class="ivvt">${tot.byRate.map((r) => `<span>${r.rate} %</span><span>${money(r.base, cur)}</span><span>${money(r.vat, cur)}</span>`).join('')}</div>` : ''}<span>Total</span><b class="num">${money(tot.total, cur)}</b></div>
  <div class="ivnotes"><label>Text above items<textarea class="ivin" data-ivf="noteBefore" rows="2">${esc(F.noteBefore)}</textarea></label><label>Text below items<textarea class="ivin" data-ivf="noteAfter" rows="2">${esc(F.noteAfter)}</textarea></label><label>Footer<textarea class="ivin" data-ivf="footer" rows="2">${esc(F.footer)}</textarea></label></div>`
  const title = ex ? `Edit invoice ${esc(ex.number)}` : F.copyOf ? 'New invoice from a copy' : 'New invoice'
  const foot = `<div class="ivffoot"><button class="pill m press" data-act="x_inv_fdiscard">Discard</button><button class="pill m press ivpvbtn" data-act="x_inv_preview">Preview</button><button class="pill w press" data-act="x_inv_fsave" ${BUSY ? 'disabled' : ''}>${ex ? 'Save invoice' : 'Create invoice'}</button></div>`
  const formCard = card(`<div class="ivdh"><button class="ibs press" data-act="x_inv_fdiscard" aria-label="Back">${I('chevl', 18)}</button><div class="t"><h2>${title}</h2></div></div><div class="ivsc ivform">${left}</div>${foot}`, 'ivdet', 1)
  const prev = card(head('Preview') + `<div class="ivsc">${fitPaper(draftInv(d))}</div>`, 'ivprev ivlive', 2)
  return `<div class="in iv iv2 ivedit">${formCard}${prev}</div>`
}
async function saveForm() {
  const d = data(); F.tried = true
  const e = formErr(d); if (Object.values(e).some(Boolean)) { X.render(); return }
  const lines = F.lines.filter((l) => l.name.trim()).map((l) => ({ name: l.name.trim(), qty: num(l.qty), unit: (l.unit || '').trim(), price: num(l.price), vat: Number(l.vat) || 0 }))
  /* An invoice keeps the customer and the account it was issued with; they are sent only when he picked another one,
     and a copy whose contact was deleted carries the printed details instead. */
  const pickedC = !F.editId || (F.clientId || '') !== F.origClient, hasC = d.contacts.some((c) => c.id === F.clientId)
  const hasA = accountsOf(d.profile || DEFAULT_PROFILE).some((a) => a.id === F.accountId), pickedA = !F.editId || F.accountId !== F.origAccount
  const args = { ...(!pickedC ? {} : hasC ? { contact: F.clientId } : { client: partyOf(F.client) }), lines, issued: F.issued, due: F.due, currency: F.currency, method: F.method, lang: F.lang, order_no: F.orderNo || '', note_before: F.noteBefore || '', note_after: F.noteAfter || '', footer: F.footer || '', ...(F.method === 'bank' && hasA && pickedA ? { account: F.accountId } : {}) }
  if (F.editId) { if (F.number.trim() !== F.origNumber) args.number = F.number.trim() } else if (F.number.trim() !== F.autoNumber) args.number = F.number.trim()
  const r = F.editId ? await op('update_invoice', { invoice: F.editId, ...args }) : await op('create_invoice', args)
  if (!r.ok) { X.render(); return }
  const id = r.id || F.editId, edited = !!F.editId
  F = null; PV = null; S().iv_tab = 'invoices'; S().iv_view = id ? { kind: 'invoice', id } : { kind: 'list' }
  X.toast(edited ? 'Invoice saved' : 'Invoice created')
  X.render()
}

/* ---------- sheets: contact, payment, preview ---------- */
const sheet = (title, body, cls = '') => `<div class="ivsh-bg" data-ivbg="1"><div class="ivsh g ${cls}" role="dialog" aria-label="${esc(title)}"><div class="pd"><div class="t"><h2>${esc(title)}</h2></div><button class="ibs press" data-act="x_inv_shclose" aria-label="Close">${I('x', 16)}</button></div>${body}</div></div>`
const pin = (k, label, v, attrs = '') => `<label>${label}<input class="ivin" data-ivc="${k}" value="${esc(v ?? '')}" autocomplete="off" ${attrs}></label>`
function partyFields(p, pre) {
  return `<label>IČO<span class="ivinl">${`<input class="ivin" data-${pre}="ico" value="${esc(p.ico || '')}" inputmode="numeric" autocomplete="off" id="ivIco">`}<button type="button" class="pill m press" data-act="x_inv_ares" data-v="${pre}" ${(p.busy) || !String(p.ico || '').replace(/\D/g, '') ? 'disabled' : ''}>${p.busy ? 'Looking up' : 'Fill from ARES'}</button></span>${p.aresErr ? `<span class="iverr">${esc(p.aresErr)}</span>` : ''}</label>
  ${pi(pre, 'name', 'Name', p)}<div class="ivtwo">${pi(pre, 'dic', 'DIČ', p)}${pi(pre, 'email', 'Email', p)}</div>${pi(pre, 'street', 'Street', p)}<div class="ivtwo ivzip">${pi(pre, 'zip', 'ZIP', p)}${pi(pre, 'city', 'City', p)}</div><div class="ivtwo">${pi(pre, 'country', 'Country', p)}${pi(pre, 'phone', 'Phone', p)}</div>`
}
const pi = (pre, k, label, p) => `<label>${label}<input class="ivin" data-${pre}="${k}" value="${esc(p[k] ?? '')}" autocomplete="off"></label>`
function contactSheet() {
  const c = CS.c
  return sheet(CS.id ? `Edit ${CS.orig}` : 'New contact', `<div class="pform ivpf">${partyFields(c, 'ivc')}<label>Due in days for this customer<input class="ivin ivw-sm" data-ivc="dueDays" value="${esc(c.dueDays ?? '')}" inputmode="numeric" placeholder="Default" autocomplete="off"></label><div class="pchs"><button class="pill w press" data-act="x_inv_csave" ${!String(c.name || '').trim() || BUSY ? 'disabled' : ''}>${CS.id ? 'Save contact' : 'Add contact'}</button><button class="pill m press" data-act="x_inv_shclose">Cancel</button></div></div>`)
}
function paySheet(d) {
  const inv = d.invoices.find((i) => i.id === PAY.id); if (!inv) return ''
  return sheet(`Record payment for ${inv.number}`, `<div class="pform ivpf"><div class="ivpayamt"><b class="num">${money(invoiceTotal(inv), inv.currency)}</b><span class="sub">from ${esc(inv.client.name)}</span></div><div class="plabel">Paid on</div>${dayBtn('pay', PAY.day, 'Paid on', today())}<div class="pchs"><button class="pill w press" data-act="x_inv_pay" ${BUSY ? 'disabled' : ''}>Record payment</button><button class="pill m press" data-act="x_inv_shclose">Cancel</button></div></div>`)
}
async function aresLookup(ico) {
  const clean = String(ico || '').replace(/\D/g, '')
  if (clean.length < 6 || clean.length > 8) throw new Error('An IČO has 8 digits.')
  let r
  try { r = await fetch(`https://ares.gov.cz/ekonomicke-subjekty-v-be/rest/ekonomicke-subjekty/${clean.padStart(8, '0')}`) } catch { throw new Error('ARES did not answer. Try again in a moment.') }
  if (r.status === 404) throw new Error('ARES has no company with this IČO.')
  if (!r.ok) throw new Error('ARES did not answer. Try again in a moment.')
  const j = await r.json(), s = j.sidlo || {}
  const no = `${s.cisloDomovni ?? ''}${s.cisloOrientacni ? `/${s.cisloOrientacni}${s.cisloOrientacniPismeno ?? ''}` : ''}`
  const street = (j.adresaDorucovaci && j.adresaDorucovaci.radekAdresy1) || [s.nazevUlice || s.nazevCastiObce, no].filter(Boolean).join(' ')
  const line3 = j.adresaDorucovaci && j.adresaDorucovaci.radekAdresy3 ? j.adresaDorucovaci.radekAdresy3.match(/^(\d{3}\s?\d{2})\s+(.+)$/) : null
  return { name: j.obchodniJmeno || '', dic: j.dic || '', street, zip: line3 ? line3[1].replace(/\s/g, '') : s.psc ? String(s.psc) : '', city: line3 ? line3[2] : s.nazevObce || '', country: s.nazevStatu || 'Česká republika' }
}

/* ---------- settings (V1 SettingsForm) ---------- */
function startSettings(d) { const base = { ...DEFAULT_PROFILE, ...(d.profile || {}) }; SET = { ...structuredClone(base), accounts: structuredClone(accountsOf(base)) } }
function settingsTab(d) {
  if (!SET) startSettings(d)
  const p = SET, accounts = p.accounts || []
  const det = card(head('Your details') + `<div class="ivsc"><div class="pform ivpf">${partyFields(p, 'ivs')}${pi('ivs', 'web', 'Website', p)}</div></div>`, 'ivscol', 1)
  const acc = card(head('Bank accounts') + `<div class="ivsc">${accounts.length ? '' : '<p class="sub">No account yet. Invoices paid by bank transfer need one for the account number and the QR code.</p>'}${accounts.map((a) => {
    const auto = czIban(a.account || ''), iban = (a.iban || auto || '').replace(/\s/g, '')
    const sample = iban && (a.currency || 'CZK') !== 'USD' ? spayd({ supplier: { iban, swift: a.swift }, currency: a.currency || 'CZK', lines: [{ qty: 1, price: 1000 }], vs: '20260001', due: '', number: 'SAMPLE' }) : ''
    return `<div class="ivacc" data-k="${esc(a.id)}"><div class="ivacch"><input class="ivin" data-ivsa="${esc(a.id)}:label" value="${esc(a.label)}" aria-label="Account name" autocomplete="off">${sel('s.cur.' + a.id, a.currency || 'CZK', CURS, 'Account currency')}<button type="button" class="pill ${a.isDefault ? 'w' : 'm'} press" data-act="x_inv_sdef" data-v="${esc(a.id)}" aria-pressed="${!!a.isDefault}">${a.isDefault ? 'Default' : 'Make default'}</button><button type="button" class="ibs press" data-act="x_inv_sdrop" data-v="${esc(a.id)}" aria-label="Remove ${esc(a.label)}">${I('x', 15)}</button></div>
    <div class="pform ivpf"><label>Account number<input class="ivin" data-ivsa="${esc(a.id)}:account" value="${esc(a.account || '')}" placeholder="123456789/0800" autocomplete="off"></label><div class="ivtwo"><label>IBAN<input class="ivin" data-ivsa="${esc(a.id)}:iban" value="${esc(a.iban || '')}" placeholder="${auto ? ibanSpaced(auto) : 'For foreign accounts'}" autocomplete="off"></label><label>SWIFT<input class="ivin" data-ivsa="${esc(a.id)}:swift" value="${esc(a.swift || '')}" autocomplete="off"></label></div></div>
    ${auto && !a.iban ? `<p class="sub">IBAN from the account number: <b>${ibanSpaced(auto)}</b></p>` : ''}${sample ? `<div class="ivqr"><div class="ivqrbox">${qrSvg(sample, 96, 'QR payment code sample')}</div><p class="sub">The QR payment code on invoices pays into this account. Sample for ${money(1000, a.currency || 'CZK', 0)}.</p></div>` : ''}</div>`
  }).join('')}<button class="pill m press ivadd" data-act="x_inv_sadd">${I('plus', 15)}Add bank account</button><p class="sub">An invoice takes the account in its currency by itself, else the default. You can change it on each invoice.</p></div>`, 'ivscol', 2)
  const nxt = nextNumber(d.invoices, p.numberFormat, today())
  const defs = card(head('Invoice defaults') + `<div class="ivsc"><div class="pform ivpf"><div class="plabel">VAT</div>${segP('svat', p.vatPayer ? 'yes' : 'no', [['no', 'Not a VAT payer'], ['yes', 'VAT payer']])}<div class="ivtwo"><label>Number format<input class="ivin" data-ivs="numberFormat" value="${esc(p.numberFormat)}" autocomplete="off"></label><label>Due in days<input class="ivin" data-ivs="dueDays" value="${esc(p.dueDays)}" inputmode="numeric" autocomplete="off"></label></div><p class="sub">Next: ${esc(nxt)}. YYYY year, MM month, NNNN counter.</p>${pi('ivs', 'regNote', 'Register line', p)}${pi('ivs', 'footer', 'Default footer', p)}</div></div>
  <div class="ivffoot"><button class="pill w press" data-act="x_inv_ssave" ${BUSY ? 'disabled' : ''}>Save details</button></div>`, 'ivscol', 3)
  return `<div class="in iv iv3">${det}${acc}${defs}</div>`
}

/* ---------- page ---------- */
function page() {
  POP = ''
  if (!core.ready) return `<div class="in iv">${card(head('Invoices') + '<p class="sub">Loading</p>')}</div>`
  const d = data()
  if (!d) return `<div class="in iv">${card(head('Invoices') + `<p class="sub">${L.err ? 'Could not load the invoices: ' + esc(L.err) : 'Loading'}</p>`)}</div>`
  const t = tab(), v = view()
  let html
  if (F) html = formView(d)
  else if (t === 'overview') html = overview(d)
  else if (t === 'invoices') html = v.kind === 'invoice' ? detail(d, v.id) : listTab(d)
  else if (t === 'contacts') html = v.kind === 'contact' ? contactDetail(d, v.id) : contactsTab(d)
  else if (t === 'stats') html = statsTab(d)
  else html = settingsTab(d)
  const notice = !(d.profile && d.profile.name) && t !== 'settings' && !F ? `<div class="ivnotice g"><span>Your name, IČO, address and bank account go on every invoice.</span><button class="pill w press" data-act="x_inv_tab" data-v="settings">Fill in your details</button></div>` : ''
  const sh = CS ? contactSheet() : PAY ? paySheet(d) : PV && F ? sheet('Preview', `<div class="ivsc ivpvsc">${fitPaper(draftInv(d))}</div>`, 'wide') : ''
  requestAnimationFrame(() => { fitAll(); drawPop() })
  return html.replace(/^<div class="in iv/, `<div class="in iv${notice ? ' hasnote' : ''}`).replace(/<\/div>$/, notice + sh + '</div>')
}
function slot() {
  const t = F ? 'invoices' : tab(), v = view()
  const seg = `<div class="seg g hseg" data-seg role="tablist">${TABS.map(([k, l, ic]) => `<button class="press" role="tab" data-act="x_inv_tab" data-v="${k}" aria-pressed="${t === k}" aria-label="${l}" title="${l}">${I(ic, 19)}<span>${l}</span></button>`).join('')}<i class="lens g"></i></div>`
  const btn = F ? '' : t === 'contacts' && v.kind !== 'contact' ? `<button class="pill w press ivtop" data-act="x_inv_cnew">${I('plus', 16)}New contact</button>` : `<button class="pill w press ivtop" data-act="x_inv_new">${I('plus', 16)}New invoice</button>`
  return seg + btn
}

/* ---------- actions ---------- */
function closePops() { const was = LB || MENU || DP; popBack(); LB = null; MENU = null; DP = null; POP = ''; if (popRoot && popRoot.__h) popRoot.innerHTML = popRoot.__h = ''; return !!was }
async function act(a, v) {
  const s = S(), d = data()
  if (a !== 'menu' && a !== 'del' && a !== 'cdel') { if (ARM && !(a === 'del' || a === 'cdel')) ARM = null }
  switch (a) {
    case 'tab': closePops(); F = null; s.iv_tab = v; s.iv_view = { kind: 'list' }; if (v === 'settings') SET = null; break
    case 'list': closePops(); s.iv_tab = 'invoices'; s.iv_view = { kind: 'list' }; s.iv_f = v; s.iv_q = ''; break
    case 'filter': s.iv_f = v; s.iv_q = ''; { const i = document.getElementById('ivQ'); if (i) i.value = '' } break
    case 'ord': s.iv_ord = v; break
    case 'cm': s.iv_cm = v; break
    case 'per': s.iv_per = v; break
    case 'sper': s.iv_sper = v; break
    case 'year': if (v) s.iv_year = v; break
    case 'cyear': if (v) s.iv_cyear = v; break
    case 'open': closePops(); s.iv_tab = 'invoices'; s.iv_view = { kind: 'invoice', id: v }; break
    case 'contact': closePops(); s.iv_tab = 'contacts'; s.iv_view = { kind: 'contact', id: v }; s.iv_cyear = null; break
    case 'back': closePops(); s.iv_view = { kind: 'list' }; break
    case 'new': closePops(); if (d) startForm(d, { clientId: v || undefined }); break
    case 'edit': closePops(); if (d) startForm(d, { id: v }); break
    case 'dup': closePops(); if (d) startForm(d, { copyOf: v }); break
    case 'menu': MENU = MENU === v ? null : v; LB = null; DP = null; break
    case 'lb': LB = LB === v ? null : v; MENU = null; DP = null; break
    case 'dp': { if (DP && DP.key === v) DP = null; else { const cur = v === 'pay' ? PAY.day : F && F[v.slice(2)]; DP = { key: v, m: String(cur || today()).slice(0, 7) } } LB = null; MENU = null; break }
    case 'dpnav': { const [y, m] = DP.m.split('-').map(Number), n = new Date(y, m - 1 + Number(v), 1); DP.m = `${n.getFullYear()}-${String(n.getMonth() + 1).padStart(2, '0')}`; break }
    case 'dpick': { const [k, day] = v.split('|'); DP = null; if (k === 'pay') PAY.day = day; else if (k === 'f.issued' && F) { const gap = daysBetween(F.issued, F.due); if (F.taxable === F.issued) F.taxable = day; F.issued = day; F.due = addDays(day, gap)
      /* the saved number follows the issue date (a January date starts the new year), so the form shows that one */
      if (!F.editId && F.number === F.autoNumber) { const d = data(); F.number = F.autoNumber = nextNumber(d.invoices, (d.profile || DEFAULT_PROFILE).numberFormat, day); F.vs = vsFromNumber(F.number) } } break }
    case 'pick': pick(v, d); break
    case 'fmethod': F.method = v; break
    case 'fnum': F.editNumber = true; X.render(); setTimeout(() => { const i = document.getElementById('ivNum'); if (i) i.focus() }, 0); return
    case 'ladd': { const last = F.lines.at(-1) || {}; F.lines.push({ id: lineId(), name: '', qty: '1', unit: last.unit || '', price: '', vat: last.vat ?? 21 }); break }
    case 'ldel': if (F.lines.length > 1) F.lines = F.lines.filter((l) => l.id !== v); break
    case 'fdiscard': F = null; PV = null; break
    case 'preview': PV = true; break
    case 'fsave': await saveForm(); return
    case 'print': { const inv = d && d.invoices.find((i) => i.id === v); if (inv) printInv(inv); return }
    case 'payopen': closePops(); PAY = { id: v, day: today() }; break
    case 'pay': { const r = await op('set_invoice_status', { invoice: PAY.id, action: 'paid', date: PAY.day }); if (r.ok) { PAY = null; X.toast('Payment recorded') } break }
    case 'paytoday': closePops(); if ((await op('set_invoice_status', { invoice: v, action: 'paid' })).ok) X.toast('Payment recorded'); break
    case 'sent': case 'unpaid': case 'cancel': case 'restore': {
      closePops(); const r = await op('set_invoice_status', { invoice: v, action: a })
      if (r.ok) X.toast({ sent: 'Marked as sent', unpaid: 'Marked as unpaid', cancel: 'Invoice cancelled', restore: 'Invoice restored' }[a]); break
    }
    case 'del': if (ARM !== 'del:' + v) { ARM = 'del:' + v; break } { ARM = null; closePops(); const ex0 = d.invoices.find((x) => x.id === v), ex = ex0 && JSON.parse(JSON.stringify(ex0)); const r = await op('delete_invoice', { invoice: v }); if (r.ok) { s.iv_view = { kind: 'list' }; if (ex && globalThis.__mcUndo) globalThis.__mcUndo(`Deleted invoice ${ex.number}`, async () => { const u = await op('restore_invoice', { invoice: ex }); if (u.ok) { X.toast('Put back'); X.render() } }); else X.toast('Invoice deleted') } } break
    case 'cdel': if (ARM !== 'cdel:' + v) { ARM = 'cdel:' + v; break } { ARM = null; closePops(); if (await delContact(v)) { s.iv_view = { kind: 'list' }; X.toast('Contact deleted') } } break
    case 'cnew': closePops(); CS = { c: { name: '', ico: '', dic: '', street: '', city: '', zip: '', country: 'Česká republika', email: '', phone: '', web: '', note: '', dueDays: '' }, fromForm: v === 'form' }; break
    case 'cedit': { closePops(); const c = d.contacts.find((x) => x.id === v); if (c) CS = { id: c.id, orig: c.name, c: { ...c, dueDays: c.dueDays ?? '' } }; break }
    case 'csave': await saveContact(); return
    case 'shclose': CS = null; PAY = null; PV = null; DP = null; LB = null; break
    case 'ares': await ares(v); return
    case 'svat': SET.vatPayer = v === 'yes'; break
    case 'sdef': SET.accounts = SET.accounts.map((x) => ({ ...x, isDefault: x.id === v })); break
    case 'sdrop': { const rest = SET.accounts.filter((x) => x.id !== v); if (rest.length && !rest.some((x) => x.isDefault)) rest[0] = { ...rest[0], isDefault: true }; SET.accounts = rest; break }
    case 'sadd': SET.accounts = [...SET.accounts, { id: `acc-${Date.now().toString(36)}`, label: SET.accounts.length ? 'Another account' : 'Main account', currency: 'CZK', isDefault: !SET.accounts.length }]; break
    case 'ssave': if (await saveSettings(d)) X.toast('Saved. New invoices use these details.'); break
  }
  X.render()
}
function pick(v, d) {
  const [k, val] = [v.slice(0, v.indexOf('|')), v.slice(v.indexOf('|') + 1)]
  LB = null
  const accounts = accountsOf((d && d.profile) || DEFAULT_PROFILE)
  if (k === 'f.client') { const c = d.contacts.find((x) => x.id === val); if (c) { F.clientId = c.id; F.client = partyOf(c); if (c.dueDays != null) F.due = addDays(F.issued, c.dueDays) } }
  else if (k === 'f.due') F.due = addDays(F.issued, Number(val))
  else if (k === 'f.cur') { F.currency = val; if (!F.pickedByHand) { const a = pickAccount(accounts, val); if (a) F.accountId = a.id } }
  else if (k === 'f.acc') { F.accountId = val; F.pickedByHand = true }
  else if (k === 'f.lang') F.lang = val
  else if (k.startsWith('f.vat.')) { const l = F.lines.find((x) => x.id === k.slice(6)); if (l) l.vat = Number(val) }
  else if (k.startsWith('s.cur.')) { const a = SET.accounts.find((x) => x.id === k.slice(6)); if (a) a.currency = val }
}
/* No connector operation covers these two, so they use data.js's table helpers, the way V1 writes them
   (src/invoicecloud.ts): the settings row, the account rows, and a deleted_at stamp for what was removed. */
const nul = (v) => (v === undefined || v === '' ? null : v)
async function saveSettings(d) {
  if (BUSY || !SET) return false
  const now = Date.now(), { accounts = [], id, updatedAt, account, iban, swift, busy, aresErr, ...rest } = SET
  const profile = { ...rest, dueDays: Math.max(0, Math.round(num(SET.dueDays))) }
  const accs = accounts.map((a) => ({ ...a, label: String(a.label || '').trim() || 'Account', account: String(a.account || '').trim() || undefined, iban: String(a.iban || '').replace(/\s/g, '').toUpperCase() || undefined, swift: String(a.swift || '').trim().toUpperCase() || undefined }))
  if (!X.REAL.on) { const b = core.blob(); b.invoiceProfile = [{ ...profile, accounts: accs, id: 'me', updatedAt: now }]; SET = null; return true }
  const mod = X.REAL.mod
  if (typeof mod.invoiceSettings !== 'function') { X.toast('Saving your details is not available yet'); return false }
  BUSY = true
  try {
    const was = new Set(accountsOf((d && d.profile) || {}).map((a) => a.id)), keep = new Set(accs.map((a) => a.id))
    const r1 = await mod.invoiceSettings(profile); if (!r1.ok) { X.toast('Not saved: ' + r1.message); return false }
    const at = new Date(now).toISOString()
    const r2 = accs.length ? await mod.invoiceUpsert('mc_invoice_accounts', accs.map((a) => ({ id: a.id, label: a.label, account: nul(a.account), iban: nul(a.iban), swift: nul(a.swift), currency: a.currency || null, is_default: !!a.isDefault, updated_at: at, deleted_at: null }))) : { ok: true }
    if (!r2.ok) { X.toast('Accounts not saved: ' + r2.message); return false }
    const gone = [...was].filter((x) => !keep.has(x) )
    if (gone.length) { const r3 = await mod.invoiceDelete('mc_invoice_accounts', gone); if (!r3.ok) { X.toast('Could not remove an account: ' + r3.message); return false } }
    SET = null; L.at = 0; BUSY = false; await loadLive(); return true
  } finally { BUSY = false }
}
async function delContact(id) {
  if (!X.REAL.on) { const b = core.blob(); b.invoiceClients = (b.invoiceClients || []).filter((c) => c.id !== id); return true }
  const mod = X.REAL.mod
  if (typeof mod.invoiceDelete !== 'function') { X.toast('Deleting contacts is not available yet'); return false }
  const r = await mod.invoiceDelete('mc_invoice_contacts', [id])
  if (!r.ok) { X.toast('Not deleted: ' + r.message); return false }
  L.at = 0; await loadLive(); return true
}
async function saveContact() {
  const c = CS.c; if (!String(c.name || '').trim()) return
  const dd = String(c.dueDays ?? '').trim()
  const args = { ...(CS.id ? { id: CS.id } : {}), ...Object.fromEntries(['name', 'ico', 'dic', 'street', 'city', 'zip', 'country', 'email', 'phone', 'web', 'note'].map((k) => [k, String(c[k] ?? '').trim()])), ...(dd ? { due_days: Math.max(0, Math.round(num(dd))) } : CS.id ? { due_days: null } : {}) }
  const r = await op('save_invoice_contact', args)
  if (!r.ok) { X.render(); return }
  const id = r.id || CS.id, fromForm = CS.fromForm
  CS = null
  if (fromForm && F) { const row = (data().contacts || []).find((x) => x.id === id); F.clientId = id; F.client = partyOf(row || args); const due = row ? row.dueDays : args.due_days; if (due != null) F.due = addDays(F.issued, due) }
  else if (id) { S().iv_tab = 'contacts'; S().iv_view = { kind: 'contact', id } }
  X.toast(args.id ? 'Contact saved' : 'Contact added')
  X.render()
}
async function ares(pre) {
  const tgt = pre === 'ivs' ? SET : CS && CS.c; if (!tgt) return
  tgt.busy = true; tgt.aresErr = ''; X.render()
  try { Object.assign(tgt, await aresLookup(tgt.ico)) } catch (e) { tgt.aresErr = e.message }
  tgt.busy = false; X.render()
}

/* ---------- inputs, outside clicks, Escape ---------- */
function onInput(e) {
  const el = e.target; if (!el || !el.dataset) return
  if (el.id === 'ivQ') { S().iv_q = el.value; X.render(); return }
  if (el.id === 'ivCQ') { S().iv_cq = el.value; X.render(); return }
  const f = el.dataset.ivf
  if (f && F) {
    if (f.startsWith('line:')) { const [, id, k] = f.split(':'), l = F.lines.find((x) => x.id === id); if (l) l[k] = el.value }
    else if (f === 'number') F.number = el.value
    else F[f] = el.value
    X.render(); return
  }
  if (el.dataset.ivc && CS) { CS.c[el.dataset.ivc] = el.value; X.render(); return }
  if (el.dataset.ivs && SET) { SET[el.dataset.ivs] = el.value; if (el.dataset.ivs === 'numberFormat' || el.dataset.ivs === 'ico') X.render(); return }
  if (el.dataset.ivsa && SET) { const [id, k] = el.dataset.ivsa.split(':'), a = SET.accounts.find((x) => x.id === id); if (a) { a[k] = el.value; X.render() } }
}
function onDown(e) {
  if (!(LB || MENU || DP)) return
  if (e.target.closest && e.target.closest('.ivselw,#ivroot')) return
  closePops(); X.render()
}
function onKey(e) {
  if (e.key === 'Enter' && e.target && e.target.id === 'ivIco') { e.preventDefault(); ares(e.target.dataset.ivc !== undefined ? 'ivc' : 'ivs'); return }
  if (POP && popRoot && popRoot.contains(document.activeElement)) {
    const day = !!popRoot.querySelector('.ivdp'), step = { ArrowDown: day ? 7 : 1, ArrowUp: day ? -7 : -1, ArrowRight: day ? 1 : 0, ArrowLeft: day ? -1 : 0 }[e.key]
    if (step) { const bs = popBtns(), i = bs.indexOf(document.activeElement); e.preventDefault(); bs[Math.max(0, Math.min(bs.length - 1, i + step))].focus(); return }
    if (e.key === 'Tab' && !day) { const b = document.querySelector('.ivselw>[aria-expanded=true]'); closePops(); if (b) b.focus({ preventScroll: true }); setTimeout(() => X.render(), 0); return }
  }
  if (e.key !== 'Escape' || !isMine()) return
  if (closePops()) { e.stopPropagation(); X.render(); return }
  if (CS || PAY || PV) { CS = null; PAY = null; PV = null; e.stopPropagation(); X.render() }
}
const isMine = () => S().p === 'invoices' || S().p === 'binvoices'
function onClick(e) { if (e.target && e.target.dataset && e.target.dataset.ivbg && (CS || PAY || PV)) { CS = null; PAY = null; PV = null; X.render() } }

export function init(ctx) {
  addEventListener('mc-sync', (e) => { if (e.detail !== 'tick') L.at = 0 })
  X = ctx
  Object.assign(ctx.P, {
    inv: '<path d="M14 3v4a1 1 0 0 0 1 1h4"/><path d="M17 21H7a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h7l5 5v11a2 2 0 0 1-2 2z"/><path d="M9 7h1M9 13h6M13 17h2"/>',
    ivgrid: '<rect x="4" y="4" width="7" height="7" rx="1.5"/><rect x="13" y="4" width="7" height="7" rx="1.5"/><rect x="4" y="13" width="7" height="7" rx="1.5"/><rect x="13" y="13" width="7" height="7" rx="1.5"/>',
    ivbars: '<path d="M4 20h16M7 16v-5M12 16V6M17 16v-8"/>',
  })
  document.head.insertAdjacentHTML('beforeend', '<link rel="stylesheet" href="inv.css?v=250841x">')
  core.seed(seedDemo)
  document.addEventListener('input', onInput)
  document.addEventListener('pointerdown', onDown, true)
  document.addEventListener('keydown', onKey, true)
  document.addEventListener('click', onClick)
  window.addEventListener('resize', () => { if (isMine()) { fitAll(); drawPop() } })
  document.addEventListener('scroll', (e) => { 
    if (!POP || (popRoot && popRoot.contains(e.target))) return
    const at = document.querySelector('.ivselw>[aria-expanded=true]'), box = e.target.getBoundingClientRect && at && e.target.contains(at) ? e.target.getBoundingClientRect() : null
    const r = box && at.getBoundingClientRect(), y = r && r.top + r.height / 2
    if (box && (y < Math.max(0, box.top) || y > Math.min(innerHeight, box.bottom))) { closePops(); X.render() } else drawPop() // its row scrolled away: the menu goes too
  }, true)
  const left = () => setTimeout(() => { if (POP && !isMine()) closePops() }, 0)
  for (const ev of ['click', 'keydown', 'popstate', 'hashchange']) addEventListener(ev, left)
  /* Invoices live in Business only; `invoices` is the old Life address and lands there (goHash) */
  const pg = { title: 'Invoices', render: page, slot }
  return { pages: { invoices: pg, binvoices: { ...pg, side: { ws: 'biz', label: 'Invoices', icon: 'inv', at: 1 } } }, act: (a, v) => { act(a, v) } }
}
