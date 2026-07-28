# Raynix Medical-Logistics AI Agent Suite

![Demos](https://img.shields.io/badge/demos-9%2F9_green-brightgreen)
![TypeScript](https://img.shields.io/badge/TypeScript-strict-3178c6)
![Node](https://img.shields.io/badge/node-%E2%89%A520-339933)
![Mode](https://img.shields.io/badge/MODE-mock_%7C_live-orange)
![Bilingual](https://img.shields.io/badge/bilingual-AR%20%2B%20EN-8a2be2)
![Cockpit](https://img.shields.io/badge/cockpit-8_live_simulators-2dd4bf)

A suite of 8 plug-and-play AI agents for a medical-logistics operation (warehousing and distribution of medical supplies to clinics, pharmacies, and sub-stores across Saudi Arabia). Bilingual (Arabic + English), SAR currency, healthcare-grade caution.

![KPI dashboard rendered from the P1 demo in MODE=mock](docs/images/dashboard.png)

*The KPI dashboard (`data/dashboard.html`) after `npm run demo:desk` — synthetic bilingual tickets, escalations, and response-time KPIs, all in `MODE=mock`.*

**Full specification:** [docs/SPEC.md](docs/SPEC.md) — read it before writing any code.

**Operations Cockpit:** [`npm run cockpit`](#operations-cockpit) — drive all 8 agents from a browser.

## The plug-and-play principle

Every external connection lives behind an adapter in `shared/adapters/` with a `MODE=mock` branch. The entire suite runs on synthetic data with zero live credentials. To go live: fill in `.env`, flip `MODE=live` — no re-architecting.

## Requirements

- Node.js 20+
- npm

## Install

```bash
npm install
cp .env.example .env   # defaults to MODE=mock — no real keys needed
```

## Run

Each unit ships with an `npm run demo:*` script that proves it end-to-end in `MODE=mock` with zero live credentials.

```bash
npm run demo:foundation   # Step 0 — exercises every shared adapter + lib
npm run demo:desk         # P1 — full Complaint & Delivery Desk loop + dashboard
npm run demo:invoices     # P2 — invoice parse + 3-way match + exception queue
npm run demo:reports      # P3 — scheduled daily + month-end reports
npm run demo:checkin      # P4 — driver check-ins, delay flags, outlet notices
npm run demo:stockout     # P5 — days-of-cover + tiered stock-out alerts
npm run demo:livestatus   # P6 — live stock/delivery answers through the desk
npm run demo:audit        # P7 — SFDA audit packs + gap lists
npm run demo:recalls      # P8 — recall dispatch, ack tracking, deadline escalation
npm run demo:all          # final sweep — every demo above, with a summary
npm run dashboard         # re-render the KPI dashboard (data/dashboard.html)
npm run cockpit           # Operations Cockpit — all 8 agents in a browser
npm run typecheck         # strict TypeScript check
```

See [shared/README.md](shared/README.md) for what the foundation contains and exactly what to connect for live mode.

## Operations Cockpit

A local web cockpit that drives the same agents from a browser — one tab per unit, each with a live simulator.

```bash
npm run cockpit     # UI on http://localhost:3210 (installs the UI deps on first run)
```

It is a **skin over the real logic**: every panel is produced by calling the agents' own exported functions in `MODE=mock`, and every screen shows the measured latency of that call, the KPI events it appended, and the agent's own console trace. Nothing is scripted or canned in the UI.

![P1 — an Arabic cold-chain complaint escalated to a human](docs/images/cockpit-p1-desk.jpg)

*P1: an Arabic WhatsApp complaint through the real desk — the reply, the escalation and the manager notices are exactly what the agent produced.*

**How it runs.** Two processes, started together by that one command:

- **the agent bridge** (`cockpit/server/`) — a zero-dependency loopback JSON API that runs the real agents under `tsx`, the same runtime the demo scripts use;
- **the Next.js UI** (`cockpit/`) — a pure frontend that proxies `/api/agent/*` to the bridge.

The split is deliberate: the agents resolve fixtures, the mock store and `.env` through `__dirname`, which a bundler would rewrite. No agent code is ever bundled.

**What each tab does**

| Tab | Simulator |
|---|---|
| P1 Desk | Send a WhatsApp/email message (AR or EN) and watch triage, ticketing and escalation happen in channel chrome |
| P2 Invoices | Parse one supplier document and see the invoice ↔ PO ↔ GRN comparison with the matcher's exact variance |
| P3 Reports | Preview a report's sections, then generate and distribute it for real; open the rendered HTML |
| P4 Check-in | Reply as a driver; the board, the coordinator alert and the outlet notice follow |
| P5 Stock-out | Days-of-cover bars, stock-out dates, and a what-if that re-runs the assessment at a different consumption rate |
| P6 Live status | The same "where is my order?" with and without the plug-in registered |
| P7 Pre-audit | Pick an audit and see the checklist, the expiring certificates and the gap list |
| P8 Recalls | Dispatch a recall, watch the deadline countdown, acknowledge as an outlet, trigger the escalation |

![P2 — invoice vs purchase order vs goods receipt](docs/images/cockpit-p2-three-way-match.jpg)

*P2: the three-way match. The status, the variance and every finding come back from the agent's matcher; the columns are the ERP records it read.*

**Honesty rules, on screen**

- A permanent **MOCK MODE — synthetic data** badge; the Live switch is disabled until `.env` is configured.
- A **simulated clock** in the top bar. The fixtures are dated 2026-07-12, so that instant is what the agents receive as "now" — the same value the demo scripts pass. Deadline and follow-up logic is driven by changing it.
- Every message is labelled **canned LLM fixture** or **cautious path**: in `MODE=mock` the LLM only answers for messages with registered output, so free text makes the agent take its real human-handoff path instead of inventing an answer. The UI never hides which one is happening.
- Read-only panels are marked **nothing written, nothing sent**.
- Full **AR/EN** toggle with real RTL, including the agents' own bilingual output.

![P8 — the recall tracker in Arabic](docs/images/cockpit-p8-recall-rtl.jpg)

*P8 with the interface in Arabic: the acknowledgement deadline countdown, the bilingual recall notice, and the per-outlet acknowledgement grid.*

**Notes**

- The cockpit shares `data/mock-store/` and `data/kpi_events.jsonl` with the demo scripts, so don't run `npm run demo:*` at the same time. Each tab has a **Reset** that re-seeds only its own tables.
- The bridge refuses to start unless `MODE=mock`. There are no real keys and no outbound network calls anywhere in it.
- `npm run cockpit:server` starts the bridge alone (useful when the UI is already running).

See [cockpit/README.md](cockpit/README.md) for the architecture, the capture envelope, and how to add a tab, and [docs/COCKPIT-PRESETS.txt](docs/COCKPIT-PRESETS.txt) for every preset message, what it demonstrates, and how to add your own.

## Structure

```
docs/                 SPEC.md — complete source of truth
shared/
  adapters/           whatsapp, email, llm, store, notifier, erp (mock + live)
  config/             env handling
  lib/                language detection (AR/EN), KPI logger
  prompts/            shared system prompts
  types/              shared type definitions
agents/
  01-complaint-delivery-desk/   P1 — flagship: bilingual support desk
  02-invoice-matching/          P2 — 3-way invoice ↔ PO ↔ GRN match
  03-report-builder/            P3 — scheduled narrative reports
  04-driver-checkin/            P4 — driver check-ins + delay alerts
  05-stockout-warning/          P5 — days-of-cover early warning
  06-live-status/               P6 — live stock/delivery lookups (plugs into P1)
  07-preaudit-prep/             P7 — SFDA audit pack compiler
  08-recall-tracker/            P8 — recall dispatch + ack tracking
dashboard/            KPI dashboard (rides on agent 01)
cockpit/              Operations Cockpit — Next.js UI + the agent bridge
  server/             loopback JSON API in front of the REAL agents (tsx)
  tabs/               one simulator per agent (P1–P8)
  components/         channel chrome (WhatsApp, email, documents) + chart kit
```

## Build order

Strict priority order, one unit at a time: **Step 0** (shared foundation) → **P1** → … → **P8**. Each unit is done only when it runs green end-to-end in `MODE=mock` via its demo script. Do not start the next agent without an explicit green light.
