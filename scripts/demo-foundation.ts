// Step 0 demo — proves every shared foundation piece works in MODE=mock.
// Run with: npm run demo:foundation
import { MODE } from '../shared/config/env';
import * as docs from '../shared/adapters/docs';
import * as email from '../shared/adapters/email';
import * as erp from '../shared/adapters/erp';
import * as llm from '../shared/adapters/llm';
import * as notifier from '../shared/adapters/notifier';
import * as recalls from '../shared/adapters/recalls';
import * as store from '../shared/adapters/store';
import * as whatsapp from '../shared/adapters/whatsapp';
import { detectLanguage } from '../shared/lib/language';
import { logKpiEvent, readKpiEvents } from '../shared/lib/logger';
import { withFallback, withRetry } from '../shared/lib/retry';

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
  console.log('Raynix MedLog Suite — Step 0 foundation demo');
  console.log(`MODE=${MODE}`);
  if (MODE !== 'mock') {
    console.error('This demo is meant to run in MODE=mock (set MODE=mock in .env).');
    process.exit(1);
  }

  section('1. Language detection (shared/lib/language)');
  check('Arabic detected', detectLanguage('وين طلبي؟ المفروض يوصل اليوم') === 'ar');
  check('English detected', detectLanguage('Where is my order? It was due this morning') === 'en');
  check('Mixed leans to dominant script', detectLanguage('الطلب رقم SO-1043 متأخر عن الموعد') === 'ar');

  section('2. KPI logger (shared/lib/logger)');
  const before = readKpiEvents().length;
  logKpiEvent('demo_foundation_run', { value: 1, meta: { mode: MODE } });
  const after = readKpiEvents();
  check('KPI event appended to data/kpi_events.jsonl', after.length === before + 1);
  check('KPI event round-trips', after[after.length - 1]?.event_type === 'demo_foundation_run');

  section('3. WhatsApp adapter (mock)');
  const waInbound = await whatsapp.receiveMessages();
  check('Inbound fixture messages received', waInbound.length === 4, `${waInbound.length} messages`);
  const firstWa = waInbound[0];
  check('Inbound includes Arabic content', waInbound.some((m) => detectLanguage(m.body) === 'ar'));
  check('Inbound includes English content', waInbound.some((m) => detectLanguage(m.body) === 'en'));
  const waSent = firstWa
    ? await whatsapp.sendMessage(firstWa.from, 'شكراً لتواصلكم — تم استلام رسالتكم وجاري التحقق من حالة الطلب SO-1043.')
    : undefined;
  check('Outbound WhatsApp send returns sent id', waSent?.status === 'sent' && waSent.id.startsWith('mock-wa-'));

  section('4. Email adapter (mock)');
  const emails = await email.receiveEmails();
  check('Inbound fixture emails received', emails.length === 2, `${emails.length} emails`);
  const emailSent = await email.sendEmail({
    to: 'procurement@alnoor-clinic.example.sa',
    subject: 'Re: Late delivery — PO-5521',
    body: 'We are checking PO-5521 with dispatch and will confirm a delivery slot today.',
  });
  check('Outbound email send returns sent id', emailSent.status === 'sent' && emailSent.id.startsWith('mock-em-'));

  section('5. LLM adapter (mock Claude wrapper)');
  const ping = await llm.complete({ prompt: 'ping', mockKey: 'ping' });
  check('Canned fixture response by mockKey', ping.includes('pong'));
  const intentJson = await llm.complete({
    prompt: 'Classify: "We received the wrong item in order SO-1038"',
    mockKey: 'intent_sample_complaint_en',
  });
  const parsedIntent = JSON.parse(intentJson) as { intent: string; category: string; language: string };
  check('Task-shaped JSON parses', parsedIntent.intent === 'COMPLAINT' && parsedIntent.category === 'wrong_item');
  const generic = await llm.complete({ prompt: 'Say hello' });
  check('Generic mock response without mockKey', generic.startsWith('[MOCK LLM]'));

  section('6. Store adapter (mock Airtable-shaped tables)');
  const created = await store.createRecord('Tickets', {
    channel: 'whatsapp',
    contact: '+966500333444',
    language: 'en',
    category: 'wrong_item',
    severity: 'routine',
    status: 'open',
    message: 'Wrong glove size in SO-1038',
  });
  check('createRecord returns id', created.id.length > 0, created.id);
  const listed = await store.listRecords('Tickets', (r) => r.id === created.id);
  check('listRecords finds the record', listed.length === 1);
  const updated = await store.updateRecord('Tickets', created.id, { status: 'resolved' });
  check('updateRecord merges fields', updated.fields['status'] === 'resolved' && updated.fields['category'] === 'wrong_item');
  const fetched = await store.getRecord('Tickets', created.id);
  check('getRecord round-trips', fetched?.fields['status'] === 'resolved');

  section('7. Notifier adapter (escalation to manager)');
  const notifyResults = await notifier.notifyManager({
    reason: 'Critical complaint — shortage affecting scheduled procedures',
    summary: 'مستوصف الشفاء: shipment short 2 boxes of sterile gauze (INV-2207). Clinic day on Sunday at risk.',
    severity: 'critical',
    ticket_id: created.id,
  });
  check('Escalation reaches at least one channel', notifyResults.some((r) => r.ok), notifyResults.map((r) => `${r.channel}:${r.ok ? 'ok' : 'failed'}`).join(', '));

  section('8. ERP read adapter (mock)');
  const [inventory, consumption, pos, grns, trips] = await Promise.all([
    erp.getInventory(),
    erp.getConsumption(),
    erp.getPurchaseOrders(),
    erp.getGoodsReceipts(),
    erp.getTrips(),
  ]);
  check('Inventory fixture loads', inventory.length === 6, `${inventory.length} SKUs`);
  check('Consumption covers every SKU', inventory.every((i) => consumption.some((c) => c.sku === i.sku)));
  check('POs fixture loads', pos.length === 4 && pos.every((p) => p.line_items.length > 0));
  check('GRNs fixture loads and every GRN references a PO', grns.length === 3 && grns.every((g) => pos.some((p) => p.id === g.po_ref)));
  check('Trips fixture loads', trips.length === 3 && trips.some((t) => t.status === 'delayed'));

  section('9. Docs + recalls read adapters (mock)');
  const [documents, audits, recallNotices] = await Promise.all([
    docs.listDocuments(),
    docs.getScheduledAudits(),
    recalls.getRecallNotices(),
  ]);
  check('Document index fixture loads', documents.length === 9 && documents.every((d) => d.doc_type.length > 0 && d.location.length > 0));
  check('Audit calendar fixture loads', audits.length === 3 && audits.every((a) => /^\d{4}-\d{2}-\d{2}$/.test(a.scheduled_for)));
  check('Recall notices fixture loads with bilingual instructions', recallNotices.length === 2 && recallNotices.every((r) => r.instructions.en.length > 0 && r.instructions.ar.length > 0));

  section('10. Resilience helpers (shared/lib/retry)');
  let attempts = 0;
  const retried = await withRetry(
    'demo.flaky',
    async () => {
      attempts++;
      if (attempts < 3) throw new Error('synthetic transient failure');
      return 'ok';
    },
    { retries: 3, baseDelayMs: 10 }
  );
  check('withRetry recovers from transient failures', retried === 'ok' && attempts === 3, `${attempts} attempts`);
  const fallback = await withFallback('demo.alwaysFails', async () => {
    throw new Error('synthetic hard failure');
  }, 'graceful-fallback');
  check('withFallback never throws', fallback === 'graceful-fallback');

  console.log(`\n${'═'.repeat(64)}`);
  if (failed === 0) {
    console.log(`✅ ALL GREEN — ${passed} checks passed in MODE=${MODE}. Foundation is ready.`);
  } else {
    console.error(`❌ ${failed} check(s) failed, ${passed} passed.`);
  }
  process.exit(failed === 0 ? 0 : 1);
}

main().catch((err) => {
  console.error('Demo crashed:', err);
  process.exit(1);
});
