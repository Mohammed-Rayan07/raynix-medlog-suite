# Agent 06 — Live Stock & Delivery Status Agent

**Priority 6.** Extends Agent 01 with real lookups: a customer status query arrives through the desk, is resolved deterministically against the live stock + delivery-tracking APIs (shared ERP adapter), and the answer — grounded in those records only — returns through the desk's own comms + LLM layer.

**Drops into Agent 1 as a tool.** `registerLiveStatus()` plugs the tool into the desk's FAQ_STATUS path; the desk runs fully without it (P1 standalone rule — enterprise data sources are optional modules).

## How it works

```
status query → P1 desk (classify intent = FAQ_STATUS)
  → P6 tool: extract refs (TRIP-…, SKU-…) + bilingual product/status terms
  → query delivery board (erp.getTrips) / stock (erp.getInventory)
  → all refs resolved? → facts → LLM phrases reply (customer's language,
    facts-only prompt; deterministic bilingual template if LLM is down)
  → anything unresolvable (unknown ref, SO/PO/INV numbers with no live API,
    ERP down) → tool declines → desk falls back to KB answer / human routing
  → KPI: status_answered_live / status_lookup_declined → shared dashboard
```

All matching is deterministic code; the LLM only phrases the final answer and is instructed to use ONLY the resolved records — never invent stock levels, dates, or policy.

## Run the demo

```bash
npm run demo:livestatus
```

Proves: the desk stays safe without the tool; delivery status by trip ref (EN) and by outlet with no ref (AR); stock availability bilingually (honest low-stock wording from the reorder point); a combined trip + stock query; unresolvable refs declined to the KB/human path; the LLM-down deterministic fallback; and the dashboard tile.

Try one query directly: `tsx agents/06-live-status/index.ts "Any update on TRIP-302?"`

## Config (portability)

`config.ts`: answer-size caps (placeholders — confirm per client). Matching vocabulary is data, not code: `fixtures/status_terms.json` (AR/EN delivery + stock keywords), `fixtures/product_terms.json` (AR/EN product names → SKUs), `fixtures/templates.json` (bilingual fallback answer templates). A new client is a content swap.

## What to connect for live

- **Stock + delivery-tracking API** — `ERP_BASE_URL`, `ERP_API_KEY` (shared erp adapter; trips + inventory endpoints)
- **Order/invoice status** — customers quoting SO/PO/INV numbers are routed to a human today; if the client's ERP exposes an order-status API, add it to `shared/adapters/erp.ts` and resolve those refs in `lookup.ts` (marked `TODO(LIVE)`)
- **Comms + LLM + store** — already connected through Agent 01 (`CLAUDE_API_KEY`, WhatsApp/email creds, `AIRTABLE_API_KEY`/`AIRTABLE_BASE_ID`)
