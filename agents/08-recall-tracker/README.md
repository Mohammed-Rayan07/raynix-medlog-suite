# Agent 08 — Recall & Acknowledgement Tracker

**Priority 8.** ~15 recalls/month against a 24–72h SFDA deadline. Per the discovery scope note, acknowledgement was already tracked manually — this agent's value is **automating dispatch + deadline escalation**: recall notice in → identify affected outlets → dispatch bilingual notices → track acknowledgements → auto-escalate non-acknowledgers **before** the deadline, and mark + escalate overdue after it.

**No LLM by design** — a regulatory recall message is never drafted by a model; the wording comes from editable templates plus the instructions carried by the recall notice itself.

## How it works

```
scheduled run (tsx agents/08-recall-tracker/index.ts — idempotent, run often)
  → pull recall notices (recalls adapter) → upsert Recalls
  → identify affected outlets against the contact list
    (unknown outlet ids surfaced as data gaps, never silent)
  → dispatch once per recall × outlet: bilingual template + notice
    instructions, sent redundantly to every listed contact (WhatsApp + email);
    total channel failure leaves no record so the next cycle retries
  → acknowledgements: recordAck(recall, outlet, at) helper
    (live: webhook / desk reply "CONFIRM RCL-…")
  → deadline enforcement, each fired exactly once per recall:
    – escalateBeforeHours before the deadline: manager escalation listing
      every outlet still pending
    – after the deadline: pending → status=overdue + manager escalation;
      late acks are still recorded with their timestamp
  → acknowledgement board → data/recall-tracker.md
```

Data model (per SPEC): `Recalls` (product, batch, deadline, severity), `Outlets` (name, contacts[]), `Acknowledgements` (recall_id, outlet_id, status sent|ack|overdue, ack_at) in the store.

## Run the demo

```bash
npm run demo:recalls
```

Simulates a 24h window: 2 recalls dispatched to 4 outlet notices (one outlet id unknown — surfaced), bilingual content verified, idempotent re-runs, an early ack, pre-deadline escalation at 4h-to-go (once), overdue marking + escalation after the deadline (once), a late ack still recorded, and the tracker board.

## Config (portability)

`config.ts`: `escalateBeforeHours` (placeholder — confirm per client) + table names. Content is data: `fixtures/outlets.json` (contact list; `Outlets` table in live) and `fixtures/templates.json` (bilingual notice wording).

## What to connect for live

- **Recall-notice source** — `RECALL_FEED_URL`, `RECALL_FEED_API_KEY` (shared recalls adapter; SFDA portal export / supplier feed / parsed mailbox)
- **Outlet contact list** — fill the `Outlets` table (`AIRTABLE_API_KEY`, `AIRTABLE_BASE_ID`)
- **Comms channels** — `WHATSAPP_API_KEY` etc. + email SMTP creds (shared adapters)
- **Ack intake** — wire outlet replies ("CONFIRM RCL-…") to `recordAck` via the desk (P1) or a webhook
- **Escalation targets** — `MANAGER_WHATSAPP`, `MANAGER_EMAIL`
