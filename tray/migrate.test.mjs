import { test } from "node:test";
import assert from "node:assert/strict";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { migrate } from "./migrate.mjs";

const put = (file, text) => { mkdirSync(join(file, ".."), { recursive: true }); writeFileSync(file, text); };

test("a dry run writes nothing; apply copies, snapshots and leaves the source; a second run is refused", () => {
  const root = mkdtempSync(join(tmpdir(), "mig-"));
  try {
    const source = join(root, "PersonalSuite", "invoices", "invoices.json");
    const body = JSON.stringify({ invoices: [{ id: "a", nummer: "2026-002" }, { id: "b", nummer: "2026-001" }] });
    put(source, body);
    put(join(root, "PersonalSuite", "invoices", "profiles", "jane-doe", "invoices.json"), "{}");
    assert.deepEqual(migrate({ root }).summary, [{ app: "invoices", files: 1, profiles: ["main"] }, { app: "bookkeeping", files: 0, profiles: [] }]);
    assert.equal(existsSync(join(root, "Monoframe")), false);
    put(join(root, "Monoframe", "invoices", "profiles", "jane-doe", "invoices.json"), "{}");   // the example MONO makes on start
    const done = migrate({ root, apply: true });
    assert.equal(readFileSync(join(root, "Monoframe", "invoices", "invoices.json"), "utf8"), body);
    assert.equal(readFileSync(source, "utf8"), body);
    assert.match(readFileSync(join(done.snapshot, "SHA256SUMS"), "utf8"), /invoices\/invoices\.json/);
    assert.throws(() => migrate({ root, apply: true }), /already holds data/);
  } finally { rmSync(root, { recursive: true, force: true }); }
});

test("every profile arrives; from the books only business entries, nothing private", () => {
  const root = mkdtempSync(join(tmpdir(), "mig-"));
  try {
    const invoices = (n) => JSON.stringify({ invoices: Array.from({ length: n }, (_, i) => ({ id: `i${i}`, nummer: `2026-00${i + 1}` })) });
    const receipt = "a".repeat(64) + ".pdf", other = "b".repeat(64) + ".pdf";
    const books = JSON.stringify({ schema: 1, data: {
      expense: [{ id: "e1", date: "2026-01-02", supplier: "Example Software", amountCents: 100, businessPct: 100, receipt: { file: receipt } },
        { id: "e2", date: "2026-01-03", supplier: "Example Shop", amountCents: 200, businessPct: 0, receipt: { file: other } },
        { id: "e3", date: "2026-01-04", supplier: "Example Gym", amountCents: 300, businessPct: 100 }],
      income: [], asset: [], trip: [], hours: [{ id: "h1", date: "2026-01-05", minutes: 60, note: "work" }],
      years: { 2026: { starter: true, otherIncomeCents: 5000, lijfrenteCents: 70 } }, tax: { 2026: { wageCents: 9 } }, links: { e1: "bankline" }, source: { url: "x" }, feed: { 2026: 1 },
    } });
    const made = {
      "invoices/invoices.json": invoices(2), "invoices/backups/invoices-2026-01-02.json": invoices(1),
      "invoices/profiles/second-studio/invoices.json": invoices(3), "invoices/profiles/third/invoices.json": invoices(0),
      "bookkeeping/bookkeeping.json": books, "bookkeeping/backups/bookkeeping-2026-01-02.json": books, "bookkeeping/feed-token": "f",
      ["bookkeeping/receipts/" + receipt]: "%PDF-one", ["bookkeeping/receipts/" + other]: "%PDF-two",
      "bookkeeping/profiles/second-studio/bookkeeping.json": JSON.stringify({ schema: 1, data: {} }),
    };
    for (const [file, text] of Object.entries(made)) put(join(root, "PersonalSuite", file), text);
    const dry = migrate({ root, skip: ["e3"] });
    assert.deepEqual(dry.summary.map((x) => x.profiles), [["main", "second-studio", "third"], ["main", "second-studio"]]);
    assert.deepEqual(dry.preview.map((p) => [p.id, p.copied]), [["e1", true], ["e2", false], ["e3", false], ["h1", true]]);
    assert.equal(existsSync(join(root, "Monoframe")), false);
    assert.throws(() => migrate({ root, apply: true, skip: ["nope"] }), /no book entry/);
    migrate({ root, apply: true, skip: ["e3"] });
    for (const [file, text] of Object.entries(made)) {
      if (file.startsWith("invoices/")) assert.equal(readFileSync(join(root, "Monoframe", file), "utf8"), text, file);
      assert.equal(readFileSync(join(root, "PersonalSuite", file), "utf8"), text, "source untouched: " + file);
    }
    const got = JSON.parse(readFileSync(join(root, "Monoframe", "bookkeeping", "bookkeeping.json"), "utf8")).data;
    assert.deepEqual(got.expense.map((r) => r.id), ["e1"]);
    assert.deepEqual(got.years, { 2026: { starter: true } });
    assert.deepEqual([got.tax, got.links, got.source, got.feed], [{}, {}, null, {}]);
    assert.equal(existsSync(join(root, "Monoframe", "bookkeeping", "receipts", receipt)), true);
    for (const gone of ["receipts/" + other, "backups", "feed-token"]) assert.equal(existsSync(join(root, "Monoframe", "bookkeeping", gone)), false, gone);
    assert.equal(existsSync(join(root, "Monoframe", "bookkeeping", "profiles", "second-studio", "bookkeeping.json")), true);
  } finally { rmSync(root, { recursive: true, force: true }); }
});

test("only the invoices can be copied, and the books later", () => {
  const root = mkdtempSync(join(tmpdir(), "mono-only-"));
  const put = (p, data) => { mkdirSync(dirname(join(root, p)), { recursive: true }); writeFileSync(join(root, p), JSON.stringify(data)); };
  put("PersonalSuite/invoices/demo/invoices.json", { invoices: [] });
  put("PersonalSuite/bookkeeping/demo.json", { schema: 1, data: {} });
  migrate({ root, apply: true, only: ["invoices"] });
  assert.ok(existsSync(join(root, "Monoframe/invoices/demo/invoices.json")));
  assert.ok(!existsSync(join(root, "Monoframe/bookkeeping")));
  assert.doesNotThrow(() => migrate({ root, only: ["bookkeeping"] }));
});
