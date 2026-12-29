// Money to keep on the account for later: income tax (the Bookkeeping estimate, less what was paid) and the yearly costs, saved up
// month by month towards their next date. Pure.
import { nextRenewal } from "../../../../apps/app-inventory/server/licences-view.mjs";

export const YEARLY_FIELDS = [
  { id: "name", type: "text", required: true, max: 80 },
  { id: "amount", type: "money", required: true },
  { id: "due", type: "date", required: true },
];

const months = (from, to) => (Number(to.slice(0, 4)) - Number(from.slice(0, 4))) * 12 + Number(to.slice(5, 7)) - Number(from.slice(5, 7));

/** @param {{ name: string, amount: number, due: string, source?: string }[]} costs */
export function savedUp(costs, today) {
  const rows = costs.map((c) => {
    const next = nextRenewal({ renews: c.due, period: "year" }, today);
    const left = Math.max(0, Math.min(12, months(today, next)));
    return { ...c, next, saved: Math.round((c.amount * (12 - left)) / 12) };
  }).sort((a, b) => a.next.localeCompare(b.next));
  return { rows, total: rows.reduce((s, r) => s + r.saved, 0), yearly: rows.reduce((s, r) => s + r.amount, 0) };
}

/** What to keep now. estimate: income tax on this year's profit, null without one (then the share of the result is used). */
export function setAside({ estimate, percentAside, taxPaid, balance, yearly }) {
  const tax = estimate === null ? percentAside : Math.max(0, estimate - taxPaid);
  return { aside: tax, yearly, keep: tax + yearly, available: balance === null ? null : Math.max(0, balance - tax - yearly), from: estimate === null ? "percent" : "books" };
}
