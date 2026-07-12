�
�
Raynix Build Queue — Medical
Logistics AI Agent Suite (Claude
Code Sprint)
🏗What this is
The build-ready spec for every AI agent from the discovery, in priority
order. Each spec is written so Claude Code can build it to "plug-and
play" state — fully coded and runnable on synthetic data, with only live
API keys + tool credentials left to connect.
Source research: 
Master  Interview notes · ✅
AI Priorities  · 🗺
Final Check — Numbers &
Leak 
→
 Value 
→
 Build Map Case Study Backbone)
⚡The plug-and-play principle — read this first
Every external connection is built behind an adapter with a MOCK
mode. Build everything in 
MODE=mock
 
→
 the full agent runs on synthetic
data today. To deploy into a real business: fill the 
.env 
, flip 
MODE=live 
,
done. No re-architecting. This is what "only connecting the API and tools
is left" actually means in code.
🏥 Project context (what you're building & for whom)
🏥Save this page as 
SPEC.md
 in the repo root — it is Claude Code's
complete source of truth. Read it fully before writing any code.
1
Raynix Build Queue — Medical-Logistics AI Agent Suite (Claude Code Sprint)
The business: A medical-logistics operation — warehousing and distributing
medical supplies to 5060 clinics, pharmacies and sub-stores across Saudi
Arabia, around the clock, under strict regulatory SFDA) pressure.
The mission: Build a suite of 8 AI agents + automations that absorb the repetitive
human work draining this operation. Each must be built to plug-and-play state:
fully coded and runnable on synthetic data today, with only live credentials left to
connect.
Non-negotiables:
Bilingual Arabic + English) — all customer-facing text and language
detection must handle both.
Currency is SAR.
Deployed by a solo builder — keep it clean, documented, and reproducible.
Healthcare-grade caution — never invent policy, medical, or regulatory rules;
escalate anything critical to a human.
🤖 Operating protocol — how Claude Code must work
🚦The green-light rule. Build in strict priority order, one unit at a time.
Build Step 0 first, then Priority 1 — then STOP. Do not begin the next
agent until the operator explicitly says "green light P2" P3, etc.). Never
work ahead.
The build loop for every unit:
Read the relevant spec section in full.
Build it completely — real working logic, not stubs.
Run it in 
MODE=mock
 via its demo script.
Verify the whole flow works end-to-end on synthetic data.
Commit, then report and wait for the next green light.
The 10/10 quality bar (definition of done per unit):
2
Raynix Build Queue — Medical-Logistics AI Agent Suite (Claude Code Sprint)
Runs green end-to-end in 
MODE=mock
 via a 
npm run demo:*
 script.
Real, functioning logic — no empty stubs or TODO-only functions, except live
connection points.
Ships with synthetic fixtures so the demo runs with zero setup.
Has a short README: what it is, how it works, how to run the demo, what to
connect for live.
Every live connection point marked with a 
TODO(LIVE)
 comment + the exact 
.env
 key it needs.
Ask before inventing any business rule, threshold, or policy not written in this
spec.
⚙ Global engineering conventions
Language/runtime: TypeScript on Node 20 .
Structure: each agent is self-contained under 
entry point, 
/fixtures 
, 
/agents/NN-name/
 with its own
README.md 
, and demo script.
Secrets: everything via 
.env
 (see 
env.example 
); never hardcode a credential.
The M
ODE
 toggle (
mock
 | 
live 
) switches every adapter globally — no code
changes needed to go live.
Every external call goes through an adapter in 
an external API directly.
/shared/adapters 
. No agent calls
LLM only where reasoning is needed (classification, parsing, drafting). All
matching, math, and routing is deterministic code.
Resilience: retries + graceful fallback on every external call; a single failure
must never crash the loop.
Observability: log KPI/events through 
shared/lib/logger
 so the dashboard has
