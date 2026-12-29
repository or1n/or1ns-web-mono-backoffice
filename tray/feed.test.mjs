// The one-way feed, end to end on made-up data: the Personal year overview asks the backoffice suite for the business year.
import { test } from "node:test";
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { existsSync, mkdtempSync, rmSync } from "node:fs";
import { createServer } from "node:net";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = fileURLToPath(new URL("../../", import.meta.url));
const PERSONAL = join(ROOT, "personal", "tray", "server.mjs");
const freePort = () => new Promise((ok) => { const s = createServer().listen(0, "127.0.0.1", () => { const { port } = s.address(); s.close(() => ok(port)); }); });

async function start(script, root) {
  const port = await freePort(), base = `http://127.0.0.1:${port}`;
  const child = spawn(process.execPath, [script], { env: { ...process.env, PORT: String(port), MSC_DATA_ROOT: root, LOCALAPPDATA: join(root, "local") }, stdio: "ignore" });
  for (let i = 0; i < 100; i++) { try { await fetch(`${base}/__health`); break; } catch { await new Promise((r) => setTimeout(r, 100)); } }
  const call = async (path, body) => {
    const r = await fetch(`${base}/bookkeeping${path}`, { method: "POST", headers: { "Content-Type": "application/json", "x-bookkeeping-app": "1" }, body: JSON.stringify(body) });
    assert.equal(r.status, 200, `${path}: ${await r.clone().text()}`);
    return r.json();
  };
  const stop = async () => { child.kill(); await new Promise((r) => (child.exitCode === null && child.signalCode === null ? child.once("exit", r) : r(null))); };
  return { base, call, stop };
}

test("the personal year overview reads the business year, and keeps the last answer when it is away", { skip: !existsSync(PERSONAL) }, async () => {
  const root = mkdtempSync(join(tmpdir(), "mono-feed-"));
  let mono, personal;
  try {
    mono = await start(join(ROOT, "mono-backoffice", "tray", "server.mjs"), root);
    personal = await start(PERSONAL, root);
    const year = 2026;
    const books = await mono.call("/api/year", { profile: "jane-doe", year });
    const { token } = await mono.call("/api/feed/token", { profile: "main" });

    await personal.call("/api/source", { profile: "main", source: { url: mono.base, token, profile: "jane-doe" } });
    const out = await personal.call("/api/incometax", { profile: "main", year });
    assert.deepEqual({ kind: out.from.kind, fresh: out.from.fresh }, { kind: "feed", fresh: true });
    const saved = JSON.stringify(out);
    assert.ok(books.figures.profit > 0);
    assert.ok(saved.includes(String(books.figures.profit)) || saved.includes(String(books.figures.taxableProfit)), "the business profit is in the estimate");

    const refused = await fetch(`${mono.base}/bookkeeping/api/feed/year`, { method: "POST", headers: { "Content-Type": "application/json", "x-bookkeeping-app": "1", "x-feed-token": "0".repeat(64) }, body: JSON.stringify({ profile: "jane-doe", year }) });
    assert.equal(refused.status, 403);

    await mono.stop();
    const later = await personal.call("/api/incometax", { profile: "main", year });
    assert.equal(later.from.fresh, false);
    assert.equal(later.supported, out.supported);
  } finally { await mono?.stop(); await personal?.stop(); rmSync(root, { recursive: true, force: true, maxRetries: 5 }); }
});
