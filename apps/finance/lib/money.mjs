// The one business bank account. Every line is one of: money from a customer, a business cost, a transfer to or from you, tax, money
// moved between the business's own accounts, or still to check. Figures are cash figures of the account; profit for tax is worked out
// in Bookkeeping (invoice dates, depreciation). Money is integer cents. Same database file as the bank import, so Bookkeeping can match.
export const TYPES = ["customer", "cost", "owner", "tax", "moved", "check"];
export const PAGE = 100;
const DEFAULT_PERCENT = 30;

export const SCHEMA = `
CREATE TABLE IF NOT EXISTS biz_mark(account TEXT NOT NULL, seq TEXT NOT NULL, type TEXT NOT NULL, PRIMARY KEY(account, seq));
CREATE TABLE IF NOT EXISTS biz_rule(mkey TEXT NOT NULL, incoming INTEGER NOT NULL, type TEXT NOT NULL, PRIMARY KEY(mkey, incoming));
CREATE TABLE IF NOT EXISTS biz_owner(iban TEXT PRIMARY KEY);
CREATE TABLE IF NOT EXISTS biz_reject(key TEXT NOT NULL, invoice TEXT NOT NULL, PRIMARY KEY(key, invoice));
`;

const fail = (status, message) => Object.assign(new Error(message), { status });

/** Every line with its type: your own choice for the line, else what you told for your own account or this payee, else what it looks like. */
export function lines(db) {
  const marks = new Map(db.prepare("SELECT account, seq, type FROM biz_mark").all().map((r) => [`${r.account}|${r.seq}`, String(r.type)]));
  const rules = new Map(db.prepare("SELECT mkey, incoming, type FROM biz_rule").all().map((r) => [`${r.mkey}|${r.incoming}`, String(r.type)]));
  const owner = new Set(db.prepare("SELECT iban FROM biz_owner").all().map((r) => String(r.iban)));
  const own = new Set(db.prepare("SELECT iban FROM accounts").all().map((r) => String(r.iban)));
  return db.prepare("SELECT id, account, seq, date, amount, balance, counterIban, name, description, merchant, mkey FROM tx ORDER BY date DESC, id DESC").all().map((r) => {
    const incoming = Number(r.amount) > 0 ? 1 : 0;
    const looks = own.has(String(r.counterIban)) && r.counterIban !== r.account ? "moved" : /belastingdienst/i.test(String(r.name)) ? "tax" : incoming ? "customer" : "check";
    const type = marks.get(`${r.account}|${r.seq}`) ?? (owner.has(String(r.counterIban)) ? "owner" : rules.get(`${r.mkey}|${incoming}`) ?? looks);
    return { ...r, amount: Number(r.amount), type };
  });
}

export const percentOf = (db) => Number(db.prepare("SELECT v FROM meta WHERE k = 'bizAside'").get()?.v ?? DEFAULT_PERCENT);

/** The account at this moment: the last balance of every account. */
function balanceOf(all) {
  const last = new Map();
  for (const l of all) if (l.balance !== null && !last.has(l.account)) last.set(l.account, Number(l.balance));
  return [...last.values()].reduce((s, v) => s + v, 0);
}

/** One year of the account, with what to set aside and what you can take now. */
export function year(db, { year: wanted, page = 0 } = {}) {
  const all = lines(db);
  const years = [...new Set(all.map((l) => Number(String(l.date).slice(0, 4))))].sort((a, b) => b - a);
  const y = years.includes(Number(wanted)) ? Number(wanted) : years[0] ?? new Date().getFullYear();
  const rows = all.filter((l) => String(l.date).startsWith(String(y)));
  const sum = (type) => rows.filter((l) => l.type === type).reduce((s, l) => s + l.amount, 0);
  const income = sum("customer"), costs = -sum("cost"), result = income - costs, taken = -sum("owner"), taxPaid = -sum("tax");
  const percent = percentOf(db), aside = Math.max(0, Math.round((Math.max(0, result) * percent) / 100) - taxPaid), balance = balanceOf(all);
  const size = Math.max(0, Math.trunc(Number(page) || 0));
  return {
    year: y, years, percent, count: rows.length, page: size, size: PAGE,
    figures: { income, costs, result, taken, taxPaid, aside, balance, available: y === years[0] ? Math.max(0, balance - aside) : null, unchecked: rows.filter((l) => l.type === "check").length },
    rows: rows.slice(size * PAGE, (size + 1) * PAGE).map((l) => ({ id: l.id, date: l.date, amount: l.amount, type: l.type, name: l.merchant || l.name, text: String(l.description).slice(0, 120) })),
  };
}

const line = (db, id) => {
  const r = db.prepare("SELECT account, seq, amount, counterIban, mkey FROM tx WHERE id = ?").get(Number(id) || 0);
  if (!r) throw fail(404, "Not found");
  return r;
};

/** What one line is; with `always` also every other line of this payee in the same direction. */
export function mark(db, { id, type, always }) {
  if (!TYPES.includes(type)) throw fail(400, "Unknown type");
  const r = line(db, id);
  if (always && r.mkey) {
    db.prepare("INSERT INTO biz_rule(mkey, incoming, type) VALUES (?, ?, ?) ON CONFLICT(mkey, incoming) DO UPDATE SET type = excluded.type").run(r.mkey, Number(r.amount) > 0 ? 1 : 0, type);
    db.prepare("DELETE FROM biz_mark WHERE account = ? AND seq = ?").run(r.account, r.seq);
  } else db.prepare("INSERT INTO biz_mark(account, seq, type) VALUES (?, ?, ?) ON CONFLICT(account, seq) DO UPDATE SET type = excluded.type").run(r.account, r.seq, type);
  return { ok: true };
}

/** The other account of this line is your private one: everything to and from it is a transfer to or from you. */
export function mine(db, { id }) {
  const r = line(db, id);
  if (!r.counterIban) throw fail(400, "This line has no other account");
  db.prepare("INSERT OR IGNORE INTO biz_owner(iban) VALUES (?)").run(r.counterIban);
  return { ok: true };
}

export function setPercent(db, { percent }) {
  if (!Number.isInteger(percent) || percent < 0 || percent > 60) throw fail(400, "Give a whole percentage from 0 to 60");
  db.prepare("INSERT INTO meta(k, v) VALUES ('bizAside', ?) ON CONFLICT(k) DO UPDATE SET v = excluded.v").run(String(percent));
  return { ok: true };
}
