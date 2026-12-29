// Business finance page: what is on the account, what to set aside, what you can take, and what each bank line is. The server does the sums.
import { html, draw, fresh, live } from "/shared/js/view.mjs";
import { toast, initFeedback } from "/shared/js/feedback.mjs";
import { showPageError } from "/shared/js/data-states.mjs";
import { appI18n, applyStatic } from "/shared/js/i18n-app.mjs";
import { tileView } from "/shared/js/parts.mjs";
import { formatCents } from "/shared/js/money.mjs";
import { STRINGS } from "./strings.mjs";
import { ask } from "/shared/js/dialog.mjs";
import { laterTiles } from "./app-later.mjs";

const { t, locale } = appI18n(STRINGS);
const state = { profile: "main", demo: "jane-doe", year: undefined, page: 0, data: null, upload: null, always: true, pay: null, editing: null };
const $ = (s) => /** @type {any} */ (document.querySelector(s));
const eur = (c) => formatCents(c, locale());

async function call(path, body = {}) {
  const r = await fetch(path, { method: "POST", headers: { "Content-Type": "application/json", "x-finance-app": "1" }, body: JSON.stringify({ profile: state.profile, ...body }) });
  const j = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(j.error || "HTTP " + r.status);
  return j;
}
async function load() {
  try { [state.data, state.pay] = await Promise.all([call("/api/year", { year: state.year, page: state.page }), call("/api/payments")]); state.year = state.data.year; $("#page-error")?.remove(); render(); }
  catch (e) { showPageError(e, { message: t("couldNotLoad"), host: undefined, onRetry: load }); }
}
/** Runs a change, then reads again. */
async function change(path, body, done) {
  try { const r = await call(path, body); if (done) toast(done(r)); await load(); } catch (e) { toast(e.message, { tone: "warn" }); }
}

const decide = (yes, m) => change(yes ? "/api/match/accept" : "/api/match/reject", { id: m.id, key: m.key }, () => t(yes ? "markedPaid" : "saved"));
async function saveCost(values, form) {
  await change("/api/yearly/save", { record: { ...values, id: state.editing?.id ?? "" } }, () => { state.editing = null; form.reset(); return t("saved"); });
}
async function deleteCost(row) {
  if (await ask({ title: t("delCost"), text: row.name, ok: t("del"), cancel: t("cancel"), tone: "danger" })) await change("/api/yearly/delete", { id: row.id }, () => t("saved"));
}

async function choose(e) {
  const file = e.target.files?.[0];
  if (!file) return;
  const data = new Uint8Array(await file.arrayBuffer());
  let binary = "";
  for (let i = 0; i < data.length; i += 0x8000) binary += String.fromCharCode(...data.subarray(i, i + 0x8000));
  state.upload = { file: btoa(binary) };
  try { state.upload.preview = await call("/api/import/preview", { file: state.upload.file }); render(); } catch (err) { state.upload = null; toast(err.message, { tone: "warn" }); }
}
const store = () => { const { file } = state.upload; state.upload = null; change("/api/import/commit", { file }, (r) => t("added", { added: r.added })); };

const figure = (label, cents, strong) => html`<div class="ui-card ui-card--pad"><p class="muted small">${t(label)}</p><p>${strong ? html`<strong>${eur(cents)}</strong>` : eur(cents)}</p></div>`;

function lineRow(r) {
  return html`<tr><td>${r.date}</td><td data-no-translate>${r.name}<br><span class="muted small">${r.text}</span></td><td class="num">${eur(r.amount)}</td>
    <td><select class="select" aria-label=${t("type")} .value=${live(r.type)} @change=${(e) => change("/api/mark", { id: r.id, type: e.target.value, always: state.always })}>${Object.keys(STRINGS.en.types).map((id) => html`<option value=${id} ?selected=${id === r.type}>${t(`types.${id}`)}</option>`)}</select>
    ${r.type === "check" && r.amount < 0 ? html`<button type="button" class="link-btn" @click=${() => change("/api/mine", { id: r.id }, () => t("saved"))}>${t("mine")}</button>` : ""}</td></tr>`;
}

