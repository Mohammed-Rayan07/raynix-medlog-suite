// P1 demo — the full Complaint & Delivery Desk loop on synthetic messages,
// end to end in MODE=mock, then renders the KPI dashboard.
// Run with: npm run demo:desk
import { MODE } from '../../shared/config/env';
import * as store from '../../shared/adapters/store';
import { detectLanguage } from '../../shared/lib/language';
import { clearKpiEvents, readKpiEvents } from '../../shared/lib/logger';
import { generateDashboard } from '../../dashboard/index';
import { registerDeskMockLlm } from './desk';
import { deskConfig, loadAgentFixture } from './config';
import { runDeskCycle, processMessage } from './index';
import { ackEscalation, followUpOpenTickets, resolveTicket } from './tickets';
import type { ContactFields, EscalationFields, TicketFields } from './types';
import type { InboundMessage, StoreRecord } from '../../shared/types/index';
import * as fs from 'node:fs';

let passed = 0;
let failed = 0;

function check(name: string, condition: boolean, detail = ''): void {
  if (condition) {
    passed++;
    console.log(`  ✅ ${name}${detail ? ` — ${detail}` : ''}`);
  } else {
    failed++;
    console.error(`  ❌ ${name}${detail ? ` — ${detail}` : ''}`);
  }
}

function section(title: string): void {
  console.log(`\n── ${title} ${'─'.repeat(Math.max(0, 60 - title.length))}`);
}

