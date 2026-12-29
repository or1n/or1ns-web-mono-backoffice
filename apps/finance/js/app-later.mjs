// What is still to come: payments matched to open invoices, who has not paid, and the yearly costs to save up for.
import { html } from "/shared/js/view.mjs";
import { matchList } from "/shared/js/match-list.mjs";
import { registerView } from "/shared/js/register-view.mjs";
import { tileView } from "/shared/js/parts.mjs";

/** @param {{ t: any, locale: () => string, eur: (c: number) => string, data: any, pay: any, editing: any,
 *   decide: (yes: boolean, match: any) => void, saveCost: (values: any, form: any) => void, editCost: (row: any) => void, deleteCost: (row: any) => void }} o */
export function laterTiles({ t, locale, eur, data, pay, editing, decide, saveCost, editCost, deleteCost }) {
  const own = data.yearlyCosts.filter((c) => !c.source), fromLicences = data.yearlyCosts.filter((c) => c.source);
  const items = pay.matches.map((m) => ({ id: m.id, title: `${m.number} · ${m.customer}`, value: eur(m.cents), match: m,
    options: [{ id: m.key, title: `${m.paidOn} · ${m.bankName}`, sub: m.text, value: eur(m.cents), score: m.byNumber ? 95 : 70, reasons: [t("sameAmount"), t(m.byNumber ? "hasNumber" : "hasName")] }] }));
  return [
    tileView(t("matchTitle"), items.length ? matchList({ items, labels: { accept: t("accept"), reject: t("reject"), sure: (n) => t("sure", { n }) }, onAccept: (i) => decide(true, i.match), onReject: (i) => decide(false, i.match) }) : html`<p class="empty">${t("noMatch")}</p>`, { sub: t("matchSub") }),
    tileView(t("unpaidTitle"), pay.unpaid.length ? html`<div class="table-wrap"><table class="ui-table"><thead><tr><th>${t("invoice")}</th><th>${t("who")}</th><th>${t("dueOn")}</th><th class="num">${t("daysLate")}</th><th class="num">${t("amount")}</th></tr></thead>
      <tbody>${pay.unpaid.map((u) => html`<tr><td data-no-translate>${u.number}</td><td data-no-translate>${u.customer}</td><td>${u.due}</td><td class="num">${u.days || "-"}</td><td class="num">${eur(u.cents)}</td></tr>`)}</tbody></table></div>` : html`<p class="empty">${t("allPaid")}</p>`),
    tileView(t("yearlyTitle"), html`${registerView({
      fields: [{ id: "name", label: t("costName"), type: "text", required: true, max: 80 }, { id: "amount", label: t("perYear"), type: "money", required: true }, { id: "due", label: t("nextDate"), type: "date", required: true }],
      rows: own, extra: [{ label: t("savedUp"), num: true, value: (r) => eur(r.saved) }], editing, locale: locale(),
      labels: { add: t("addCost"), save: t("save"), cancel: t("cancel"), edit: t("edit"), del: t("del"), empty: t("noCosts"), actions: t("actions") },
      onSave: saveCost, onEdit: editCost, onCancel: () => editCost(null), onDelete: deleteCost,
    })}
      ${fromLicences.length ? html`<h3>${t("fromLicences")}</h3><ul>${fromLicences.map((c) => html`<li><span data-no-translate>${c.name}</span> · ${eur(c.amount)} · ${c.next} · ${t("savedUp")} ${eur(c.saved)}</li>`)}</ul>` : ""}`, { sub: t("yearlySub") }),
  ];
}
