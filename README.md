# Raynix Medical-Logistics AI Agent Suite

![Demos](https://img.shields.io/badge/demos-9%2F9_green-brightgreen)
![TypeScript](https://img.shields.io/badge/TypeScript-strict-3178c6)
![Node](https://img.shields.io/badge/node-%E2%89%A520-339933)
![Mode](https://img.shields.io/badge/MODE-mock_%7C_live-orange)
![Bilingual](https://img.shields.io/badge/bilingual-AR%20%2B%20EN-8a2be2)

A suite of 8 plug-and-play AI agents for a medical-logistics operation (warehousing and distribution of medical supplies to clinics, pharmacies, and sub-stores across Saudi Arabia). Bilingual (Arabic + English), SAR currency, healthcare-grade caution.

![KPI dashboard rendered from the P1 demo in MODE=mock](docs/images/dashboard.png)

*The KPI dashboard (`data/dashboard.html`) after `npm run demo:desk` — synthetic bilingual tickets, escalations, and response-time KPIs, all in `MODE=mock`.*

**Full specification:** [docs/SPEC.md](docs/SPEC.md) — read it before writing any code.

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
npm run typecheck         # strict TypeScript check
```

See [shared/README.md](shared/README.md) for what the foundation contains and exactly what to connect for live mode.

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
```

## Build order

Strict priority order, one unit at a time: **Step 0** (shared foundation) → **P1** → … → **P8**. Each unit is done only when it runs green end-to-end in `MODE=mock` via its demo script. Do not start the next agent without an explicit green light.
