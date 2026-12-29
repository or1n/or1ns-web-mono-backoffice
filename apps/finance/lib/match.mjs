// Which bank line paid which open invoice. Only a suggestion, and only when the amount is exact AND the line names the invoice number
// or the client; the person confirms or rejects each one. The matching itself is Bookkeeping's (lib/bank.mjs).
import { suggest } from "../../../../apps/bookkeeping/lib/bank.mjs";

const DAY = 86_400_000;

/** Invoices sent and not paid. rows: bookkeeping's invoiceRow of every invoice. */
export const openInvoices = (rows) => rows.filter((r) => r.status === "verstuurd" && r.toPay > 0);

/**
 * @param {{ rows: any[], lines: any[], used: Set<string>, rejected: Set<string> }} o used: bank lines already linked;
 *   rejected: "<invoice id>|<line key>" pairs the person said no to.
 */
export function proposals({ rows, lines, used, rejected }) {
  const taken = new Set(used), out = [];
  for (const i of openInvoices(rows).sort((a, b) => a.date.localeCompare(b.date))) {
    const [hit] = suggest({ open: [{ type: "invoice", id: i.id, date: i.date, cents: i.toPay, party: i.customer, ref: i.number }], lines: lines.filter((l) => !rejected.has(`${i.id}|${l.key}`)), used: taken });
    if (!hit?.sure) continue;
    const line = lines.find((l) => l.key === hit.key);
    const plain = (s) => String(s).toLowerCase().replace(/[^a-z0-9]+/g, "");
    const number = plain(i.number).length >= 4 && plain(line.name + line.text).includes(plain(i.number));
    taken.add(hit.key);
    out.push({ id: i.id, number: i.number, customer: i.customer, cents: i.toPay, key: hit.key, paidOn: hit.paidOn, bankName: hit.bankName, text: line.text.trim().slice(0, 120), byNumber: number });
  }
  return out;
}

/** Who has not paid: open invoices, the longest overdue first. */
export const unpaid = (rows, today) => openInvoices(rows)
  .map((i) => ({ id: i.id, number: i.number, customer: i.customer, cents: i.toPay, due: i.due, days: Math.max(0, Math.round((Date.parse(today) - Date.parse(i.due)) / DAY)) }))
  .sort((a, b) => a.due.localeCompare(b.due));