function render() {
  const d = state.data;
  if (!d) return;
  const f = d.figures, last = (d.page + 1) * d.size >= d.count;
  draw(html`<div class="stack">
    ${state.profile === state.demo ? html`<section class="ui-card ui-card--pad"><p>${t("demo")} <button class="btn btn--sm" type="button" @click=${() => goProfile("main")}>${t("own")}</button></p></section>` : ""}
    ${d.years.length > 1 ? html`<section class="ui-card ui-card--pad"><label class="field"><span class="field__label">${t("year")}</span><select class="select" .value=${live(String(d.year))} @change=${(e) => { state.year = Number(e.target.value); state.page = 0; load(); }}>${d.years.map((y) => html`<option value=${y} ?selected=${y === d.year}>${y}</option>`)}</select></label></section>` : ""}
    ${tileView(t("now"), html`<div class="ui-auto-grid">${figure("balance", f.balance)}${figure("aside", f.aside)}${figure("yearly", f.yearly)}${figure("keep", f.keep)}${f.available === null ? "" : figure("available", f.available, true)}</div>
      <p class="muted small">${t(f.asideFrom === "books" ? "fromBooks" : "fromPercent")}</p>
      <form class="ui-form" @submit=${(e) => { e.preventDefault(); change("/api/percent", { percent: Number(new FormData(e.target).get("percent")) }, () => t("saved")); }}><label class="field"><span class="field__label">${t("percent")}</span><input class="input" name="percent" type="number" min="0" max="60" .value=${String(d.percent)}></label><button class="btn btn--sm" type="submit">${t("save")}</button></form>`)}
    ${tileView(t("thisYear"), html`<div class="ui-auto-grid">${figure("income", f.income)}${figure("costs", f.costs)}${figure("result", f.result, true)}${figure("taken", f.taken)}${figure("taxPaid", f.taxPaid)}</div><p class="callout callout--warn">${t("note")}</p>`)}
    ${state.pay ? laterTiles({ t, locale, eur, data: d, pay: state.pay, editing: state.editing, decide, saveCost, editCost: (r) => { state.editing = r; render(); }, deleteCost }) : ""}
    ${tileView(t("lines"), d.count ? html`${f.unchecked ? html`<p role="status">${t("check", { n: f.unchecked })}</p>` : ""}
      <label class="check"><input type="checkbox" .checked=${state.always} @change=${(e) => { state.always = e.target.checked; }}> ${t("always")}</label>
      <div class="table-wrap table-wrap--all"><table class="ui-table"><thead><tr><th>${t("date")}</th><th>${t("who")}</th><th class="num">${t("amount")}</th><th>${t("type")}</th></tr></thead><tbody>${d.rows.map(lineRow)}</tbody></table></div>
      ${d.count > d.size ? html`<p class="cluster"><button class="btn btn--sm" type="button" ?disabled=${!d.page} @click=${() => { state.page--; load(); }}>${t("back")}</button><button class="btn btn--sm" type="button" ?disabled=${last} @click=${() => { state.page++; load(); }}>${t("more")}</button></p>` : ""}` : html`<p class="empty">${t("empty")}</p>`)}
    ${state.profile === state.demo ? "" : tileView(t("importTitle"), html`<input class="input" type="file" accept=".csv,text/csv" aria-label=${t("importTitle")} @change=${choose}>
      ${state.upload?.preview ? html`<p role="status">${t("preview", state.upload.preview)}</p><button class="btn btn--primary" type="button" ?disabled=${!state.upload.preview.fresh} @click=${store}>${t("store")}</button>` : ""}`, { sub: t("importSub") })}
  </div>`, $("#app"));
}

function goProfile(name) { const u = new URL(location.href); u.searchParams.set("profile", name); location.href = u.href; }

async function start() {
  initFeedback?.();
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
