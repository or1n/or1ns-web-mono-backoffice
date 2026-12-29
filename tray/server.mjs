// The private business suite (MONO Backoffice): its own process, port and data folder.
//   /hub/  /planner/  /finance/  /documents/  /invoices/  /bookkeeping/  /home-inventory/  /app-inventory/  /resume/
// SUITE_INSTANCE decides the data folder and features (shared/node/instance.mjs); it is set here, before any app is loaded, so this
// process can not fall back to personal data. It listens on this PC only and answers no one else: not the public site, never hosted as is.
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";

process.env.SUITE_INSTANCE = "mono";
const { createSuite, loadApp, isLocalClient } = await import("../../shared/node/suite-server.mjs");
const { suitePort } = await import("../../shared/node/suites.mjs");

const HERE = dirname(fileURLToPath(import.meta.url));
const PORT = Number(process.env.PORT) || suitePort("mono");
process.env.SUITE_PORT = String(PORT);   // each app's guard accepts this port

// The overview (hub), Finance and Invoices live here; the others run the shared apps (apps/) on the business data folder.
const OWN = new Set(["hub", "finance", "invoices"]);
// A shared app can offer a business view of itself in a second server file: the register of equipment, the list of licences.
const VIEW = { "home-inventory": "equipment.mjs", "app-inventory": "licences.mjs" };
const APPS = ["planner", "hub", "finance", "documents", "invoices", "bookkeeping", "home-inventory", "app-inventory", "resume"].map((prefix) => ({ prefix, file: OWN.has(prefix) ? `../apps/${prefix}/server.mjs` : `../../apps/${prefix}/${VIEW[prefix] ?? "server.mjs"}` }));
for (const a of APPS) Object.assign(a, await loadApp(a.prefix, () => import(a.file)), { refererApi: true });

/** Private data: anyone but this PC gets the same answer as for a page that does not exist. */
const localOnly = (handler) => (req, res) => (isLocalClient(req) ? handler(req, res) : req.suite.send(req, res, 404, "Not found", "text/plain; charset=utf-8"));
const planner = localOnly(APPS[0].handler);
for (const a of APPS) a.handler = localOnly(a.handler);

const suite = createSuite({
  name: "mono", port: PORT, logDir: join(HERE, "..", "..", "data", "logs"), apps: APPS, home: "/hub/",
  // calendar subscriptions have no page, so no Referer: they belong to the planner
  fallback: (req, res) => {
    const p = req.url.split("?")[0];
    if (p.startsWith("/api/feed/") || p === "/api/calendar.ics") return planner(req, res);
    if (p === "/favicon.ico") { res.writeHead(204); return res.end(); }
    req.suite.send(req, res, 404, "Not found", "text/plain; charset=utf-8");
  },
});
await suite.listen();
