import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createStore } from "../../../../apps/finance/lib/db.mjs";
import { commit, upgrade } from "../../../../apps/finance/lib/importer.mjs";
import { DEMO_PRIVATE, demoCsv } from "../lib/demo.mjs";
import { SCHEMA, mark, mine, setPercent, year } from "../lib/money.mjs";

test("a transfer to the owner is not a cost; what to set aside and what can be taken follow from the rest", () => {
  const dir = mkdtempSync(join(tmpdir(), "biz-"));
  const store = createStore(dir, (db, folder) => { upgrade(db, folder); db.exec(SCHEMA); });
  try {
    const db = store.db("main");
    commit(db, demoCsv());
    let d = year(db);
    const transfer = d.rows.find((r) => r.amount === -90000);
    assert.equal(transfer.type, "check");   // nothing is known about that account yet
    mine(db, { id: transfer.id });
    assert.equal(db.prepare("SELECT iban FROM biz_owner").get().iban, DEMO_PRIVATE);
    for (const r of year(db).rows.filter((x) => x.type === "check")) mark(db, { id: r.id, type: "cost" });
    setPercent(db, { percent: 20 });
    d = year(db);
    const f = d.figures;
    assert.equal(f.taken, 6 * 90000);
    assert.equal(f.costs, 6 * (2900 + 1500) + 64900);
    assert.equal(f.result, f.income - f.costs);
    assert.equal(f.taxPaid, 60000);
    assert.equal(f.aside, Math.max(0, Math.round(f.result * 0.2) - 60000));
    assert.equal(f.available, Math.max(0, f.balance - f.aside));
    assert.equal(f.unchecked, 0);
    assert.throws(() => mark(db, { id: transfer.id, type: "salary" }), /Unknown type/);
    assert.throws(() => setPercent(db, { percent: 90 }));
  } finally { store.close?.(); try { rmSync(dir, { recursive: true, force: true }); } catch { /* the database file is still open */ } }
});
