// The made-up example business: customers pay, a few costs, tax and a monthly transfer to the owner. Invented names and accounts.
import { toCsv } from "../../../../apps/finance/lib/demo.mjs";

export const DEMO_ACCOUNT = "NL00TEST0000000011", DEMO_PRIVATE = "NL00TEST0000000012";

export function demoCsv() {
  const out = [];
  const add = (month, day, amount, code, name, extra = {}) => out.push({ account: DEMO_ACCOUNT, date: `2026-${String(month).padStart(2, "0")}-${String(day).padStart(2, "0")}`, amount, code, name, ...extra });
  for (let m = 1; m <= 6; m++) {
    add(m, 4, 180000 + (m % 3) * 25000, "cb", "Example Customer Ltd", { text: `Invoice 2026-${String(m).padStart(3, "0")}` });
    add(m, 6, -2900, "ei", "Example Software", { text: "Subscription" });
    add(m, 9, -1500, "ei", "Example Hosting", { text: "Hosting" });
    add(m, 27, -90000, "bg", "J. Example", { counter: DEMO_PRIVATE, text: "Transfer to private" });
    if (m % 3 === 0) add(m, 28, -30000, "bg", "Belastingdienst", { text: "Income tax" });
  }
  add(12, 2, 50000, "cb", "Voorbeeld BV", { text: "Invoice 2026-Q4-11-21" });   // pays the open example invoice
  add(3, 15, -64900, "bc", "Example Computer Shop", { text: "Monitor" });
  return Buffer.from(toCsv(out), "utf8");
}
