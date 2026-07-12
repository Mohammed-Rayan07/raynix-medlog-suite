# Agent 07 — Pre-Audit Prep Agent

**Priority 7.** Kills the 48-hour scramble before each of ~12 SFDA audits a year: when an audit is on the calendar, it pulls the required-document checklist for that audit type, gathers the matching documents from the repository, verifies completeness against the audit date, compiles the audit pack, and flags every gap to a human.

**No LLM by design** — checklist matching and validity checking are exact, deterministic operations (the suite uses Claude only where reasoning is needed).

## How it works

```
scheduled run (tsx agents/07-preaudit-prep/index.ts)
  → pull audit calendar + document index (docs adapter)
  → per upcoming audit: load the checklist for its audit_type
    (editable content: fixture in mock, AuditRequirements table in live)
  → per required doc type: pick the best usable document
    (must not be expired by the audit date; latest expiry wins,
     non-expiring docs beat dated ones)
  → compile the pack: checklist table + gap list → data/audit-packs/<id>.md
  → AuditPacks record upserted (idempotent re-runs)
  → gaps (missing / expired) escalated to the manager — once per change,
    not on every run; audit types with no checklist template are surfaced
    as a data gap, never skipped silently
```

Data model (per SPEC): `AuditRequirements` (audit_type → required_docs[]), `DocIndex` read via the docs adapter, `AuditPacks` (audit_id, compiled_url, gaps[], status) in the store.

## Run the demo

```bash
npm run demo:audit
```

Verifies: 2 packs from 3 calendar entries (the third has no checklist template — surfaced); the GDP audit flags a missing doc + one expired by the audit date while picking the newest calibration certificate; the recall-readiness audit compiles complete; the manager is escalated once and not re-spammed on identical re-runs but is re-notified when the gap list changes; boundary dates (valid on audit day) count as valid.

## Config (portability)

`config.ts`: store table names + pack output dir. The checklists themselves are content, not code — edit `fixtures/audit_requirements.json` (mock) or the `AuditRequirements` table (live) to add an audit type. A different client is a content swap.

## What to connect for live

- **Document repository** — `DOCS_BASE_URL`, `DOCS_API_KEY` (SharePoint/Drive index via the shared docs adapter)
- **Audit calendar** — `AUDIT_CALENDAR_URL` (compliance calendar feed)
- **Checklist content** — fill the `AuditRequirements` table (`AIRTABLE_API_KEY`, `AIRTABLE_BASE_ID`)
- **Gap escalation** — `MANAGER_WHATSAPP`, `MANAGER_EMAIL` (shared notifier)
