import { test } from "node:test";
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { createServer } from "node:net";
import { existsSync, mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

const TRAY = fileURLToPath(new URL("../../../tray/", import.meta.url));
const freePort = () => new Promise((ok) => { const s = createServer().listen(0, "127.0.0.1", () => { const { port } = s.address(); s.close(() => ok(port)); }); });

test("the overview answers with the example business and writes nothing as your own", async () => {
  const root = mkdtempSync(join(tmpdir(), "mono-hub-")), port = await freePort(), base = `http://127.0.0.1:${port}`;
  const child = spawn(process.execPath, [join(TRAY, "server.mjs")], { cwd: TRAY, env: { ...process.env, PORT: String(port), MSC_DATA_ROOT: root, LOCALAPPDATA: join(root, "local") }, stdio: "ignore" });
  try {
    for (let i = 0; i < 100; i++) { try { await fetch(`${base}/__health`); break; } catch { await new Promise((r) => setTimeout(r, 100)); } }
    assert.equal((await fetch(`${base}/hub/`)).status, 200);
    const info = await (await fetch(`${base}/hub/api/profiles`)).json();
    assert.equal(info.default, "jane-doe");
    const ask = (profile) => fetch(`${base}/hub/api/overview`, { method: "POST", headers: { "Content-Type": "application/json", "x-hub-app": "1" }, body: JSON.stringify({ profile }) });
    const demo = await (await ask("jane-doe")).json();
    for (const k of ["invoices", "finance", "books", "documents", "planner"]) assert.equal(demo[k].failed, undefined, k);
    assert.ok(demo.books.revenue > 0);
    assert.equal(typeof demo.finance.balance, "number");
    const own = await (await ask("main")).json();
    assert.deepEqual(own.finance, { empty: true });
    assert.equal((await ask("nobody")).status, 400);
    assert.equal(existsSync(join(root, "Monoframe", "hub")), false);
    assert.equal(existsSync(join(root, "PersonalSuite")), false);
  } finally { child.kill(); await new Promise((r) => child.once("exit", r)); rmSync(root, { recursive: true, force: true, maxRetries: 5 }); }
});