async function main(): Promise<void> {
  console.log('Raynix MedLog Suite — P1 Complaint & Delivery Desk demo');
  console.log(`MODE=${MODE}`);
  if (MODE !== 'mock') {
    console.error('This demo is meant to run in MODE=mock (set MODE=mock in .env).');
    process.exit(1);
  }

  // Deterministic start: wipe desk tables + KPI log, seed contacts, canned LLM.
  const T = deskConfig.tables;
  for (const table of Object.values(T)) await store.resetTable(table);
  clearKpiEvents();
  registerDeskMockLlm();
  for (const contact of loadAgentFixture<ContactFields[]>('contacts.json')) {
    await store.createRecord(T.contacts, contact);
  }

  // Pinned to the fixture universe (inbound messages are dated 2026-07-12) so
  // follow-up timing is deterministic whatever the real date is.
  const now = new Date('2026-07-12T08:00:00Z');

  section('1. Full desk cycle on synthetic inbound (WhatsApp + email)');
  const report = await runDeskCycle(now);
  for (const o of report.outcomes) {
    console.log(`     ${o.messageId}: ${o.intent} -> ${o.action}${o.ticketId ? ` (${o.ticketId})` : ''}`);
  }
  check('6 synthetic messages processed', report.outcomes.length === 6);
  check('No message failed', report.outcomes.every((o) => o.action !== 'failed'));
  const faq = report.outcomes.filter((o) => o.action === 'faq_answered');
  check('3 FAQ/status queries answered from the KB', faq.length === 3, faq.map((o) => o.messageId).join(', '));
  const opened = report.outcomes.filter((o) => o.action === 'ticket_opened');
  const escalated = report.outcomes.filter((o) => o.action === 'ticket_escalated');
  check('2 routine complaint tickets opened', opened.length === 2);
  check('1 critical complaint escalated (late delivery w/ procedures at risk)', escalated.length === 1 && escalated[0]?.messageId === 'em-msg-001');
  check('No follow-ups due yet', report.followUpsSent === 0);

  section('2. Bilingual replies');
  const arMessages = ['wa-msg-001', 'wa-msg-003', 'em-msg-002'];
  const arReplies = report.outcomes.filter((o) => arMessages.includes(o.messageId));
  check('Arabic messages answered in Arabic', arReplies.every((o) => o.replyPreview !== undefined && detectLanguage(o.replyPreview) === 'ar'));
  const enReplies = report.outcomes.filter((o) => ['wa-msg-002', 'wa-msg-004', 'em-msg-001'].includes(o.messageId));
  check('English messages answered in English', enReplies.every((o) => o.replyPreview !== undefined && detectLanguage(o.replyPreview) === 'en'));

  section('3. Data model state (Tickets / Escalations)');
  const tickets = await store.listRecords(T.tickets);
  const byStatus = (s: string) => tickets.filter((t) => (t.fields as TicketFields).status === s);
  check('3 tickets in store', tickets.length === 3);
  check('Statuses: 2 open + 1 escalated', byStatus('open').length === 2 && byStatus('escalated').length === 1);
  check('Every ticket has response_time_sec (first response)', tickets.every((t) => typeof (t.fields as TicketFields).response_time_sec === 'number'));
  const escalations = await store.listRecords(T.escalations);
  const escalationFields = escalations[0]?.fields as EscalationFields | undefined;
  check('Escalation recorded with reason + summary', escalations.length === 1 && !!escalationFields?.reason && !!escalationFields?.summary);
  check('Escalation awaiting manager ack', escalationFields?.ack_at === null);

  section('4. Cautious paths: unknown intent + duplicate delivery');
  const oddMessage: InboundMessage = {
    id: 'wa-msg-099',
    channel: 'whatsapp',
    from: '+966500999000',
    name: 'Unknown Sender',
    body: '👍',
    received_at: now.toISOString(),
  };
  const oddOutcome = await processMessage(oddMessage, now);
  check('Unclassifiable message routed to a human (ticket opened, safe ack)', oddOutcome.action === 'routed_to_team' && oddOutcome.ticketId !== undefined);
  const duplicate = await processMessage(oddMessage, now);
  check('Redelivered message skipped (idempotent)', duplicate.action === 'skipped_duplicate');

  section('5. Auto follow-up until resolved (+26h simulated)');
  const later = new Date(now.getTime() + (deskConfig.followUpIntervalHours + 2) * 3600 * 1000);
  const followUps = await followUpOpenTickets(later);
  check('Follow-ups sent for all 3 open routine tickets', followUps === 3, `${followUps} sent`);
  const followUpsAgain = await followUpOpenTickets(later);
  check('No double follow-up within the interval', followUpsAgain === 0);

  section('6. Manager ack + resolution close the loop');
  const escalationId = escalations[0]?.id ?? '';
  await ackEscalation(escalationId, later);
  const ackedEscalation = await store.getRecord(T.escalations, escalationId);
  check('Manager ack recorded (ack_at set)', ((ackedEscalation?.fields as EscalationFields | undefined)?.ack_at ?? null) !== null);
  const routineTicket = opened[0];
  const resolved = routineTicket?.ticketId ? await resolveTicket(routineTicket.ticketId, later) : undefined;
  check('Routine ticket resolved with resolved_at', (resolved?.fields as TicketFields | undefined)?.status === 'resolved' && !!(resolved?.fields as TicketFields | undefined)?.resolved_at);

  section('7. KPI events + dashboard');
  const events = readKpiEvents();
  const eventTypes = new Set(events.map((e) => e.event_type));
  const expectedTypes = [
    'message_received',
    'faq_answered',
    'ticket_opened',
    'first_response_sent',
    'ticket_escalated',
    'escalation_notified',
    'escalation_acked',
    'followup_sent',
    'ticket_resolved',
    'routed_to_team',
  ];
  check('All KPI event types logged', expectedTypes.every((t) => eventTypes.has(t)), `${events.length} events`);
  const kpiTable: StoreRecord[] = await store.listRecords(T.kpiEvents);
  check('KPI_Events table mirrors the log', kpiTable.length > 0);
  const dashboardPath = await generateDashboard();
  const html = fs.readFileSync(dashboardPath, 'utf8');
  check('Dashboard HTML generated', html.includes('KPI Dashboard') && html.includes('Tickets by category') && html.length > 4000);
  console.log(`     Dashboard: ${dashboardPath}`);

  console.log(`\n${'═'.repeat(64)}`);
  if (failed === 0) {
    console.log(`✅ ALL GREEN — ${passed} checks passed in MODE=${MODE}.`);
    console.log('   Open the dashboard file above in a browser to see the KPIs.');
  } else {
    console.error(`❌ ${failed} check(s) failed, ${passed} passed.`);
  }
  process.exit(failed === 0 ? 0 : 1);
}

main().catch((err) => {
  console.error('Demo crashed:', err);
  process.exit(1);
});
