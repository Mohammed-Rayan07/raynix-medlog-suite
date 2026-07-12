# Agent 03 — Report-Builder Agent

**Priority 3.** Scheduled operational reporting: on the cron trigger, pulls datasets through the ERP adapter, has Claude compose a short narrative per section **against pre-computed facts only**, renders a print-ready HTML report, and distributes it to the template's recipients over email/WhatsApp. Kills the 4–5 daily reports and the month-end grind.

## How it works

```
cron trigger (tsx agents/03-report-builder/index.ts)
  → which templates are due? (daily every day; monthly on month-end) + dedupe per (template, date)
  → per section: deterministic dataset builder (ERP adapter / KPI log) → Claude narrative from the facts
  → render self-contained HTML (data/reports/<template>-<date>.html, print-ready)
  → distribute digest + report to recipients (email/WhatsApp adapters)
  → ReportRuns record + KPI events
```

Templates are **content, not code**: sections and recipients live in `fixtures/report_templates.json` (mock) / the `ReportTemplates` table (live). Section `source` values map to deterministic dataset builders (`delivery_status`, `stock_position`, `open_pos`, `monthly_po_grn`, `kpi_summary`) — Claude never computes a number, and a failed narrative degrades to "see the table below". One failing template never blocks the rest of the schedule; cron re-fires are deduped via `ReportRuns`.

## Run the demo

```bash
npm run demo:reports
```

Simulates a normal day (daily report only), a cron re-fire (deduped), and month-end 2026-07-31 (daily + monthly), verifying the rendered figures (19,000 SAR POs / 11,850 received / 7,150 outstanding) and mock delivery. Reports land in `data/reports/`.

## What to connect for live

- **Cron trigger** — n8n schedule node / Task Scheduler / host cron running the entry point (see `TODO(LIVE)` in `schedule.ts`)
- **Data source** — `ERP_BASE_URL`, `ERP_API_KEY` (shared erp adapter); a Sheets source would be an alternative dataset builder
- **PDF output** — headless-browser print step over the generated HTML (see `TODO(LIVE)` in `render.ts`)
- **Delivery + store** — email/WhatsApp creds, `AIRTABLE_*` for `ReportTemplates`/`ReportRuns`, `CLAUDE_API_KEY`
