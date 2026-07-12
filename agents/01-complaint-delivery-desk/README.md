# Agent 01 — Complaint & Delivery Desk (+ KPI Dashboard)

**Priority 1 — the flagship, and a standalone product ("AI Front Desk").** A bilingual (Arabic/English) customer desk for WhatsApp + email: answers FAQ/status questions from the knowledge base, opens and acknowledges complaint tickets, escalates critical cases to a manager, auto-follows-up on open tickets, and logs every KPI event for the dashboard. It has **no dependency on the ERP adapter or agents P2–P8**.

## How it works

```
inbound (whatsapp/email adapters)
  → detect language (deterministic AR/EN, shared/lib/language)
  → Claude: classify intent  [FAQ_STATUS | COMPLAINT | OTHER]
      FAQ_STATUS → deterministic KB retrieval → Claude drafts reply from KB facts only
      COMPLAINT  → open ticket → empathetic ack → Claude: severity check
                     critical → escalation record + notify manager (WhatsApp+email)
                     routine  → auto follow-up until resolved
      OTHER / KB miss → safe bilingual ack + routine ticket for a human
  → KPI events (JSONL + KPI_Events table) → dashboard
```

Safety behavior: replies never invent policy (KB-grounded), an unparseable classification degrades to human routing, an unavailable severity check defaults to **critical**, redelivered messages are skipped (idempotent), and a single message/channel failure never crashes the cycle.

Data model (per SPEC): `Tickets`, `Contacts`, `KB_Articles`, `Escalations`, `KPI_Events` — via the store adapter (JSON tables in mock, Airtable live).

## Run the demo

```bash
npm run demo:desk    # full loop on 6 synthetic bilingual messages + edge cases
npm run dashboard    # re-render the KPI dashboard from current data
```

The demo prints per-message outcomes, simulates +26h for follow-ups, records a manager ack and one resolution, then writes the dashboard to `data/dashboard.html` (open it in a browser).

## Config (portability)

Tunables live in `config.ts` (`followUpIntervalHours` — placeholder default 24h, confirm per client; table names; KB snippet count). Content is data: KB articles, contacts, and message templates are fixtures in `fixtures/` (mock) / Airtable tables (live) — a new client is a content swap.

## What to connect for live

- WhatsApp + email + Claude + Airtable credentials — see the `TODO(LIVE)` table in [shared/README.md](../../shared/README.md)
- `MANAGER_WHATSAPP` / `MANAGER_EMAIL` escalation targets
- Real KB content in the `KB_Articles` table (see `TODO(LIVE)` in `kb.ts`)
