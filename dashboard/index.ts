// KPI dashboard — rides on Agent 01. Reads the KPI event log + desk tables
// and renders a self-contained HTML dashboard (no external assets, light/dark
// aware) to data/dashboard.html. Run: npm run dashboard
import * as fs from 'node:fs';
import * as path from 'node:path';
import * as store from '../shared/adapters/store';
import { MODE } from '../shared/config/env';
import { readKpiEvents } from '../shared/lib/logger';
import { deskConfig } from '../agents/01-complaint-delivery-desk/config';
import type {
  ContactFields,
  EscalationFields,
  TicketFields,
  TicketStatus,
} from '../agents/01-complaint-delivery-desk/types';
import type { KpiEvent, StoreRecord } from '../shared/types/index';

const DEFAULT_OUTPUT = path.resolve(__dirname, '../data/dashboard.html');

export async function generateDashboard(outputPath = DEFAULT_OUTPUT): Promise<string> {
  const events = readKpiEvents();
  const tickets = await store.listRecords(deskConfig.tables.tickets);
  const escalations = await store.listRecords(deskConfig.tables.escalations);
  const contacts = await store.listRecords(deskConfig.tables.contacts);

  const html = renderHtml(events, tickets, escalations, contacts);
  fs.mkdirSync(path.dirname(outputPath), { recursive: true });
  fs.writeFileSync(outputPath, html, 'utf8');
  return outputPath;
}

// ─── Aggregation (deterministic, straight from the data model) ───────────────

function countEvents(events: KpiEvent[], type: string): number {
  return events.filter((e) => e.event_type === type).length;
}

function groupTickets(tickets: StoreRecord[], key: keyof TicketFields): Map<string, number> {
  const counts = new Map<string, number>();
  for (const t of tickets) {
    const value = String((t.fields as TicketFields)[key] ?? 'unknown');
    counts.set(value, (counts.get(value) ?? 0) + 1);
  }
  return new Map([...counts.entries()].sort((a, b) => b[1] - a[1]));
}

function avgResponseSec(tickets: StoreRecord[]): number | null {
  const values = tickets
    .map((t) => (t.fields as TicketFields).response_time_sec)
    .filter((v): v is number => typeof v === 'number');
  if (values.length === 0) return null;
  return values.reduce((a, b) => a + b, 0) / values.length;
}

function formatDuration(seconds: number | null): string {
  if (seconds === null) return '—';
  if (seconds < 90) return `${Math.round(seconds)}s`;
  if (seconds < 7200) return `${Math.round(seconds / 60)} min`;
  return `${(seconds / 3600).toFixed(1)} h`;
}

function escapeHtml(text: string): string {
  return text.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
}

// ─── Rendering ────────────────────────────────────────────────────────────────

function statTile(label: string, value: string, sub = ''): string {
  return `<div class="tile"><div class="tile-label">${label}</div><div class="tile-value">${value}</div>${
    sub ? `<div class="tile-sub">${sub}</div>` : ''
  }</div>`;
}

function barChart(title: string, counts: Map<string, number>): string {
  const max = Math.max(1, ...counts.values());
  const rows = [...counts.entries()]
    .map(([label, value]) => {
      const width = Math.max(2, Math.round((value / max) * 100));
      return `<div class="bar-row" title="${escapeHtml(label)}: ${value}">
        <span class="bar-label">${escapeHtml(label)}</span>
        <span class="bar-track"><span class="bar-fill" style="width:${width}%"></span></span>
        <span class="bar-value">${value}</span>
      </div>`;
    })
    .join('\n');
  return `<div class="card"><h2>${title}</h2>${rows || '<p class="empty">No data yet.</p>'}</div>`;
}

const STATUS_BADGE: Record<TicketStatus, { cls: string; icon: string }> = {
  open: { cls: 'warning', icon: '●' },
  escalated: { cls: 'critical', icon: '▲' },
  resolved: { cls: 'good', icon: '✓' },
};

