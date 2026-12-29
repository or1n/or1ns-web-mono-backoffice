// MONO overview: one page with the figures of the business apps and the way into each. Mounted by the backoffice suite only.
// It owns no data: every figure comes from the app that keeps it. Makes no outside request.
import { chosenProfile } from "../../../shared/node/active-profile.mjs";
import { dirname } from "node:path";
import { existsSync } from "node:fs";
import { join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { serveAppFile } from "../../../shared/node/asset-links.mjs";
import { shield } from "../../../shared/node/guard.mjs";
import { guard, isSharedAsset, readJson, send, serveFile } from "../../../shared/node/http.mjs";
import { appFolder, instancePort } from "../../../shared/node/instance.mjs";
import { demoData as demoTasks } from "../../../apps/planner/js/demo.mjs";
import { overview as documentFacts } from "../../../apps/documents/lib/provider.mjs";
import { today } from "../../../shared/node/register.mjs";
import { register as equipment } from "../../../apps/home-inventory/equipment.mjs";
import { equipmentView } from "../../../apps/home-inventory/lib/equipment.mjs";
import { register as licences } from "../../../apps/app-inventory/licences.mjs";
import { licencesView } from "../../../apps/app-inventory/server/licences-view.mjs";
import { dossierCounts } from "../../../apps/documents/lib/dossiers.mjs";
import { demoStudio } from "../../../apps/resume/lib/demo-studio.mjs";
import { invoiceProfiles, readInvoices } from "../invoices/server.mjs";
import { books, invoiceRows, yearEstimate } from "../finance/lib/books.mjs";
import { businessYear, ensureDemo, payments, store as bank } from "../finance/server.mjs";
import { isProfile, plannerTasks, profileDirs, studioFile } from "./lib/read.mjs";
import { deadlineSummary, documentSummary, invoiceSummary, plannerSummary, profileSummary } from "./lib/summary.mjs";
import { DatabaseSync } from "node:sqlite";

const ROOT = resolve(fileURLToPath(new URL(".", import.meta.url)));
const SHARED = resolve(ROOT, "..", "..", "..", "shared");
const HEADER = "x-hub-app";
const DEMO = "jane-doe";

async function profiles() {
  const found = [...(await invoiceProfiles()), ...(await books.profiles()), ...(await equipment.profiles()), ...(await licences.profiles()), ...(await profileDirs(appFolder("finance"))), ...(await profileDirs(appFolder("documents"))), DEMO].filter(isProfile);
  return ["main", ...[...new Set(found)].filter((n) => n !== "main").sort()];
}
async function hasOwn() {
  return books.exists("main") || existsSync(bank.fileOf("main")) || (await readInvoices("main")).length > 0;
}

/** One part that can not be read says so; the others still show. */
const part = async (make) => { try { return await make(); } catch { return { failed: true }; } };

export async function overview(profile, day = today()) {
  if (profile === DEMO) ensureDemo();
  const rows = part(() => invoiceRows(profile, day));
  const known = async () => { const r = await rows; if (r.failed) throw new Error("unreadable"); return r; };
  // the planner writes its example when it is first opened; until then show the same one
  const tasks = part(async () => {
    const own = await plannerTasks(appFolder("planner"), profile);
    return profile === DEMO && !own.length ? demoTasks().tasks : own;
  });
  const ownTasks = async () => { const t = await tasks; if (t.failed) throw new Error("unreadable"); return t; };
  const documentsDir = join(appFolder("documents"), "profiles", profile);
  return {
    today: day,
    invoices: await part(async () => invoiceSummary(await known())),
    finance: await part(async () => {
      if (!existsSync(bank.fileOf(profile))) return { empty: true };
      const out = await businessYear(profile, {}, day);
      return out.years.length ? { year: out.year, ...out.figures } : { empty: true };
    }),
    payments: await part(async () => {
      const p = await payments(profile, day);
      return { toConfirm: p.matches.length, unpaid: p.unpaid.length, unpaidCents: p.unpaid.reduce((s, u) => s + u.cents, 0) };
    }),
    books: await part(() => yearEstimate(profile, day)),
    equipment: await part(async () => equipmentView(equipment.list(profile), day).summary),
    licences: await part(async () => licencesView(licences.list(profile), day).summary),
    documents: await part(async () => {
      const facts = await documentFacts(documentsDir);
      return facts ? documentSummary(facts, day) : { empty: true };
    }),
    dossiers: await part(async () => {
      const file = join(documentsDir, "documents.db"), r = await known();
      if (!existsSync(file)) return { clients: new Set(r.map((i) => i.customer).filter(Boolean)).size, incomplete: null };
      const db = new DatabaseSync(file, { readOnly: true });
      try { return dossierCounts(db, r); } finally { db.close(); }
    }),
    planner: await part(async () => plannerSummary(await ownTasks(), day)),
    deadlines: await part(async () => deadlineSummary(await ownTasks())),
    // the resume app writes the example when it is first opened
    studio: await part(async () => {
      const stored = await studioFile(appFolder("resume"), profile);
      return profileSummary(stored ?? (profile === DEMO ? { cvs: [demoStudio()] } : null));
    }),
  };
}

async function api(req, res, path) {
  if (path === "/api/profiles" && req.method === "GET") return send(res, 200, { profiles: await profiles(), demo: DEMO, default: chosenProfile(dirname(appFolder("hub"))) ?? ((await hasOwn()) ? "main" : DEMO) });
  if (path !== "/api/overview" || req.method !== "POST") return send(res, 404, { error: "Not found" });
  const profile = String((await readJson(req, 1024)).profile || "main");
  if (!(await profiles()).includes(profile)) return send(res, 400, { error: "Bad profile" });
  return send(res, 200, await overview(profile));
}

export const handler = async (req, res) => {
  if (shield(req, res)) return;
  try {
    const blocked = guard(req, { port: instancePort(), header: HEADER });
    if (blocked) return send(res, 403, { error: blocked });
    const url = new URL(req.url, "http://x");
    if (url.pathname.startsWith("/api/")) return await api(req, res, url.pathname);
    if (url.pathname.startsWith("/shared/")) {
      const rel = decodeURIComponent(url.pathname.slice("/shared/".length));
      if (!isSharedAsset(rel)) return send(res, 403, "Forbidden", "text/plain; charset=utf-8");
      return await serveFile(res, SHARED, rel);
    }
    let rel = decodeURIComponent(url.pathname).replace(/^\/+/, "");
    if (!rel || rel.endsWith("/")) rel += "index.html";
    if (!/^(index\.html|js\/[\w.-]+\.mjs)$/.test(rel)) return send(res, 403, "Forbidden", "text/plain; charset=utf-8");
    return await serveAppFile(req, res, ROOT, rel, SHARED);
  } catch (e) {
    if (e.code === "ENOENT") return send(res, 404, "Not found", "text/plain; charset=utf-8");
    return send(res, e.status || 500, { error: e.status ? e.message : "Something went wrong" });
  }
};
