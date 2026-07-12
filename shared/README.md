# Shared foundation (Step 0)

The core every agent imports. Nothing here is agent-specific; all eight agents reuse these adapters and libs.

## What it is

- **`adapters/`** — every external connection, each with a `MODE=mock` branch (synthetic fixtures / console) and a live branch:
  - `whatsapp.ts` — send + receive (360dialog live send wired; inbound is webhook-driven live)
  - `email.ts` — send + receive (SMTP/IMAP live are marked connection points)
  - `llm.ts` — the Claude wrapper; supports deterministic canned responses via `mockKey`
  - `store.ts` — Airtable-shaped data store (JSON tables under `data/mock-store/` in mock, Airtable REST live)
  - `notifier.ts` — manager escalation over WhatsApp + email with graceful per-channel fallback
  - `erp.ts` — read-only ERP/WMS module (inventory, consumption, POs, GRNs, trips); optional — P1 runs without it
  - `docs.ts` — read-only document repository (SharePoint/Drive index) + audit calendar; optional — used by P7
  - `recalls.ts` — read-only recall-notice source (SFDA/supplier feed); optional — used by P8
- **`config/env.ts`** — loads `.env`, exposes `MODE` and `requireEnv`/`optionalEnv`
- **`lib/`** — `language.ts` (deterministic AR/EN detection), `logger.ts` (KPI event log → `data/kpi_events.jsonl`, read by the dashboard), `retry.ts` (`withRetry` + `withFallback` resilience), `fixtures.ts` (fixture loader)
- **`fixtures/`** — bilingual synthetic data: inbound WhatsApp/email messages, canned LLM responses, ERP inventory/consumption/POs/GRNs/trips, document index + audit calendar
- **`types/`** — shared TypeScript models matching the SPEC data models

## How it works

Every adapter checks `MODE` (from `.env`) at call time: `mock` returns synthetic fixtures or logs to console; `live` calls the real API wrapped in `withRetry`. Agents never read `process.env` or call an external API directly — flipping `MODE=live` switches the whole suite with zero code changes.

## Run the demo

```bash
npm run demo:foundation
```

Exercises all eight adapters plus language detection, KPI logging, and the resilience helpers in `MODE=mock`, and exits non-zero if any check fails.

## What to connect for live

Search the codebase for `TODO(LIVE)` — each site names its exact `.env` keys:

| Adapter | `.env` keys | Notes |
|---|---|---|
| llm | `CLAUDE_API_KEY` | ready — fill the key |
| whatsapp (send) | `WHATSAPP_PROVIDER`, `WHATSAPP_API_KEY` | 360dialog wired; `WHATSAPP_PHONE_ID` for other providers |
| whatsapp (receive) | same | needs a webhook receiver at deploy time |
| email | `EMAIL_SMTP_HOST`, `EMAIL_IMAP_HOST`, `EMAIL_USER`, `EMAIL_PASS` | install `nodemailer` (send) / `imapflow` (receive) |
| store | `AIRTABLE_API_KEY`, `AIRTABLE_BASE_ID` | Airtable REST wired |
| erp | `ERP_BASE_URL`, `ERP_API_KEY` | adjust endpoint paths to the client's ERP |
| docs | `DOCS_BASE_URL`, `DOCS_API_KEY`, `AUDIT_CALENDAR_URL` | SharePoint/Drive index + compliance calendar feed |
| recalls | `RECALL_FEED_URL`, `RECALL_FEED_API_KEY` | recall-notice source (SFDA portal / supplier feed) |
| notifier | `MANAGER_WHATSAPP`, `MANAGER_EMAIL` | escalation targets |
