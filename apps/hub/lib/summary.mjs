// The overview of the business: a few figures from each app, worked out here from what the apps already keep. The hub stores nothing.
import { cleanYear } from "../../../../apps/bookkeeping/lib/model.mjs";
import { korStatus, yearOverview } from "../../../../apps/bookkeeping/lib/calc.mjs";

const NEXT_TASKS = 5;
const sum = (list, f) => list.reduce((s, x) => s + f(x), 0);

/** Open, late and draft invoices. rows: bookkeeping's invoiceRow of every invoice. */
export function invoiceSummary(rows) {
  const open = rows.filter((r) => r.state === "open" || r.state === "overdue"), late = rows.filter((r) => r.state === "overdue");
  return { open: open.length, openCents: sum(open, (r) => r.toPay), late: late.length, lateCents: sum(late, (r) => r.toPay), drafts: rows.filter((r) => r.state === "draft").length };
}

/** The business year, on its own: no other income of a person is ever counted. */
export function booksSummary({ year, data, rows, today }) {
  const inputs = { ...cleanYear(year, data.years[year]), otherIncomeCents: 0, lijfrenteCents: 0 };
  const out = yearOverview({ year, data, invoices: rows.filter((r) => r.date), inputs, today });
  if (!out.supported) return { year, supported: false };
  const f = out.figures;
  return { year, supported: true, revenue: f.revenue, costs: f.costs, profit: f.profit, taxEstimate: f.taxEstimate, kor: korStatus(f.revenue) };
}

/** How many documents, and the open deadlines. facts: what the Documents app's provider reads (counts and dates, no titles). */
export function documentSummary(facts, today) {
  return { count: facts.counts.reduce((n, c) => n + c.n, 0), late: facts.due.filter((d) => d.date < today).length, next: facts.due.find((d) => d.date >= today)?.date ?? "" };
}

/** Open tasks, how many are late, and the first few with a date. */
export function plannerSummary(tasks, today) {
  const open = (Array.isArray(tasks) ? tasks : []).filter((t) => t && !t.done_at && !t.deleted_at && typeof t.title === "string");
  const dated = open.filter((t) => typeof t.due === "string").sort((a, b) => a.due.localeCompare(b.due));
  return { open: open.length, late: dated.filter((t) => t.due < today).length, next: dated.slice(0, NEXT_TASKS).map((t) => ({ title: t.title.slice(0, 120), due: t.due })) };
}

/** The deadlines made from a template (and payment reminders) still open: how many, and the first date. */
export function deadlineSummary(tasks) {
  const open = (Array.isArray(tasks) ? tasks : []).filter((t) => t && !t.done_at && !t.deleted_at && /^(tpl|remind)-/.test(t.id) && typeof t.due === "string");
  return { open: open.length, next: open.map((t) => t.due).sort()[0] ?? "" };
}

/** The studio profile last saved. cv: the resume app's stored file, or null. */
export function profileSummary(stored) {
  const cvs = Array.isArray(stored?.cvs) ? stored.cvs : [];
  return cvs.length ? { versions: cvs.length, saved: String(stored.saved || "").slice(0, 10) } : { empty: true };
}
