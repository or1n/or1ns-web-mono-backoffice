// Copies the business records from the personal data folder to the MONO data folder: every invoice file, and from the books only the
// business entries. The personal folder is only read.
//   node migrate.mjs                       lists what it would copy and leave out; writes nothing
//   node migrate.mjs --skip=<id>,<id>      leaves out the book entries you marked as not business
//   node migrate.mjs --apply [--skip=...]  takes a snapshot with checksums, copies, verifies
// What is never copied from the books: tax figures you typed, other income, annuity premium, links to personal bank lines, the feed token
// and source, entries used 0 % for the business. A target that already holds your data is refused. Stop both suites first.
// The made-up example profile is not copied and does not count as data.
import { createHash } from "node:crypto";
import { cpSync, existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join, relative, sep } from "node:path";
import { pathToFileURL } from "node:url";
import { TYPES } from "../../apps/bookkeeping/lib/model.mjs";
import { upgrade } from "../../shared/node/versioned-json.mjs";

const DEMO = `profiles${sep}jane-doe${sep}`;
const BOOKS_FILE = "bookkeeping.json";

/** Every file below a folder (relative), the example profile left out. */
export function files(dir) {
  if (!existsSync(dir)) return [];
  return readdirSync(dir, { recursive: true, withFileTypes: true }).filter((e) => e.isFile()).map((e) => relative(dir, join(e.parentPath, e.name))).filter((f) => !f.startsWith(DEMO)).sort();
}
const hash = (file) => createHash("sha256").update(readFileSync(file)).digest("hex");

/** The profile a file belongs to: "main" for the files outside profiles/. */
const profileOf = (f) => (f.startsWith(`profiles${sep}`) ? f.split(sep)[1] : "main");
export const profilesOf = (list) => [...new Set(list.map(profileOf))].sort();

/** How many invoices each profile holds and the last number, to compare before and after. */
export function invoiceFacts(dir) {
  return files(dir).filter((f) => /(^|[\\/])invoices\.json$/.test(f) && !f.includes("backups")).map((f) => {
    const list = JSON.parse(readFileSync(join(dir, f), "utf8")).invoices ?? [];
    return { file: f, count: list.length, last: list.map((i) => String(i.nummer ?? "")).sort().at(-1) ?? "" };
  });
}

const cents = (r) => r.amountCents ?? r.costCents ?? null;
const label = (r) => [r.supplier, r.customer, r.name, r.description, r.purpose, r.note].filter(Boolean).join(" / ");

/** One books file split into what MONO gets and the preview lines the owner checks. Pure. */
export function businessBooks(data, skip = new Set()) {
  const out = { links: {}, years: {}, tax: {}, source: null, feed: {} }, preview = [];
  for (const type of TYPES) {
    out[type] = [];
    for (const r of Array.isArray(data?.[type]) ? data[type] : []) {
      const why = skip.has(r.id) ? "you left it out" : r.businessPct === 0 ? "0 % business" : "";
      preview.push({ type, id: r.id, date: r.date, cents: cents(r), what: label(r), copied: !why, why });
      if (!why) out[type].push(r);
    }
  }
  for (const [year, v] of Object.entries(data?.years ?? {})) if (v?.starter) out.years[year] = { starter: true };
  return { data: out, preview };
}

/** Every profile's books, with the attached files the copied entries name. */
function planBooks(dir, skip) {
  return files(dir).filter((f) => f === BOOKS_FILE || (f.startsWith(`profiles${sep}`) && f.split(sep).length === 3 && f.endsWith(`${sep}${BOOKS_FILE}`))).map((file) => {
    const { data, preview } = businessBooks(upgrade(JSON.parse(readFileSync(join(dir, file), "utf8")), 1).data, skip);
    const receipts = [...new Set(TYPES.flatMap((t) => data[t]).map((r) => r.receipt?.file).filter((name) => /^[0-9a-f]{64}\.(pdf|png|jpg|webp)$/.test(name ?? "")))]
      .map((name) => join(dirname(file), "receipts", name)).filter((f) => existsSync(join(dir, f)));
    return { profile: profileOf(file), file, data, preview, receipts };
  });
}

function copy(source, target) {
  mkdirSync(dirname(target), { recursive: true });
  cpSync(source, target, { errorOnExist: true, force: false });
  if (hash(target) !== hash(source)) throw new Error("a copy differs from its source; the source is unchanged");
}

