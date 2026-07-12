// P8 demo — recall dispatch + acknowledgement tracking + deadline escalation
// on synthetic recalls in MODE=mock, simulated across a 24h SFDA window:
// bilingual redundant dispatch, re-run dedupe, pre-deadline escalation of
// non-acknowledgers, overdue marking after the deadline, late acks, and the
// unknown-outlet data gap surfaced.
// Run with: npm run demo:recalls
import * as fs from 'node:fs';
import { MODE } from '../../shared/config/env';
import * as recallsFeed from '../../shared/adapters/recalls';
import * as store from '../../shared/adapters/store';
import { detectLanguage } from '../../shared/lib/language';
import { clearKpiEvents, readKpiEvents } from '../../shared/lib/logger';
import { recallConfig, recordAck, renderNotice, runRecallCycle } from './index';
import type { AckFields } from './types';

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
  console.log('Raynix MedLog Suite — P8 Recall & Acknowledgement Tracker demo');
  console.log(`MODE=${MODE}`);
  if (MODE !== 'mock') {
    console.error('This demo is meant to run in MODE=mock (set MODE=mock in .env).');
    process.exit(1);
  }

  const T = recallConfig.tables;
  for (const table of Object.values(T)) await store.resetTable(table);
  await store.resetTable('KPI_Events');
  clearKpiEvents();

  const acks = () => store.listRecords(T.acknowledgements);
  const notifications = () => readKpiEvents().filter((e) => e.event_type === 'escalation_notified');

  section('1. Recall notices in → dispatch to affected outlets (t=07-12 07:00)');
  const t0 = new Date('2026-07-12T07:00:00Z');
  const first = await runRecallCycle(t0);
  check('2 recalls ingested', first.recallsIngested === 2);
  check('4 notices dispatched (3 + 1 known outlets)', first.noticesDispatched === 4);
  check('Unknown outlet in the notice surfaced, not silent (OUT-004)', first.unknownOutletIds.length === 1 && first.unknownOutletIds[0] === 'OUT-004');
  const sent = (await acks()).map((a) => a.fields as AckFields);
  check('Acknowledgements table: 4 records, all status=sent', sent.length === 4 && sent.every((f) => f.status === 'sent' && f.ack_at === null));
  check('Redundant dispatch: multi-contact outlet reached on both channels', sent.find((f) => f.outlet_id === 'OUT-001')?.channels.length === 2);
  check('No escalations yet (deadline 23h away)', first.preDeadlineEscalations === 0 && notifications().length === 0);

  section('2. Bilingual, template-driven notice content');
  const notices = await recallsFeed.getRecallNotices();
  const critical = notices.find((n) => n.id === 'RCL-2026-101');
  const en = critical ? renderNotice(critical, 'en') : '';
  const ar = critical ? renderNotice(critical, 'ar') : '';
  check('English notice: URGENT + batch + confirm-by instruction', en.includes('URGENT') && en.includes('GZ-2206-B') && en.includes('CONFIRM RCL-2026-101'));
  check('Arabic notice carries the notice instructions in Arabic', ar.includes('استدعاء منتج') && ar.includes('عاجل') && detectLanguage(ar) === 'ar');

  section('3. Re-run does not re-dispatch (idempotent cycle)');
  const rerun = await runRecallCycle(t0);
  check('0 new dispatches, tables unchanged', rerun.noticesDispatched === 0 && rerun.recallsIngested === 0 && (await acks()).length === 4);

  section('4. Acknowledgements tracked as they arrive');
  await recordAck('RCL-2026-101', 'OUT-001', new Date('2026-07-12T09:00:00Z'));
  const acked = (await acks()).map((a) => a.fields as AckFields).find((f) => f.outlet_id === 'OUT-001');
  check('OUT-001 status=ack with ack_at', acked?.status === 'ack' && acked.ack_at === '2026-07-12T09:00:00.000Z');
  let unknownAckRejected = false;
  try {
    await recordAck('RCL-2026-101', 'OUT-005', t0);
  } catch {
    unknownAckRejected = true;
  }
  check('Ack for an outlet that was never notified is rejected', unknownAckRejected);

  section('5. Pre-deadline escalation of non-acknowledgers (t=07-13 02:00, 4h left)');
  const t2 = new Date('2026-07-13T02:00:00Z');
  const warned = await runRecallCycle(t2);
  check('Escalated once, inside the configured 6h window', warned.preDeadlineEscalations === 1 && notifications().length === 1);
  const warnMeta = notifications()[0]?.meta as { reason?: string; severity?: string } | undefined;
  check('Escalation names the recall, time left, and severity', String(warnMeta?.reason ?? '').includes('RCL-2026-101') && String(warnMeta?.reason ?? '').includes('4h') && warnMeta?.severity === 'critical');
  const rewarned = await runRecallCycle(t2);
  check('No repeat escalation on re-run', rewarned.preDeadlineEscalations === 0 && notifications().length === 1);
  check('Routine recall (deadline 07-15) untouched by the window', (await acks()).every((a) => (a.fields as AckFields).recall_id !== 'RCL-2026-102' || (a.fields as AckFields).status === 'sent'));

  section('6. Deadline passes → overdue + escalation (t=07-13 07:00)');
  await recordAck('RCL-2026-101', 'OUT-002', new Date('2026-07-13T03:00:00Z'));
  const t4 = new Date('2026-07-13T07:00:00Z');
  const overdue = await runRecallCycle(t4);
  check('The one silent outlet marked overdue', overdue.markedOverdue === 1);
  const out3 = (await acks()).map((a) => a.fields as AckFields).find((f) => f.outlet_id === 'OUT-003');
  check('OUT-003 status=overdue', out3?.status === 'overdue');
  check('Overdue escalation fired once', notifications().length === 2 && String((notifications()[1]?.meta as { reason?: string })?.reason ?? '').includes('DEADLINE PASSED'));
  const reoverdue = await runRecallCycle(t4);
  check('Re-run past deadline: no re-mark, no re-escalate', reoverdue.markedOverdue === 0 && notifications().length === 2);

  section('7. Late ack still recorded; tracker board reflects everything');
  await recordAck('RCL-2026-101', 'OUT-003', new Date('2026-07-13T08:00:00Z'));
  const final = await runRecallCycle(new Date('2026-07-13T09:00:00Z'));
  const md = fs.readFileSync(final.trackerPath, 'utf8');
  check('Late acknowledgement recorded (status=ack, timestamped after deadline)', (await acks()).map((a) => a.fields as AckFields).find((f) => f.outlet_id === 'OUT-003')?.status === 'ack');
  check('Tracker board lists both recalls with per-outlet status', md.includes('## RCL-2026-101') && md.includes('## RCL-2026-102') && md.includes('✅ ack'));
  check('Routine recall still awaiting acknowledgement on the board', md.includes('🟠 sent'));
  console.log(`     Tracker: ${final.trackerPath}`);

  section('8. KPI events');
  const events = readKpiEvents();
  const count = (t: string) => events.filter((e) => e.event_type === t).length;
  check('recall_ingested x2, recall_dispatched x4', count('recall_ingested') === 2 && count('recall_dispatched') === 4);
  check('recall_ack_recorded x3 (incl. the late one)', count('recall_ack_recorded') === 3);
  check('recall_predeadline_escalated x1, recall_marked_overdue x1', count('recall_predeadline_escalated') === 1 && count('recall_marked_overdue') === 1);
  check('recall_outlet_unknown surfaced on every cycle (x7)', count('recall_outlet_unknown') === 7, `${count('recall_outlet_unknown')}`);
  check('recall_cycle_run x7', count('recall_cycle_run') === 7);

  console.log(`\n${'═'.repeat(64)}`);
  if (failed === 0) {
    console.log(`✅ ALL GREEN — ${passed} checks passed in MODE=${MODE}.`);
    console.log('   Open the tracker file above to see the acknowledgement board.');
  } else {
    console.error(`❌ ${failed} check(s) failed, ${passed} passed.`);
  }
  process.exit(failed === 0 ? 0 : 1);
}

main().catch((err) => {
  console.error('Demo crashed:', err);
  process.exit(1);
});
