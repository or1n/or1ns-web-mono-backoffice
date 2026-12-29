// What the other MONO apps know that Finance needs: the invoices, the bookkeeping profit estimate and the licences. Read only,
// except that a confirmed payment is written through Invoices and linked in Bookkeeping, the same way Bookkeeping does it.
import { appFolder } from "../../../../shared/node/instance.mjs";
import { invoiceRow } from "../../../../apps/bookkeeping/lib/routes.mjs";
import { demoData } from "../../../../apps/bookkeeping/lib/demo.mjs";
import { createStore } from "../../../../apps/bookkeeping/lib/store.mjs";
import { YEARS } from "../../../../apps/bookkeeping/lib/rules.mjs";
import { booksSummary } from "../../hub/lib/summary.mjs";
import { demoReady, readInvoices } from "../../invoices/server.mjs";

const DEMO = "jane-doe";
export const books = createStore(appFolder("bookkeeping"));

export async function invoiceRows(profile, day) {
  if (profile === DEMO) await demoReady;
  return (await readInvoices(profile)).map((i) => invoiceRow(i, day));
}

/** The business year on its own, as Bookkeeping estimates it. */
export async function yearEstimate(profile, day) {
  const year = Math.min(Number(day.slice(0, 4)), Math.max(...YEARS));
  const data = profile === DEMO && !books.exists(DEMO) ? demoData(year) : await books.read(profile);
  return booksSummary({ year, data, rows: await invoiceRows(profile, day), today: day });
}
