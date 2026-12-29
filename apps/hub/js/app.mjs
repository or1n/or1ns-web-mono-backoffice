// MONO overview page: shows what the server worked out, one tile per app, each with the way into that app.
import { html, draw, fresh } from "/shared/js/view.mjs";
import { showPageError } from "/shared/js/data-states.mjs";
import { appI18n, applyStatic } from "/shared/js/i18n-app.mjs";
import { appWords } from "/shared/js/i18n-shell.mjs";
import { tileView } from "/shared/js/parts.mjs";
import { formatCents } from "/shared/js/money.mjs";
import { STRINGS } from "./strings.mjs";

const { t, locale } = appI18n(STRINGS);
const state = { profile: "main", demo: "jane-doe", data: null };
const $ = (s) => /** @type {any} */ (document.querySelector(s));
const eur = (c) => formatCents(c, locale());

const stat = (label, value) => html`<div class="stat"><span class="stat__label">${t(label)}</span><span class="stat__value">${value}</span></div>`;
const stats = (...list) => html`<div class="stats">${list}</div>`;
const WORDS = { bookkeeping: "books", "home-inventory": "mono-equipment", "app-inventory": "mono-licences", resume: "mono-profile" };
const link = (app, name) => html`<a class="btn btn--sm" href=${`/${app}/?profile=${encodeURIComponent(state.profile)}`}>${t("open", { name: appWords({ id: WORDS[app] ?? app, name }, locale().slice(0, 2)).name })}</a>`;
const tile = (title, app, name, part, body) => tileView(title, part.failed ? html`<p class="callout callout--warn">${t("failed")}</p>` : body(part), { tools: link(app, name) });

function render() {
  const d = state.data;
  if (!d) return;
  draw(html`<div class="stack">
    ${state.profile === state.demo ? html`<section class="ui-card ui-card--pad"><p>${t("demo")} <button class="btn btn--sm" type="button" @click=${() => goProfile("main")}>${t("own")}</button></p></section>` : ""}
    ${tile(t("invoices"), "invoices", "Invoices", d.invoices, (p) => stats(stat("openInvoices", p.open), stat("toReceive", eur(p.openCents)), stat("late", p.late ? `${p.late} · ${eur(p.lateCents)}` : 0), stat("drafts", p.drafts)))}
    ${tile(t("finance"), "finance", "Finance", d.finance, (p) => p.empty ? html`<p class="empty">${t("noBank")}</p>` : stats(stat("balance", eur(p.balance)), stat("aside", eur(p.aside)), stat("yearlyAside", eur(p.yearly)), p.available === null ? "" : stat("available", eur(p.available)), stat("unchecked", p.unchecked)))}
    ${tile(t("books", { year: d.books.year ?? d.today.slice(0, 4) }), "bookkeeping", "Bookkeeping", d.books, (p) => !p.supported ? html`<p class="empty">${t("noYear", { year: p.year })}</p>` : html`${stats(stat("revenue", eur(p.revenue)), stat("costs", eur(p.costs)), stat("profit", eur(p.profit)), stat("tax", eur(p.taxEstimate)), stat("kor", `${p.kor.percent}%`))}
      ${p.kor.state === "ok" ? "" : html`<p class="callout callout--warn">${t(p.kor.state === "over" ? "korOver" : "korNear")}</p>`}`)}
    ${tile(t("payments"), "finance", "Finance", d.payments, (p) => stats(stat("toConfirm", p.toConfirm), stat("unpaid", p.unpaid ? `${p.unpaid} · ${eur(p.unpaidCents)}` : 0)))}
    ${tile(t("equipment"), "home-inventory", "Equipment", d.equipment, (p) => stats(stat("items", p.count), stat("bookValue", eur(p.bookValue)), stat("insured", eur(p.insured)), stat("warrantySoon", p.warrantySoon)))}
    ${tile(t("licences"), "app-inventory", "Licences", d.licences, (p) => stats(stat("perYear", eur(p.yearly)), stat("renewSoon", p.soon), stat("nextRenewal", p.next || "-")))}
    ${tile(t("clients"), "documents", "Documents", d.dossiers, (p) => stats(stat("clientCount", p.clients), stat("incomplete", p.incomplete ?? "-")))}
    ${tile(t("deadlines"), "planner", "Planner", d.deadlines, (p) => stats(stat("openDeadlines", p.open), stat("nextDue", p.next || "-")))}
    ${tile(t("studio"), "resume", "Studio profile", d.studio, (p) => p.empty ? html`<p class="empty">${t("noProfile")}</p>` : stats(stat("versions", p.versions), stat("lastSaved", p.saved || "-")))}
    ${tile(t("documents"), "documents", "Documents", d.documents, (p) => p.empty ? html`<p class="empty">${t("noDocuments")}</p>` : stats(stat("stored", p.count), stat("lateDue", p.late), stat("nextDue", p.next || "-")))}
    ${tile(t("planner"), "planner", "Planner", d.planner, (p) => html`${stats(stat("openTasks", p.open), stat("lateTasks", p.late))}
      ${p.next.length ? html`<ul>${p.next.map((x) => html`<li><span class="muted">${x.due}</span> <span data-no-translate>${x.title}</span></li>`)}</ul>` : html`<p class="empty">${t("noDated")}</p>`}`)}
  </div>`, $("#app"));
}

async function load() {
  try {
    const r = await fetch("/api/overview", { method: "POST", headers: { "Content-Type": "application/json", "x-hub-app": "1" }, body: JSON.stringify({ profile: state.profile }) });
    const j = await r.json().catch(() => ({}));
    if (!r.ok) throw new Error(j.error || "HTTP " + r.status);
    state.data = j; $("#page-error")?.remove(); render();
  } catch (e) { showPageError(e, { message: t("couldNotLoad"), host: undefined, onRetry: load }); }
}

function goProfile(name) { const u = new URL(location.href); u.searchParams.set("profile", name); location.href = u.href; }

async function start() {
  const info = await fetch("/api/profiles").then((r) => r.json());
  state.demo = info.demo;
  const asked = new URLSearchParams(location.search).get("profile");
  state.profile = asked && info.profiles.includes(asked) ? asked : info.default;
  const pick = $("#profile-pick");
  fresh(html`${info.profiles.map((n) => html`<option value=${n} ?selected=${n === state.profile}>${n}</option>`)}`, pick);
  pick.addEventListener("change", () => goProfile(pick.value));
  const relabel = () => { applyStatic(t); document.title = t("title"); render(); };
  addEventListener("suite:prefs", relabel);
  relabel();
  await load();
}
start().catch((e) => showPageError(e, { message: t("couldNotLoad") }));