data.
🔀 Portability — build to scale DOWN to small clinics &
SMBs
3
Raynix Build Queue — Medical-Logistics AI Agent Suite (Claude Code Sprint)
�
�This suite is specced around a large enterprise (for the case study), but
the real first clients are individual clinics and small businesses. Build
so that scaling down is a config change, never a rewrite.
Rules for Claude Code to keep this portable:
P1 is a standalone product ("AI Front Desk"). It must be fully deployable on its
own — no dependency on agents P2P8. Build it first and self-contained.
Enterprise data sources are OPTIONAL modules. The ERP, stock, and
delivery-tracking adapters must be plug-in enhancements — P1 must run
completely without any of them (comms + knowledge base + ticketing +
escalation only).
No hardcoded business values. Keep all volumes, thresholds, and rules in
config, so a small clinic's smaller numbers are just different config.
Content is data-driven. Knowledge base, language set, and escalation rules
live in editable data Airtable/config), never baked into code — so a new client
is a content swap, not a code change.
📋 Copy-paste kickoff prompt (attach this doc + paste
this)
📋Attach this page (as 
SPEC.md 
) to Claude Code, then paste the prompt
below to start the sprint.
You are building the Raynix Medical-Logistics AI Agent Suite.
The attached SPEC.md is your COMPLETE specification. Read all of it before writing any co
de.
RULES OF ENGAGEMENT:
1. Build in strict priority order. Start with Step 0 (shared foundation), then Priority 1 
ONLY.
2. Do NOT begin any agent past Priority 1 until I explicitly type "green light P2" (P3, e
tc.). Never work ahead.
3. Mock-first: every external connection uses the MODE=mock adapter pattern. The entire f
low must run on synthetic data with zero live credentials.
4
Raynix Build Queue — Medical-Logistics AI Agent Suite (Claude Code Sprint)
4. Work in this loop for each unit: build -> run in MODE=mock -> verify end-to-end -> com
mit -> STOP and report.
5. Definition of done per unit: runs green in MODE=mock via its npm run demo script; real 
working logic (no stub-only functions); ships synthetic fixtures; has a short README; eve
ry live connection point marked with a TODO(LIVE) comment plus the exact .env key.
6. Do not invent any business rule, threshold, or policy that is not in SPEC.md. Ask me f
irst.
FIRST TASK - Step 0 (shared foundation):
Build the monorepo structure and all shared adapters (whatsapp, email, llm, store, notifi
er, erp) in mock mode, plus config/env.example and lib/language and lib/logger. Add a scr
ipt "npm run demo:foundation" that proves each adapter works in mock mode. Then STOP and 
report what you built and how to run it.
After I review, I will type "green light P1" to have you build Priority 1 (Complaint & De
livery Desk + KPI dashboard) to the definition of done, then stop again.
Begin with Step 0 now.
🧩 Step 0 — Build the shared foundation FIRST
All eight agents reuse the same core. Build this once; every agent imports it. Do
this before anything else in the sprint.
Monorepo structure
/raynix-medlog-suite
/shared
/adapters
whatsapp.ts      # live + mock
email.ts         # live + mock
llm.ts           # Claude wrapper
store.ts         # Airtable/Postgres
notifier.ts      # escalation (WhatsApp/Slack/email)
erp.ts           # ERP/WMS read adapter (live + mock)
/config
env.example
/prompts            # shared system prompts
/lib
language.ts       # AR/EN detection
5
Raynix Build Queue — Medical-Logistics AI Agent Suite (Claude Code Sprint)
logger.ts         # KPI event logger
/agents
/01-complaint-delivery-desk
/02-invoice-matching
/03-report-builder
/04-driver-checkin
/05-stockout-warning
/06-live-status
/07-preaudit-prep
/08-recall-tracker
/dashboard            # KPI dashboard (rides on agent 01)
The adapter pattern (the heart of plug-and-play)
// shared/adapters/whatsapp.ts
const MODE = process.env.MODE ?? "mock"
export async function sendMessage(to: string, body: string) {
if (MODE === "mock") {
console.log(`[MOCK WhatsApp] -> ${to}: ${body}`)
return { id: "mock-" + Date.now(), status: "sent" }
}
// LIVE: 360dialog / Twilio WhatsApp Business API
return liveWhatsAppSend(to, body)
}
export async function receiveMessages() {
if (MODE === "mock") return loadFixture("whatsapp_inbound.j
son")
return liveWhatsAppPoll()
}
Every adapter follows this shape: mock branch returns synthetic fixtures; live
branch calls the real API. Claude Code builds both branches; you only ever touch
the live credentials.
6
Raynix Build Queue — Medical-Logistics AI Agent Suite (Claude Code Sprint)
env.example
 (the entire "connect later" checklist)
MODE=mock                    # mock | live
# LLM
CLAUDE_API_KEY=
# WhatsApp (360dialog or Twilio)
WHATSAPP_PROVIDER=360dialog
WHATSAPP_API_KEY=
WHATSAPP_PHONE_ID=
# Email
EMAIL_IMAP_HOST=
EMAIL_SMTP_HOST=
EMAIL_USER=
EMAIL_PASS=
# Data store
AIRTABLE_API_KEY=
AIRTABLE_BASE_ID=
# ERP / WMS (read-only export or API)
ERP_BASE_URL=
ERP_API_KEY=
# Escalation targets
MANAGER_WHATSAPP=
MANAGER_EMAIL=
💡Recommended stack: n8n (self-hosted, code-node friendly) or plain
TypeScript workers for orchestration · Claude API for reasoning ·
Airtable for the MVP data store (swap to Postgres at scale) · Softr or
Retool for dashboards. All chosen for speed-to-plug-in.
7
Raynix Build Queue — Medical-Logistics AI Agent Suite (Claude Code Sprint)
�
� Priority 1 — Complaint & Delivery Desk + KPI
Dashboard
The flagship. Leadership score 9/10 · Data need: LOW (comms layer) · Build:
Medium · Buildable fully now.
Kills: 5 complaints/day, 5 10 "where's my order?"/day, 4 after-hours msgs/day;
frees a 4-person / 250k SAR-yr desk.
Flow
Data model (Airtable)
Inbound msg 
(WhatsApp/email)
Detect language (AR/EN)
Claude: classify intent
Type?
FAQ / status
Answer from knowledge 
base
Complaint
Categorize + open ticket + 
acknowledge
Claude: severity check
Critical
Escalate to manager w/ 
summary
Routine
Auto follow-up until 
resolved
Log KPI event
KPI dashboard
8
Raynix Build Queue — Medical-Logistics AI Agent Suite (Claude Code Sprint)
Tickets:
    id, channel, contact, language, category(late|wro
ng_item|short_excess|other),
severity(critical|routine), status(open|escalated
|resolved),
message, created_at, resolved_at, response_time_s
ec
Contacts:
   id, name, outlet, phone, email, language_pref
KB_Articles:id, question, answer_en, answer_ar, tags
Escalations:id, ticket_id, reason, summary, notified_at, ack_
at
KPI_Events: id, ticket_id, event_type, value, timestamp
Core prompts
[INTENT CLASSIFIER]
You are the triage brain for a medical-logistics customer des
k.
Classify the message into exactly one: FAQ_STATUS | COMPLAINT 
| OTHER.
If COMPLAINT, also return category: late_delivery | wrong_ite
m | short_excess | other.
Return strict JSON: {"intent":"...","category":"...","languag
e":"ar|en"}.
Message: """message"""
[RESPONDER]
You are a professional, warm bilingual support agent for a me
dical-supply
distributor. Reply in the customer's language (language).
Use ONLY the knowledge base facts provided; never invent poli
cy.
If a complaint, acknowledge empathetically and confirm a tick
et is open.
9
Raynix Build Queue — Medical-Logistics AI Agent Suite (Claude Code Sprint)
Knowledge base: kb_snippets
Customer message: """message"""
[SEVERITY CLASSIFIER]
Decide if this case is CRITICAL (surgery/patient impact, safe
ty, repeated
failure, VIP outlet, regulatory) or ROUTINE.
Return JSON: {"severity":"critical|routine","reason":"..."}.
Case: """ticket"""
🔌 Connection points left (plug-and-play)
WhatsApp Business API key + phone ID · email IMAP/SMTP creds
Claude API key · Airtable base ID
Manager escalation number/email
Real KB content (policies, hours, order process)
✅ Done-for-now = full loop runs in mock mode on synthetic
messages; dashboard renders KPIs.
🥈 Priority 2 — Invoice-Matching Agent
Score 9/10 · Data need: HIGH ERP · Build: High. The biggest ROI number:
1,000 hrs/month.
Flow
Ingest invoices PDF/CSV 
→
 Claude/OCR parse 
→
 normalize 
→
 3-way match
(invoice 
↔
 PO 
↔
 GRN 
→
 flag discrepancies (price / qty / missing doc) 
→
 auto
clear clean matches, route exceptions to a human queue 
→
 log.
Data model
Invoices:
    id, supplier, po_ref, line_items[], total, curre
ncy, doc_url, parsed_at
10
Raynix Build Queue — Medical-Logistics AI Agent Suite (Claude Code Sprint)
POs:
GRNs:
         id,
        id,
 supplier, line_items[], total, status
 po_ref, received_items[], received_at
MatchResults:id, invoice_id, match_status(clean|price_var|qty
_var|missing_grn|missing_po), variance
Exceptions:  id, invoice_id, reason, assigned_to, resolved
Core prompt
[INVOICE PARSER]
Extract structured line items from this invoice document.
Return JSON: {"supplier":"","po_ref":"","currency":"SAR",
"line_items":[{"sku":"","desc":"","qty":0,"unit_price":0,"lin
e_total":0}],"total":0}.
Flag anything ambiguous in a "notes" field. Document: """doc_
text"""
Matching logic is deterministic code (compare qty/price within tolerance); Claude
handles only parsing + exception summaries.
🔌 Connection points left
ERP/PO/GRN export access API or scheduled folder drop) · OCR (or Claude
vision) · store.
✅ Done-for-now = runs on synthetic invoice/PO/GRN CSVs;
produces a match report + exception queue.
🥉 Priority 3 — Report-Builder Agent
Score 10/10 · Data need: HIGH · Build: Med-High. Kills: 45 daily reports 20 min)
+ 10-hr month-end × 5 staff.
Flow
Cron trigger 
→
 pull dataset ERP export / Sheet) 
→
 Claude composes narrative +
tables against a template 
→
 render PDF / Google Sheet) 
→
 distribute (email /
WhatsApp).
11
Raynix Build Queue — Medical-Logistics AI Agent Suite (Claude Code Sprint)
Data model
ReportTemplates: id, name, schedule(daily|monthly), sections
[], recipients[]
ReportRuns:
      id,
tatus
 template_id, generated_at, output_url, s
🔌 Connection points left
Data source ERP export or Sheets API · email/WhatsApp for delivery.
✅ Done-for-now = generates a formatted daily + month-end
report from synthetic data on schedule.
Priority 4 — Driver Check-in & Delay Agent
Score 10/10 · Data need: MED · Build: Medium. Kills: 40 driver-status calls/day;
part of a 5-person / 360k SAR-yr desk.
Flow
Scheduled WhatsApp check-ins to drivers ("status of trip #?") 
→
 parse reply 
→
update delivery board 
→
 detect delay vs ETA 
→
 alert coordinator + auto-notify
affected outlet.
Data model
Drivers:  id, name, phone, active_trips[]
Trips:
    id, driver_id, outlet, eta, status(en_route|delayed
|delivered), last_checkin
CheckIns: id, trip_id, raw_reply, parsed_status, at
🔌 Connection points left
WhatsApp · delivery schedule/dispatch source.
12
Raynix Build Queue — Medical-Logistics AI Agent Suite (Claude Code Sprint)
✅ Done-for-now = simulates check-in cycle on synthetic trips;
flags delays; drafts outlet notices.
Priority 5 — Stock-Out Early-Warning Agent
Score 10/10 · Data need: HIGH · Build: High. Kills risk: a critical zero 
≈
 100k
SAR/day of postponed procedures.
Flow
Pull inventory + consumption rate 
→
 compute days-of-cover 
→
 predict stock-out
date 
→
 classify criticality 
→
 alert procurement before zero.
Data model
Inventory:
   sku, desc, on_hand, reorder_point, is_critical
Consumption: sku, avg_daily_use, updated_at
Alerts:
      id,
nowledged
 sku, days_of_cover, severity, raised_at, ack
🔌 Connection points left
Live inventory + consumption feed ERP/WMS.
✅ Done-for-now = computes days-of-cover + fires tiered alerts
on synthetic inventory.
Priority 6 — Live Stock & Delivery Status Agent
Score 10/10 · Data need: HIGH · Build: Med-High. Extends Agent 1 with real
lookups.
Flow
Customer/status query (arrives via Agent 1 
→
 query live stock + delivery API 
→
format answer 
→
 return through the desk. Reuses Agent 1's comms + LLM layer.
🔌 Connection points left
13
Raynix Build Queue — Medical-Logistics AI Agent Suite (Claude Code Sprint)
ERP/WMS stock + delivery-tracking API.
✅ Done-for-now = answers status queries from a synthetic
stock/delivery API; drops into Agent 1 as a tool.
Priority 7 — Pre-Audit Prep Agent
Score 10/10 · Data need: MED · Build: Medium. Kills: 48 hrs prep × 12 SFDA
audits/yr.
Flow
Audit scheduled 
→
 pull required-document checklist SFDA template) 
→
 gather
matching docs from repository 
→
 verify completeness 
→
 compile audit pack 
→
flag gaps for humans.
Data model
AuditRequirements: id, audit_type, required_docs[]
DocIndex:
          id,
AuditPacks:
 doc_type, title, location, valid_until
        id,
 audit_id, compiled_url, gaps[], status
🔌 Connection points left
Document repository SharePoint/Drive) · audit calendar.
✅ Done-for-now = builds an audit pack + gap list from a
synthetic document repository.
Priority 8 — Recall & Acknowledgement Tracker
Score 10/10 · Data need: MED · Build: Medium. Kills risk: 15 recalls/month vs a
2472-hr deadline.
14
Raynix Build Queue — Medical-Logistics AI Agent Suite (Claude Code Sprint)
⚠Scope note from discovery: they already track acknowledgement
manually — so this agent's value is automating dispatch + deadline
escalation, not "tracking that didn't exist." Pitch it accordingly.
Flow
Recall notice in 
→
 identify affected outlets 
→
 dispatch notices WhatsApp/email)
