# Raynix Medical-Logistics AI Agent Suite

A suite of 8 plug-and-play AI agents for a medical-logistics operation (warehousing and distribution of medical supplies to clinics, pharmacies, and sub-stores across Saudi Arabia). Bilingual (Arabic + English), SAR currency, healthcare-grade caution.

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

Nothing is runnable yet — this is the bare project skeleton. As each unit is built it ships with its own `npm run demo:*` script (e.g. `npm run demo:foundation`) that proves it end-to-end in `MODE=mock`.

Type-check the project:

```bash
npm run typecheck
```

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
