# Agent 05 — Stock-Out Early-Warning Agent

**Priority 5.** Predicts stock-outs before they happen: pulls inventory + consumption through the ERP adapter, computes days-of-cover and a stock-out date per SKU, classifies criticality in tiers, and alerts procurement — because a critical zero ≈ 100k SAR/day of postponed procedures.

**No LLM by design** — this agent is pure deterministic arithmetic and alerting (the suite uses Claude only where reasoning is needed).

## How it works

```
scheduled run (tsx agents/05-stockout-warning/index.ts)
  → pull inventory + consumption (erp adapter)
  → per SKU: days_of_cover = on_hand / avg_daily_use → predicted stock-out date
  → severity tiers (config): red ≤3d (critical items ≤5d), amber ≤7d (critical ≤10d);
    below reorder point elevates to at least amber
  → no usable consumption rate → "unknown" data-gap alert (surfaced, never silent)
  → alerts: deduped per SKU (no daily spam), escalation on worsening (amber→red),
    procurement notified per alert + digest (WhatsApp + email), Alerts table + KPIs
  → markdown report (data/stockout-report.md)
```

Data model (per SPEC): `Inventory`/`Consumption` read via the ERP adapter; `Alerts` (sku, days_of_cover, severity, raised_at, acknowledged) in the store, with an `ackAlert` helper.

## Run the demo

```bash
npm run demo:stockout
```

Verifies the exact math on synthetic inventory (gauze 3.6 days → red, IV kits 2.9 → red, swabs 6.5 → amber, gloves/syringes ok, masks → data gap), procurement notifications, dedupe on re-run, escalation when consumption spikes, and acknowledgment.

## Config (portability)

`config.ts`: all four tier thresholds (placeholders — confirm per client) and the procurement contacts. A small clinic's numbers are just different config.

## What to connect for live

- **Inventory + consumption feed** — `ERP_BASE_URL`, `ERP_API_KEY` (shared erp adapter)
- **Alert channels** — `WHATSAPP_API_KEY`, email SMTP creds; real procurement contacts in `config.ts`
- **Store** — `AIRTABLE_API_KEY`, `AIRTABLE_BASE_ID` for the Alerts table
