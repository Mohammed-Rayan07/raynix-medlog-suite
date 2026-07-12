# Agent 04 — Driver Check-in & Delay Agent

**Priority 4.** Replaces the ~40 daily "where is the driver?" calls: on schedule, WhatsApps every driver with an active trip, parses their informal Arabic/English replies with Claude, keeps the delivery board current, auto-flags delays, alerts the dispatch coordinator, and drafts a bilingual notice to the affected outlet.

## How it works

```
scheduled cycle (tsx agents/04-driver-checkin/index.ts)
  → sync board from dispatch (erp adapter owns trip/ETA/outlet; check-ins own status)
  → WhatsApp check-in to every driver with an undelivered trip
  → Claude parses replies -> strict JSON {status, delay_min, note}
      parse failure / ambiguous → status NOT guessed; coordinator asked to call the driver
  → deterministic delay detection:
      reply says delayed → flag with the stated delay
      en_route past ETA + grace window (config, placeholder 15 min) with no confirmation → auto-flag
  → every delay: coordinator WhatsApp alert + Claude-drafted outlet notice in the
    outlet's language (language-checked; safe bilingual template fallback)
  → Drivers / Trips / CheckIns tables + KPI events
```

Data model (per SPEC): `Drivers` (with maintained `active_trips[]`), `Trips` (board), `CheckIns` (raw reply + parsed status). Driver roster and outlet contacts are content fixtures (mock) / store tables (live).

## Run the demo

```bash
npm run demo:checkin
```

Simulates a cycle at 08:00 with 5 trips: an on-time Arabic reply, an English "45 minutes late" reply (→ coordinator alert + English outlet notice), a "👍" reply (→ not guessed, coordinator asked to call), an overdue trip with no reply (→ auto-flagged, Arabic outlet notice), and a delivered trip (skipped).

## Config (portability)

`config.ts`: `delayGraceMin` (placeholder 15 min — confirm per client), coordinator WhatsApp target, table names. Templates/outlet contacts/roster live in `fixtures/`.

## What to connect for live

- **WhatsApp** — `WHATSAPP_API_KEY` (+ webhook receiver for driver replies, see `TODO(LIVE)` in `checkin.ts`)
- **Dispatch source** — `ERP_BASE_URL`, `ERP_API_KEY` (trips feed via the erp adapter); driver roster + outlet contacts in Airtable
- **Claude + store** — `CLAUDE_API_KEY`, `AIRTABLE_API_KEY`, `AIRTABLE_BASE_ID`
- Real coordinator number in `config.ts`