function renderHtml(
  events: KpiEvent[],
  tickets: StoreRecord[],
  escalations: StoreRecord[],
  contacts: StoreRecord[]
): string {
  const outletById = new Map(contacts.map((c) => [c.id, (c.fields as ContactFields).outlet]));
  const openNow = tickets.filter((t) => (t.fields as TicketFields).status !== 'resolved').length;

  const tiles = [
    statTile('Messages received', String(countEvents(events, 'message_received'))),
    statTile('FAQ / status answered', String(countEvents(events, 'faq_answered'))),
    statTile('Live status answered', String(countEvents(events, 'status_answered_live')), 'via P6 lookups'),
    statTile('Tickets opened', String(countEvents(events, 'ticket_opened')), `${openNow} still open`),
    statTile('Escalations', String(countEvents(events, 'ticket_escalated'))),
    statTile('Follow-ups sent', String(countEvents(events, 'followup_sent'))),
    statTile('Resolved', String(countEvents(events, 'ticket_resolved'))),
    statTile('Avg first response', formatDuration(avgResponseSec(tickets))),
  ].join('\n');

  const ticketRows = tickets
    .map((t) => {
      const f = t.fields as TicketFields;
      const badge = STATUS_BADGE[f.status] ?? STATUS_BADGE.open;
      const outlet = outletById.get(f.contact_id) ?? f.contact;
      return `<tr>
        <td class="mono">${escapeHtml(t.id)}</td>
        <td>${escapeHtml(outlet)}</td>
        <td>${f.channel}</td>
        <td>${f.language}</td>
        <td>${f.category}</td>
        <td>${f.severity}</td>
        <td><span class="badge ${badge.cls}">${badge.icon} ${f.status}</span></td>
        <td class="num">${formatDuration(f.response_time_sec)}</td>
      </tr>`;
    })
    .join('\n');

  const escalationRows = escalations
    .map((e) => {
      const f = e.fields as EscalationFields;
      return `<tr>
        <td class="mono">${escapeHtml(f.ticket_id)}</td>
        <td>${escapeHtml(f.reason)}</td>
        <td>${escapeHtml(f.summary)}</td>
        <td class="num">${f.notified_at ? new Date(f.notified_at).toISOString().slice(0, 16).replace('T', ' ') : '—'}</td>
        <td class="num">${f.ack_at ? new Date(f.ack_at).toISOString().slice(0, 16).replace('T', ' ') : 'pending'}</td>
      </tr>`;
    })
    .join('\n');

  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>Raynix Desk — KPI Dashboard</title>
<style>
  :root {
    --page: #f9f9f7; --surface: #fcfcfb; --ink: #0b0b0b; --ink-2: #52514e;
    --muted: #898781; --grid: #e1e0d9; --border: rgba(11,11,11,0.10);
    --accent: #2a78d6;
    --good: #0ca30c; --warning: #b97a00; --critical: #d03b3b;
  }
  @media (prefers-color-scheme: dark) {
    :root {
      --page: #0d0d0d; --surface: #1a1a19; --ink: #ffffff; --ink-2: #c3c2b7;
      --muted: #898781; --grid: #2c2c2a; --border: rgba(255,255,255,0.10);
      --accent: #3987e5;
      --good: #0ca30c; --warning: #fab219; --critical: #d03b3b;
    }
  }
  * { box-sizing: border-box; }
  body {
    margin: 0; padding: 24px; background: var(--page); color: var(--ink);
    font-family: system-ui, -apple-system, "Segoe UI", sans-serif; font-size: 14px;
  }
  header { margin-bottom: 20px; }
  h1 { font-size: 20px; margin: 0 0 4px; }
  .meta { color: var(--muted); font-size: 12px; }
  h2 { font-size: 13px; font-weight: 600; color: var(--ink-2); margin: 0 0 12px; text-transform: uppercase; letter-spacing: 0.04em; }
  .tiles { display: grid; grid-template-columns: repeat(auto-fit, minmax(150px, 1fr)); gap: 12px; margin-bottom: 20px; }
  .tile { background: var(--surface); border: 1px solid var(--border); border-radius: 10px; padding: 14px 16px; }
  .tile-label { color: var(--muted); font-size: 12px; margin-bottom: 6px; }
  .tile-value { font-size: 28px; font-weight: 650; line-height: 1.1; }
  .tile-sub { color: var(--ink-2); font-size: 12px; margin-top: 4px; }
  .grid { display: grid; grid-template-columns: repeat(auto-fit, minmax(260px, 1fr)); gap: 12px; margin-bottom: 20px; }
  .card { background: var(--surface); border: 1px solid var(--border); border-radius: 10px; padding: 16px; }
  .bar-row { display: grid; grid-template-columns: 110px 1fr 32px; align-items: center; gap: 10px; margin-bottom: 8px; }
  .bar-row:hover .bar-fill { filter: brightness(1.15); }
  .bar-label { color: var(--ink-2); font-size: 12px; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
  .bar-track { background: transparent; border-left: 2px solid var(--grid); height: 14px; }
  .bar-fill { display: block; height: 100%; background: var(--accent); border-radius: 0 4px 4px 0; }
  .bar-value { color: var(--ink); font-variant-numeric: tabular-nums; font-size: 12px; text-align: right; }
  .empty { color: var(--muted); }
  .tablewrap { overflow-x: auto; }
  table { border-collapse: collapse; width: 100%; background: var(--surface); border: 1px solid var(--border); border-radius: 10px; }
  th { text-align: left; color: var(--muted); font-size: 11px; text-transform: uppercase; letter-spacing: 0.04em; font-weight: 600; }
  th, td { padding: 8px 12px; border-bottom: 1px solid var(--grid); }
  tr:last-child td { border-bottom: none; }
  tr:hover td { background: color-mix(in srgb, var(--accent) 6%, transparent); }
  .mono { font-family: ui-monospace, Consolas, monospace; font-size: 12px; }
  .num { font-variant-numeric: tabular-nums; }
  .badge { font-size: 12px; font-weight: 600; }
  .badge.good { color: var(--good); }
  .badge.warning { color: var(--warning); }
  .badge.critical { color: var(--critical); }
  section { margin-bottom: 20px; }
</style>
</head>
<body>
<header>
  <h1>Raynix Complaint &amp; Delivery Desk — KPI Dashboard</h1>
  <div class="meta">MODE=${MODE} · generated ${new Date().toISOString().slice(0, 19).replace('T', ' ')} UTC · ${events.length} KPI events</div>
</header>

<section class="tiles">
${tiles}
</section>

<section class="grid">
${barChart('Tickets by category', groupTickets(tickets, 'category'))}
${barChart('Tickets by language', groupTickets(tickets, 'language'))}
${barChart('Tickets by channel', groupTickets(tickets, 'channel'))}
${barChart('Tickets by status', groupTickets(tickets, 'status'))}
</section>

<section>
  <h2>Escalations</h2>
  <div class="tablewrap">
  <table>
    <thead><tr><th>Ticket</th><th>Reason</th><th>Summary</th><th>Notified</th><th>Manager ack</th></tr></thead>
    <tbody>${escalationRows || '<tr><td colspan="5" class="empty">None</td></tr>'}</tbody>
  </table>
  </div>
</section>

<section>
  <h2>Tickets</h2>
  <div class="tablewrap">
  <table>
    <thead><tr><th>ID</th><th>Outlet</th><th>Channel</th><th>Lang</th><th>Category</th><th>Severity</th><th>Status</th><th>First response</th></tr></thead>
    <tbody>${ticketRows || '<tr><td colspan="8" class="empty">No tickets — run npm run demo:desk first.</td></tr>'}</tbody>
  </table>
  </div>
</section>
</body>
</html>`;
}

if (require.main === module) {
  generateDashboard()
    .then((p) => console.log(`Dashboard written to ${p} — open it in a browser.`))
    .catch((err) => {
      console.error('Dashboard generation failed:', err);
      process.exit(1);
    });
}
