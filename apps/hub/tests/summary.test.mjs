import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, mkdirSync, rmSync, writeFileSync, existsSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { demoData } from "../../../../apps/bookkeeping/lib/demo.mjs";
import { plannerTasks, profileDirs } from "../lib/read.mjs";
import { booksSummary, documentSummary, invoiceSummary, plannerSummary } from "../lib/summary.mjs";

test("open, late and draft invoices are counted apart", () => {
  const rows = [{ state: "open", toPay: 1000 }, { state: "overdue", toPay: 500 }, { state: "draft", toPay: 70 }, { state: "paid", toPay: 9 }];
  assert.deepEqual(invoiceSummary(rows), { open: 2, openCents: 1500, late: 1, lateCents: 500, drafts: 1 });
});

test("the books count no income but the business's own", () => {
  const data = demoData(2026), args = { year: 2026, data, rows: [], today: "2026-12-28" };
  const out = booksSummary(args);
  assert.equal(out.supported, true);
  assert.equal(out.kor.state, "ok");
  data.years[2026] = { otherIncomeCents: 9_000_000 };
  assert.equal(booksSummary(args).taxEstimate, out.taxEstimate);
});

test("tasks: done and removed ones are left out, the earliest date first", () => {
  const out = plannerSummary([{ title: "b", due: "2026-12-29" }, { title: "a", due: "2026-12-01" }, { title: "none" }, { title: "done", done_at: "x" }, { title: "gone", deleted_at: "x" }], "2026-12-28");
  assert.equal(out.open, 3);
  assert.equal(out.late, 1);
  assert.deepEqual(out.next.map((x) => x.title), ["a", "b"]);
});

test("reading another app's folder creates nothing", async () => {
  const dir = mkdtempSync(join(tmpdir(), "mono-hub-"));
  try {
    assert.deepEqual(await plannerTasks(dir, "main"), []);
    assert.deepEqual(await profileDirs(dir), []);
    assert.equal(existsSync(join(dir, "profiles")), false);
    mkdirSync(join(dir, "profiles", "second"), { recursive: true });
    writeFileSync(join(dir, "profiles.json"), JSON.stringify({ active: "second" }));
    writeFileSync(join(dir, "profiles", "second", "tasks.json"), JSON.stringify({ tasks: [{ title: "x" }] }));
    assert.equal((await plannerTasks(dir, "main")).length, 1);
    assert.deepEqual(await plannerTasks(dir, "../x"), []);
  } finally { rmSync(dir, { recursive: true, force: true }); }
});

test("documents: the total, past deadlines and the next one", () => {
  assert.deepEqual(documentSummary({ counts: [{ key: "documents", n: 3 }], due: [{ date: "2026-12-01" }, { date: "2027-01-05" }] }, "2026-12-28"), { count: 3, late: 1, next: "2027-01-05" });
});