→
track acknowledgement 
→
 auto-escalate non-acknowledgers before the
deadline.
Data model
Recalls:
Outlets:
         id,
         id,
 product, batch, deadline, severity
 name, contacts[]
Acknowledgements:id, recall_id, outlet_id, status(sent|ack|ov
erdue), ack_at
🔌 Connection points left
Outlet contact list · comms channel · recall-notice source.
✅ Done-for-now = dispatches + tracks acks + escalates overdue
on synthetic recalls.
🏁 The sprint plan (order of attack)
🔥Build the shared foundation Step 0) first — it unblocks all eight. Then
go in priority order. Each agent is "done" when it runs green in 
MODE=mock 
.
Step 0 — Shared foundation: adapters (all in mock), env.example, store,
logger, language, notifier
P1 — Complaint & Delivery Desk + KPI dashboard (the flagship demo)
P2 — Invoice-Matching Agent (biggest ROI story)
15
Raynix Build Queue — Medical-Logistics AI Agent Suite (Claude Code Sprint)
P3 — Report-Builder Agent
P4 — Driver Check-in & Delay Agent
P5 — Stock-Out Early-Warning Agent
P6 — Live Stock & Delivery Status Agent (plugs into P1
P7 — Pre-Audit Prep Agent
P8 — Recall & Acknowledgement Tracker
📦When you walk into a real client: clone the repo 
→
 fill their 
their KB/contacts 
→
 flip 
.env
 
→
 load
MODE=live 
. What was a multi-week build
becomes a deployment. That's the whole point.
16
Raynix Build Queue — Medical-Logistics AI Agent Suite (Claude Code Sprint)