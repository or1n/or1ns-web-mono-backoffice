# MONO Backoffice

**The private side of a one-person studio: overview, planner, finance, documents, invoices, books, equipment, licences and a studio profile, on your own PC**

![Node 26](https://img.shields.io/badge/Node_26-5FA04E?style=flat-square&logo=nodedotjs&logoColor=white) ![no build step](https://img.shields.io/badge/no_build_step-555555?style=flat-square) [![Apache 2.0](https://img.shields.io/badge/licence-Apache_2.0-blue?style=flat-square)](LICENSE)

[What it does](#what-it-does) · [Features](#features) · [How it is built](#how-it-is-built) · [Run](#run) · [Security](#security) · [Credits](#credits-and-licence)

<img src="docs/screenshots/hub.png" width="900" alt="The overview page with the made-up example business">

## What it does

- Opens on one overview of the business: open invoices, the business account, the books, documents and tasks.
- Runs apart from the personal apps: own server, own data folder, own "MONO Backoffice" menu.
- Shares its code with the personal suite and is never part of the public website.

## Features

| Feature | What you get |
| --- | --- |
| **Overview** | Open and late invoices, what is on the account and can be taken, turnover and profit, the small-business VAT limit, document deadlines and the next tasks, each with a way into its app. |
| **Business finance** | One account: from customers, business costs, to or from you, tax. What to set aside and what you can take. |
| **Eight more apps** | Planner, Finance, Documents, Invoices, Bookkeeping (small-business VAT scheme), Equipment, Licences and Studio profile. |
| **Payments** | Bank lines with the exact amount and the invoice number or client name are suggested; you accept or reject. A list of who has not paid. |
| **Set aside** | Income tax from the Bookkeeping estimate and yearly costs saved up month by month. |
| **Registers** | Equipment (cost, warranty, write-off, insurance value) and licences (cost per year, renewal). |
| **Client dossiers** | Per client: quote, agreement, image permission and invoices, with what is missing. |
| **Deadlines** | One click adds the yearly tax return, an insurance renewal or reminders for overdue invoices. |
| **Kept apart** | Business data never mixes with personal data; personal-only parts are switched off. |
| **One-way feed** | A personal year overview can read the business year's figures with a token. Nothing is sent back. |

### Business finance

<img src="docs/screenshots/finance.png" width="900" alt="Business finance with the made-up example business">

## How it is built

![How MONO Backoffice keeps the business apps and their data apart](docs/diagrams/how-it-works.svg)

| Layer | How |
| --- | --- |
| **Front end** | Plain pages with the shared UI library; no build step |
| **Tray** | The shared Windows tray (`shared/tray`), configured by `tray/config.json` |
| **Back end** | `tray/server.mjs` sets `SUITE_INSTANCE=mono` and mounts its own apps (`apps/hub`, `apps/finance`, `apps/invoices`) and the shared app code (some with a business view) with `createSuite`; all sums are done on the server |
| **Data** | Its own folder in the user data folder, outside every repository |
| **Safety** | Answers only requests from this PC; anything else gets 404 |
| **Quality** | `node:test` files next to the code and in the shared library |

## Run

Needs **Node 26** and the [web-apps](https://github.com/or1n/or1ns-web-apps) workspace, with this repository in `mono-backoffice/`, and the [Invoices app](https://github.com/or1n/or1ns-web-mono-invoices) in `mono-backoffice/apps/invoices/`.

```powershell
node mono-backoffice/tray/server.mjs
```

`node mono-backoffice/tray/migrate.mjs` lists what it would copy from the personal suite: every invoice file, and from the books only the business entries. Check the list, leave out any entry with `--skip=<id>`, then add `--apply` with both suites stopped. Tax figures you typed and links to private bank lines are never copied, and the originals are left as they are.

## Security

Answers only this PC. Hosting it needs a login and TLS first; neither is included.

Report a problem privately through this repository's GitHub security advisories.

## Related

[Invoices](https://github.com/or1n/or1ns-web-mono-invoices) · [All repositories](https://github.com/or1n/or1ns-web-apps) · [Shared UI library](https://github.com/or1n/or1ns-web-shared) · [Personal Tray](https://github.com/or1n/or1ns-web-personal-tray)

## Credits and licence

Code and design by or1n, under the [Apache License 2.0](LICENSE) ([NOTICE](NOTICE)). Third-party material is listed in [CREDITS.md](CREDITS.md) and keeps its own terms.

<!-- shared:begin -->
> [!NOTE]
> **How this is made.** I'm a software developer (or1n). I build and learn in the open and use AI coding assistants, mainly Claude (Anthropic), to draft, review and explain code. I design, test and decide every change myself.
<!-- shared:end -->