/** @param {{ root: string, apply?: boolean, skip?: string[], only?: string[], now?: Date }} o root: the user data root; only: the apps to copy */
export function migrate({ root, apply = false, skip = [], only = ["invoices", "bookkeeping"], now = new Date() }) {
  const from = join(root, "PersonalSuite"), to = join(root, "Monoframe");
  const invoices = only.includes("invoices") ? files(join(from, "invoices")) : [], books = planBooks(join(from, "bookkeeping"), new Set(skip));
  const taken = only.filter((app) => files(join(to, app)).some((f) => f !== "feed-token"));
  if (taken.length) throw new Error(`MONO already holds data in ${taken.join(", ")}: nothing was copied`);
  const preview = books.flatMap((b) => b.preview.map((p) => ({ profile: b.profile, ...p })));
  const unknown = skip.filter((id) => !preview.some((p) => p.id === id));
  if (unknown.length) throw new Error(`no book entry with id ${unknown.join(", ")}: nothing was copied`);
  const summary = [
    { app: "invoices", files: invoices.length, profiles: profilesOf(invoices) },
    { app: "bookkeeping", files: books.length + books.reduce((n, b) => n + b.receipts.length, 0), profiles: books.map((b) => b.profile).sort() },
  ];
  if (!apply) return { applied: false, summary, preview };

  // the snapshot keeps the originals whole, beside them; MONO gets all invoices and only the business part of the books
  const snapshot = join(root, "_archive", `mono-${now.toISOString().replace(/[:.]/g, "-")}`), sums = [];
  for (const [app, list] of [["invoices", invoices], ["bookkeeping", only.includes("bookkeeping") ? files(join(from, "bookkeeping")) : []]]) {
    for (const f of list) {
      copy(join(from, app, f), join(snapshot, app, f));
      sums.push(`${hash(join(snapshot, app, f))}  ${app}/${f.split(sep).join("/")}`);
    }
  }
  mkdirSync(snapshot, { recursive: true });
  writeFileSync(join(snapshot, "SHA256SUMS"), sums.join("\n") + "\n");
  for (const f of invoices) copy(join(from, "invoices", f), join(to, "invoices", f));
  for (const b of only.includes("bookkeeping") ? books : []) {
    const target = join(to, "bookkeeping", b.file);
    mkdirSync(dirname(target), { recursive: true });
    writeFileSync(target, JSON.stringify({ schema: 1, updated_at: now.toISOString(), data: b.data }), { flag: "wx" });
    for (const f of b.receipts) copy(join(from, "bookkeeping", f), join(to, "bookkeeping", f));
    const written = JSON.parse(readFileSync(target, "utf8")).data;
    if (TYPES.reduce((n, t) => n + written[t].length, 0) !== b.preview.filter((p) => p.copied).length) throw new Error("the copied books do not match the preview; the source is unchanged");
  }
  if (only.includes("invoices") && files(join(to, "invoices")).join() !== invoices.join()) throw new Error("not every invoice file and profile arrived; the source is unchanged");
  const before = JSON.stringify(invoiceFacts(join(from, "invoices"))), after = JSON.stringify(invoiceFacts(join(to, "invoices")));
  if (only.includes("invoices") && before !== after) throw new Error("the invoice counts or last numbers differ; the source is unchanged");
  return { applied: true, summary, preview, snapshot };
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const { readLocalRoot } = await import("../../shared/node/userdir.mjs");
  try {
    const skip = process.argv.flatMap((a) => (a.startsWith("--skip=") ? a.slice(7).split(",").filter(Boolean) : []));
    const only = process.argv.find((a) => a.startsWith("--only="))?.slice(7).split(",").filter(Boolean);
    const out = migrate({ root: readLocalRoot(), apply: process.argv.includes("--apply"), skip, ...(only && { only }) });
    for (const s of out.summary) console.log(`${s.app}: ${s.files} file(s), profiles: ${s.profiles.join(", ") || "none"}`);
    for (const p of out.preview) console.log(`${p.copied ? "copy " : "leave"}  ${p.profile}  ${p.type}  ${p.date}  ${p.cents === null ? "" : (p.cents / 100).toFixed(2)}  ${p.what}  [${p.id}]${p.why ? `  (${p.why})` : ""}`);
    console.log(out.applied ? `Copied and verified. Snapshot: ${out.snapshot}` : "Dry run: nothing was written. Check the list, then add --apply (and --skip=id,id for entries that are not business).");
  } catch (e) { console.error(e.message); process.exitCode = 1; }
}
