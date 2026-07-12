// P6 demo — live stock & delivery status answers through the P1 desk, end to
// end in MODE=mock: the desk runs safely without the tool, then the tool is
// registered and answers delivery (by trip ref + by outlet) and stock queries
// bilingually from the synthetic ERP, declines anything unresolvable, and
// logs KPIs onto the shared dashboard.
// Run with: npm run demo:livestatus
import * as fs from 'node:fs';
import { MODE } from '../../shared/config/env';
import * as llm from '../../shared/adapters/llm';
import * as store from '../../shared/adapters/store';
import { detectLanguage } from '../../shared/lib/language';
import { clearKpiEvents, readKpiEvents } from '../../shared/lib/logger';
import type { InboundMessage, Trip } from '../../shared/types/index';
import { generateDashboard } from '../../dashboard/index';
import { deskConfig, loadAgentFixture as loadDeskFixture } from '../01-complaint-delivery-desk/config';
import { processMessage, registerDeskMockLlm } from '../01-complaint-delivery-desk/index';
import type { ContactFields, ProcessOutcome } from '../01-complaint-delivery-desk/types';
import { formatDeterministicAnswer, liveStatusTool, registerLiveStatus } from './index';
import { loadAgentFixture } from './config';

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
  console.log('Raynix MedLog Suite — P6 Live Stock & Delivery Status demo');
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
  llm.registerMockResponses(loadAgentFixture<Record<string, string>>('llm_responses.json'));
  for (const contact of loadDeskFixture<ContactFields[]>('contacts.json')) {
    await store.createRecord(T.contacts, contact);
  }

  const inbound = loadAgentFixture<InboundMessage[]>('status_inbound.json');
  const byId = new Map(inbound.map((m) => [m.id, m]));
  const now = new Date('2026-07-12T09:30:00Z');
  const run = (id: string): Promise<ProcessOutcome> => {
    const msg = byId.get(id);
    if (!msg) throw new Error(`Fixture message ${id} not found`);
    return processMessage(msg, now);
  };

  section('1. P1 standalone: same query BEFORE the tool is registered');
  const before = await run('ls-msg-000');
  check('Desk still safe without P6: routed to a human, nothing lost', before.action === 'routed_to_team' && before.ticketId !== undefined, before.action);

  section('2. Tool registered: delivery status by trip reference (EN)');
  registerLiveStatus();
  const tripAnswer = await run('ls-msg-001');
  check('Answered from live data (status_answered)', tripAnswer.action === 'status_answered');
  check('Reply cites TRIP-302 and the delay', (tripAnswer.replyPreview ?? '').includes('TRIP-302') && (tripAnswer.replyPreview ?? '').includes('behind schedule'));
  check('Reply in English', tripAnswer.replyPreview !== undefined && detectLanguage(tripAnswer.replyPreview) === 'en');

  section('3. Delivery status by outlet, no reference quoted (AR)');
  const outletAnswer = await run('ls-msg-002');
  check('Outlet-matched trip answered live', outletAnswer.action === 'status_answered' && (outletAnswer.replyPreview ?? '').includes('TRIP-301'));
  check('Reply in Arabic', outletAnswer.replyPreview !== undefined && detectLanguage(outletAnswer.replyPreview) === 'ar');

  section('4. Stock availability, bilingual (email EN + WhatsApp AR)');
  const gauze = await run('ls-msg-003');
  check('Low-stock item answered honestly (gauze, 90 units)', gauze.action === 'status_answered' && (gauze.replyPreview ?? '').includes('limited stock') && (gauze.replyPreview ?? '').includes('90'));
  const gloves = await run('ls-msg-004');
  check('In-stock item answered in Arabic (gloves via "قفازات")', gloves.action === 'status_answered' && (gloves.replyPreview ?? '').includes('متوفرة'));
  check('Arabic detected on the stock reply', gloves.replyPreview !== undefined && detectLanguage(gloves.replyPreview) === 'ar');

  section('5. Combined delivery + stock query in one message');
  const combined = await run('ls-msg-006');
  check('One reply covers trip + stock', combined.action === 'status_answered' && (combined.replyPreview ?? '').includes('TRIP-301') && (combined.replyPreview ?? '').toLowerCase().includes('swabs'));
  const combinedKpi = readKpiEvents().find((e) => e.event_type === 'status_answered_live' && (e.meta as { message_id?: string } | undefined)?.message_id === 'ls-msg-006');
  const kinds = (combinedKpi?.meta as { kinds?: string[] } | undefined)?.kinds ?? [];
  check('KPI records both kinds (delivery + stock)', kinds.includes('delivery') && kinds.includes('stock'));

  section('6. Cautious paths: never guess what the systems cannot resolve');
  const unresolvable = await run('ls-msg-005');
  check('Order ref with no live API (SO-9999) falls back to the KB answer', unresolvable.action === 'faq_answered' && (unresolvable.replyPreview ?? '').includes('SO-9999'));
  const ghost: InboundMessage = {
    id: 'direct-001',
    channel: 'whatsapp',
    from: '+966500777888',
    name: 'City Care Clinic — Khobar',
    body: 'Where is TRIP-999?',
    received_at: now.toISOString(),
  };
  const ghostAnswer = await liveStatusTool.answer(ghost, 'City Care Clinic — Khobar', 'en');
  check('Unknown trip reference declined (tool returns null)', ghostAnswer === null);

  section('7. Deterministic fallback answer (LLM-down path, both languages)');
  const deliveredTrip: Trip = {
    id: 'TRIP-303',
    driver_id: 'DRV-09',
    driver_name: 'Yousef Harbi',
    outlet: 'City Care Clinic — Khobar',
    eta: '2026-07-12T07:00:00Z',
    status: 'delivered',
    last_checkin: '2026-07-12T06:55:00Z',
  };
  const enFallback = formatDeterministicAnswer([deliveredTrip], [], 'en');
  const arFallback = formatDeterministicAnswer([deliveredTrip], [], 'ar');
  check('English fallback reads from templates (delivered, no ETA)', enFallback.includes('delivered') && !enFallback.includes('expected arrival'));
  check('Arabic fallback reads from templates', arFallback.includes('تم تسليمها') && detectLanguage(arFallback) === 'ar');

  section('8. KPI events + dashboard (rides on Agent 01)');
  const events = readKpiEvents();
  const count = (t: string) => events.filter((e) => e.event_type === t).length;
  check('status_answered_live x5', count('status_answered_live') === 5, `${count('status_answered_live')}`);
  check('status_lookup_declined x2 (SO ref + unknown trip)', count('status_lookup_declined') === 2);
  check('faq_answered x1 (KB fallback) + routed_to_team x1 (pre-tool)', count('faq_answered') === 1 && count('routed_to_team') === 1);
  check('7 messages received in total', count('message_received') === 7);
  const dashboardPath = await generateDashboard();
  const html = fs.readFileSync(dashboardPath, 'utf8');
  check('Dashboard shows live-status answers', html.includes('Live status answered'));
  console.log(`     Dashboard: ${dashboardPath}`);

  console.log(`\n${'═'.repeat(64)}`);
  if (failed === 0) {
    console.log(`✅ ALL GREEN — ${passed} checks passed in MODE=${MODE}.`);
  } else {
    console.error(`❌ ${failed} check(s) failed, ${passed} passed.`);
  }
  process.exit(failed === 0 ? 0 : 1);
}

main().catch((err) => {
  console.error('Demo crashed:', err);
  process.exit(1);
});
