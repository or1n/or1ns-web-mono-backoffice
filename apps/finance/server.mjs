// Business finance: the one business bank account. The bank export reader is the personal Finance one; the screens and the meaning of a
// line are the business's own. Mounted by the backoffice suite only. Makes no outside request.
import { chosenProfile } from "../../../shared/node/active-profile.mjs";
import { dirname } from "node:path";
import { existsSync } from "node:fs";
import { readdir } from "node:fs/promises";
import { resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { serveAppFile } from "../../../shared/node/asset-links.mjs";
import { shield } from "../../../shared/node/guard.mjs";
import { guard, isSharedAsset, readJson, send, serveFile } from "../../../shared/node/http.mjs";
import { startMirror, storageRoutes } from "../../../shared/node/userdir.mjs";
import { appData, appStore, instancePort } from "../../../shared/node/instance.mjs";
import { createStore } from "../../../apps/finance/lib/db.mjs";
import { commit, preview, upgrade } from "../../../apps/finance/lib/importer.mjs";
import { DEMO_PRIVATE, demoCsv } from "./lib/demo.mjs";
import { SCHEMA, mark, mine, setPercent, year } from "./lib/money.mjs";
import { createRegister, today } from "../../../shared/node/register.mjs";
import { bankLines } from "../../../apps/bookkeeping/lib/bank.mjs";
import { register as licences } from "../../../apps/app-inventory/licences.mjs";
import { YEARLY_FIELDS, savedUp, setAside } from "./lib/aside.mjs";
import { books, invoiceRows, yearEstimate } from "./lib/books.mjs";
import { proposals, unpaid } from "./lib/match.mjs";
import { setInvoicePaid } from "../invoices/server.mjs";

const ROOT = resolve(fileURLToPath(new URL(".", import.meta.url)));
const SHARED = resolve(ROOT, "..", "..", "..", "shared");
const DATA = appData("finance");
const STORE = appStore("finance", DATA); startMirror(STORE);
const HEADER = "x-finance-app";
const DEMO = "jane-doe";
const UPLOAD_LIMIT = 8 * 1024 * 1024;

export const store = createStore(DATA, (db, folder) => { upgrade(db, folder); db.exec(SCHEMA); });

async function profiles() {
  const dirs = await readdir(resolve(DATA, "profiles"), { withFileTypes: true }).catch(() => []);
  return ["main", ...new Set([DEMO, ...dirs.filter((d) => d.isDirectory() && /^[a-z0-9][a-z0-9-]{0,30}$/.test(d.name)).map((d) => d.name)])];
}
export function ensureDemo() {
  if (existsSync(store.fileOf(DEMO))) return;
  const db = store.db(DEMO);
  commit(db, demoCsv());
  db.prepare("INSERT OR IGNORE INTO biz_owner(iban) VALUES (?)").run(DEMO_PRIVATE);
  for (const name of ["example software", "example hosting", "example computer shop"]) db.prepare("INSERT OR IGNORE INTO biz_rule(mkey, incoming, type) VALUES (?, 0, 'cost')").run(name);
}

// Yearly costs typed here; yearly licences (App Inventory) count along.
export const yearlyCosts = createRegister({ dir: DATA, name: "yearly-costs", fields: YEARLY_FIELDS, demo: () => [{ name: "Example liability insurance", amount: 18000, due: "2027-02-01" }] });
const costsOf = (profile) => [
  ...yearlyCosts.list(profile),
  ...licences.list(profile).filter((l) => l.period === "year" && l.renews).map((l) => ({ name: l.name, amount: l.price, due: l.renews, source: "licences" })),
];

/** The year of the account, with what to keep for tax and yearly costs, and who paid or has not. */
export async function businessYear(profile, body = {}, day = today()) {
  if (profile === DEMO) ensureDemo();
  const out = year(store.db(profile), body), yearly = savedUp(costsOf(profile), day);
  // the other apps' data is extra: when it can not be read, the bank figures still show
  let estimate = null;
  try { const e = await yearEstimate(profile, day); if (e.supported && e.year === out.year) estimate = e.taxEstimate; } catch { /* the share of the result is used */ }
  const f = out.figures, keep = setAside({ estimate, percentAside: f.aside, taxPaid: f.taxPaid, balance: f.available === null ? null : f.balance, yearly: yearly.total });
  return { ...out, figures: { ...f, aside: keep.aside, asideFrom: keep.from, yearly: keep.yearly, keep: keep.keep, available: keep.available }, yearlyCosts: yearly.rows };
}

export async function payments(profile, day = today()) {
  const rows = await invoiceRows(profile, day);
  const rejected = new Set(store.db(profile).prepare("SELECT invoice, key FROM biz_reject").all().map((r) => `${r.invoice}|${r.key}`));
  const lines = existsSync(store.fileOf(profile)) ? bankLines(store.fileOf(profile)) ?? [] : [];
  const used = new Set(Object.values((await books.read(profile)).links));
  return { matches: proposals({ rows, lines, used, rejected }), unpaid: unpaid(rows, day) };
}

/** The person said yes or no to one suggestion; only a suggestion that still stands is accepted. */
async function decide(profile, { id, key }, yes) {
  const hit = (await payments(profile)).matches.find((m) => m.id === id && m.key === key);
  if (!hit) throw Object.assign(new Error("That suggestion no longer stands"), { status: 409 });
  if (!yes) store.db(profile).prepare("INSERT OR IGNORE INTO biz_reject(key, invoice) VALUES (?, ?)").run(key, id);
  else {
    await setInvoicePaid(profile, id, hit.paidOn);
    await books.change(profile, (d) => { d.links[id] = key; return true; });
  }
  return { ok: true };
}

const bytes = (b) => {
  if (typeof b.file !== "string" || !b.file) throw Object.assign(new Error("No file"), { status: 400 });
  return Buffer.from(b.file, "base64");
};
/** What each route does with the profile's database. `write` is refused on the example. */
const ROUTES = {
  "/api/year": { run: (_db, b, profile) => businessYear(profile, b) },
  "/api/payments": { run: (_db, _b, profile) => payments(profile) },
  "/api/match/accept": { run: (_db, b, profile) => decide(profile, b, true) },
  "/api/match/reject": { run: (_db, b, profile) => decide(profile, b, false) },
  "/api/yearly/save": { run: (_db, b, profile) => yearlyCosts.save(profile, b.record) },
  "/api/yearly/delete": { run: (_db, b, profile) => yearlyCosts.remove(profile, String(b.id)) },
  "/api/mark": { run: mark },
  "/api/mine": { run: mine },
  "/api/percent": { run: setPercent },
  "/api/import/preview": { run: (db, b) => { const p = preview(db, bytes(b)); return { fresh: p.fresh, duplicates: p.duplicates, conflicts: p.conflicts, errors: p.errors.length, from: p.from, to: p.to }; } },
  "/api/import/commit": { write: true, run: (db, b) => { const r = commit(db, bytes(b)); return { added: r.added, skipped: r.skipped }; } },
};

async function api(req, res, path) {
  if (path === "/api/profiles" && req.method === "GET") return send(res, 200, { profiles: await profiles(), demo: DEMO, default: chosenProfile(dirname(DATA)) ?? (existsSync(store.fileOf("main")) ? "main" : DEMO) });
  const route = ROUTES[path];
  if (!route || req.method !== "POST") return send(res, 404, { error: "Not found" });
  const body = await readJson(req, UPLOAD_LIMIT);
  const profile = String(body.profile || "main");
  if (!/^[a-z0-9][a-z0-9-]{0,30}$/.test(profile)) return send(res, 400, { error: "Bad profile" });
  if (route.write && profile === DEMO) return send(res, 400, { error: "The example profile takes no imports: choose main" });
  return send(res, 200, await route.run(store.db(profile), body, profile));
}

export const handler = async (req, res) => {
  if (shield(req, res)) return;
  try {
    const blocked = guard(req, { port: instancePort(), header: HEADER });
    if (blocked) return send(res, 403, { error: blocked });
    const url = new URL(req.url, "http://x");
    if (url.pathname.startsWith("/api/storage") && await storageRoutes(req, res, url.pathname, STORE, { send: (r, st, b) => send(r, st, b), readJson })) return;
    if (url.pathname.startsWith("/api/")) { ensureDemo(); return await api(req, res, url.pathname); }
    if (url.pathname.startsWith("/shared/")) {
      const rel = decodeURIComponent(url.pathname.slice("/shared/".length));
      if (!isSharedAsset(rel)) return send(res, 403, "Forbidden", "text/plain; charset=utf-8");
      return await serveFile(res, SHARED, rel);
    }
    let rel = decodeURIComponent(url.pathname).replace(/^\/+/, "");
    if (!rel || rel.endsWith("/")) rel += "index.html";
    if (/^(lib|tests)\//i.test(rel) || /^server\.mjs$/i.test(rel)) return send(res, 403, "Forbidden", "text/plain; charset=utf-8");
    return await serveAppFile(req, res, ROOT, rel, SHARED);
  } catch (e) { return send(res, e.status || 500, { error: e.status ? e.message : "Something went wrong" }); }
};
