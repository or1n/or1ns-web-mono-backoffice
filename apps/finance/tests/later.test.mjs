import { test } from "node:test";
import assert from "node:assert/strict";
import { savedUp, setAside } from "../lib/aside.mjs";
import { proposals, unpaid } from "../lib/match.mjs";

test("yearly costs are saved up month by month towards the next date", () => {
  const out = savedUp([{ name: "a", amount: 12000, due: "2027-03-01" }, { name: "b", amount: 6000, due: "2026-12-30" }], "2026-12-29");
  assert.deepEqual(out.rows.map((r) => [r.name, r.saved]), [["b", 6000], ["a", 9000]]);
  assert.equal(out.total, 15000);
});

test("tax follows the estimate when there is one, else the share of the result", () => {
  assert.deepEqual(setAside({ estimate: 50000, percentAside: 1, taxPaid: 20000, balance: 100000, yearly: 10000 }), { aside: 30000, yearly: 10000, keep: 40000, available: 60000, from: "books" });
  assert.equal(setAside({ estimate: null, percentAside: 700, taxPaid: 0, balance: null, yearly: 0 }).from, "percent");
});

const invoice = (id, number, customer, toPay, date = "2026-11-01") => ({ id, number, customer, toPay, date, due: "2026-11-15", status: "verstuurd" });
const line = (key, amount, name, text = "", date = "2026-11-20") => ({ key, amount, name, text, date });

test("a suggestion needs the exact amount and the number or the client name", () => {
  const rows = [invoice("1", "2026-001", "Example Client", 5000), invoice("2", "2026-002", "Other Studio", 7000)];
  const lines = [line("a", 5000, "Somebody", "no reference"), line("b", 4999, "Example Client"), line("c", 7000, "x", "invoice 2026-002")];
  const out = proposals({ rows, lines, used: new Set(), rejected: new Set() });
  assert.deepEqual(out.map((m) => [m.id, m.key, m.byNumber]), [["2", "c", true]]);
  assert.deepEqual(proposals({ rows, lines, used: new Set(), rejected: new Set(["2|c"]) }), []);
  assert.deepEqual(proposals({ rows, lines, used: new Set(["c"]), rejected: new Set() }), []);
});

test("who has not paid lists sent invoices with the days past due", () => {
  assert.deepEqual(unpaid([invoice("1", "n", "c", 100), { ...invoice("2", "m", "d", 100), status: "betaald" }], "2026-11-25").map((u) => [u.id, u.days]), [["1", 10]]);
});
