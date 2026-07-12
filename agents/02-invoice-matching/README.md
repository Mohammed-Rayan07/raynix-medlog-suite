# Agent 02 — Invoice-Matching Agent

**Priority 2 — the biggest ROI story (≈1,000 hrs/month).** Ingests invoice documents, has Claude extract the structure (`[INVOICE PARSER]` prompt), normalizes every number in code, runs a fully **deterministic 3-way match** (invoice ↔ PO ↔ GRN) within configured tolerances, auto-clears clean invoices, and routes everything else to a human exception queue with a clerk-facing summary.

## How it works

```
ingest docs (fixtures/invoices in mock; folder-drop/IMAP/ERP API live)
  → Claude: parse to strict JSON → code: validate + normalize numbers
  → deterministic 3-way match vs ERP POs + GRNs (erp adapter):
      missing_po / missing_grn  → structural exception (full total at risk)
      price_var / qty_var       → per-line variance beyond tolerance
      clean                     → auto-cleared
  → MatchResults + Exceptions tables · KPI events · markdown match report
```

Rules honored: Claude only parses and summarizes — all comparison math is code. An unparseable document becomes an exception (never crashes the run); an unreachable ERP aborts the run cleanly instead of flagging everything `missing_po`. When both price and qty variances exist, the larger SAR amount names the status (tie → `price_var`).

Data model (per SPEC): `Invoices`, `MatchResults`, `Exceptions` in the store; POs/GRNs are read through the ERP adapter (not duplicated).

## Run the demo

```bash
npm run demo:invoices
```

Runs 6 synthetic documents (5 valid — one per match status — plus 1 corrupt scan) against the synthetic ERP, verifies the exact variance amounts, and writes `data/invoice-match-report.md` with the match table + exception queue.

## Config (portability)

`config.ts`: `priceTolerancePct` (placeholder 1.0%), `qtyToleranceUnits` (placeholder 0), `exceptionAssignee`, table names — all per-client config, confirm with the operator.

## What to connect for live

- **Invoice intake** — one of: scheduled ERP folder drop, email-attachment poll, or export API; plus OCR / Claude vision for scanned PDFs (see `TODO(LIVE)` in `ingest.ts`)
- **ERP PO/GRN access** — `ERP_BASE_URL`, `ERP_API_KEY` (shared erp adapter)
- **Claude + Airtable** — `CLAUDE_API_KEY`, `AIRTABLE_API_KEY`, `AIRTABLE_BASE_ID`
