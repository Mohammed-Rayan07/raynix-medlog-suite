// Agent 08 — Recall & Acknowledgement Tracker: entry point. Recall notice in
// → identify affected outlets → dispatch bilingual notices (WhatsApp/email)
// → track acknowledgement → auto-escalate non-acknowledgers before the
// deadline, and mark + escalate overdue after it. Per the discovery scope
// note, the value is automated dispatch + deadline escalation; acks are
// recorded via the recordAck helper (webhook/desk in live).
import * as fs from 'node:fs';
import * as path from 'node:path';
import * as notifier from '../../shared/adapters/notifier';
import * as recalls from '../../shared/adapters/recalls';
import * as store from '../../shared/adapters/store';
import { MODE } from '../../shared/config/env';
import { logKpi } from '../../shared/lib/kpi';
import { error, info, warn } from '../../shared/lib/logger';
import { withFallback } from '../../shared/lib/retry';
import type { RecallNotice, StoreRecord } from '../../shared/types/index';
import { recallConfig, loadAgentFixture } from './config';
import { dispatchToOutlet } from './dispatch';
import type { AckFields, OutletRecord, RecallCycleReport, RecallFields } from './types';

export { recallConfig } from './config';
export { dispatchToOutlet, renderNotice } from './dispatch';

const T = recallConfig.tables;
const TRACKER_PATH = path.resolve(__dirname, '../../data/recall-tracker.md');

/** Outlet contact list is content: fixture in mock, Outlets table in live. */
export async function loadOutlets(): Promise<OutletRecord[]> {
  if (MODE === 'mock') {
    return loadAgentFixture<OutletRecord[]>('outlets.json');
  }
  // TODO(LIVE): the real outlet contact list lives in the Outlets table of the
  // data store (AIRTABLE_API_KEY, AIRTABLE_BASE_ID) — fill it during
  // onboarding; a new client is a content swap.
  const records = await store.listRecords(T.outlets);
  return records.map((r) => ({ id: r.id, ...(r.fields as Omit<OutletRecord, 'id'>) }));
}

export async function runRecallCycle(now = new Date()): Promise<RecallCycleReport> {
  // TODO(LIVE): recall notices arrive through the shared recalls adapter
  // (RECALL_FEED_URL, RECALL_FEED_API_KEY).
  const notices = await withFallback<RecallNotice[] | null>('recall.feed', () => recalls.getRecallNotices(), null);
  if (notices === null) {
    error('recall', 'Recall-notice source unreachable — aborting the cycle.');
    await logKpi('recall_cycle_aborted', { meta: { reason: 'feed_unreachable' } });
    return { recallsIngested: 0, noticesDispatched: 0, preDeadlineEscalations: 0, markedOverdue: 0, unknownOutletIds: [], trackerPath: '' };
  }
  const outlets = await loadOutlets();
  const outletById = new Map(outlets.map((o) => [o.id, o]));

  const report: RecallCycleReport = {
    recallsIngested: 0,
    noticesDispatched: 0,
    preDeadlineEscalations: 0,
    markedOverdue: 0,
    unknownOutletIds: [],
    trackerPath: TRACKER_PATH,
  };

  for (const notice of notices) {
    const recallRecord = await upsertRecall(notice, report);

    // Identify affected outlets; unknown ids are surfaced, never silent — an
    // outlet we cannot notify is exactly the risk this agent exists to kill.
    const affected: OutletRecord[] = [];
    for (const outletId of notice.affected_outlet_ids) {
      const outlet = outletById.get(outletId);
      if (!outlet) {
        warn('recall', `${notice.id}: outlet ${outletId} is not in the contact list — needs a human to fix the outlet data.`);
        await logKpi('recall_outlet_unknown', { meta: { recall_id: notice.id, outlet_id: outletId } });
        report.unknownOutletIds.push(outletId);
        continue;
      }
      affected.push(outlet);
    }

    // Dispatch once per recall × outlet (re-runs never re-spam; a total
    // dispatch failure leaves no record so the next cycle retries it).
    const acks = await store.listRecords(T.acknowledgements, (r) => r.fields['recall_id'] === notice.id);
    const alreadySent = new Set(acks.map((a) => (a.fields as AckFields).outlet_id));
    for (const outlet of affected) {
      if (alreadySent.has(outlet.id)) continue;
      const channels = await dispatchToOutlet(notice, outlet);
      if (channels.length === 0) {
        warn('recall', `${notice.id}: dispatch to ${outlet.id} failed on every channel — will retry next cycle.`);
        await logKpi('recall_dispatch_failed', { meta: { recall_id: notice.id, outlet_id: outlet.id } });
        continue;
      }
      const fields: AckFields = {
        recall_id: notice.id,
        outlet_id: outlet.id,
        outlet_name: outlet.name,
        status: 'sent',
        sent_at: now.toISOString(),
        ack_at: null,
        channels,
      };
      await store.createRecord(T.acknowledgements, fields);
      await logKpi('recall_dispatched', { meta: { recall_id: notice.id, outlet_id: outlet.id, channels } });
      report.noticesDispatched++;
    }

    await enforceDeadline(notice, recallRecord, now, report);
  }

  await logKpi('recall_cycle_run', { value: report.noticesDispatched, meta: { recalls: notices.length } });
  await writeTracker(notices, now);
  return report;
}

/** Record an outlet's acknowledgement (live: webhook / desk reply "CONFIRM RCL-…"). */
export async function recordAck(recallId: string, outletId: string, at: Date): Promise<StoreRecord> {
  const matches = await store.listRecords(
    T.acknowledgements,
    (r) => r.fields['recall_id'] === recallId && r.fields['outlet_id'] === outletId
  );
  const record = matches[0];
  if (!record) throw new Error(`No acknowledgement record for ${recallId} × ${outletId} — was the notice dispatched?`);
  const updated = await store.updateRecord(T.acknowledgements, record.id, { status: 'ack', ack_at: at.toISOString() });
  await logKpi('recall_ack_recorded', { meta: { recall_id: recallId, outlet_id: outletId } });
  info('recall', `${recallId}: ${outletId} acknowledged at ${at.toISOString()}.`);
  return updated;
}

/** One Recalls record per notice; escalation state survives re-runs. */
async function upsertRecall(notice: RecallNotice, report: RecallCycleReport): Promise<StoreRecord> {
  const existing = await store.listRecords(T.recalls, (r) => r.fields['recall_id'] === notice.id);
  const first = existing[0];
  if (first) {
    return store.updateRecord(T.recalls, first.id, {
      product: notice.product,
      batch: notice.batch,
      severity: notice.severity,
      deadline: notice.deadline,
      affected_outlet_ids: notice.affected_outlet_ids,
    });
  }
  const fields: RecallFields = {
    recall_id: notice.id,
    product: notice.product,
    batch: notice.batch,
    severity: notice.severity,
    deadline: notice.deadline,
    affected_outlet_ids: notice.affected_outlet_ids,
    pre_deadline_escalated_at: null,
    overdue_escalated_at: null,
  };
  const record = await store.createRecord(T.recalls, fields);
  await logKpi('recall_ingested', { meta: { recall_id: notice.id, severity: notice.severity, deadline: notice.deadline } });
  report.recallsIngested++;
  return record;
}

/** Pre-deadline escalation and overdue marking, each fired exactly once. */
async function enforceDeadline(
  notice: RecallNotice,
  recallRecord: StoreRecord,
  now: Date,
  report: RecallCycleReport
): Promise<void> {
  const state = recallRecord.fields as RecallFields;
  const deadlineMs = Date.parse(notice.deadline);
  const warnFromMs = deadlineMs - recallConfig.escalateBeforeHours * 3600 * 1000;
  const acks = await store.listRecords(T.acknowledgements, (r) => r.fields['recall_id'] === notice.id);
  const pending = acks.filter((a) => (a.fields as AckFields).status === 'sent');

  if (now.getTime() >= deadlineMs) {
    for (const ack of pending) {
      await store.updateRecord(T.acknowledgements, ack.id, { status: 'overdue' });
      await logKpi('recall_marked_overdue', { meta: { recall_id: notice.id, outlet_id: (ack.fields as AckFields).outlet_id } });
      report.markedOverdue++;
    }
    const overdueNames = acks
      .filter((a) => (a.fields as AckFields).status !== 'ack')
      .map((a) => (a.fields as AckFields).outlet_name);
    if (overdueNames.length > 0 && state.overdue_escalated_at === null) {
      await notifier.notifyManager({
        reason: `Recall ${notice.id} DEADLINE PASSED (${fmt(notice.deadline)}) — ${overdueNames.length} outlet(s) never acknowledged`,
        summary: `${notice.product}, batch ${notice.batch}. Overdue: ${overdueNames.join(', ')}.`,
        severity: notice.severity,
      });
      await store.updateRecord(T.recalls, recallRecord.id, { overdue_escalated_at: now.toISOString() });
    }
    return;
  }

  if (now.getTime() >= warnFromMs && pending.length > 0 && state.pre_deadline_escalated_at === null) {
    const hoursLeft = Math.round(((deadlineMs - now.getTime()) / 3600000) * 10) / 10;
    await notifier.notifyManager({
      reason: `Recall ${notice.id} deadline in ${hoursLeft}h — ${pending.length} outlet(s) not acknowledged yet`,
      summary: `${notice.product}, batch ${notice.batch}, deadline ${fmt(notice.deadline)}. Pending: ${pending
        .map((a) => (a.fields as AckFields).outlet_name)
        .join(', ')}.`,
      severity: notice.severity,
    });
    await logKpi('recall_predeadline_escalated', { value: pending.length, meta: { recall_id: notice.id } });
    await store.updateRecord(T.recalls, recallRecord.id, { pre_deadline_escalated_at: now.toISOString() });
    report.preDeadlineEscalations++;
  }
}

const fmt = (iso: string): string => `${iso.slice(0, 16).replace('T', ' ')} UTC`;

/** Render the acknowledgement board (per recall × outlet) to markdown. */
async function writeTracker(notices: RecallNotice[], now: Date): Promise<void> {
  const sections: string[] = [];
  for (const notice of notices) {
    const acks = await store.listRecords(T.acknowledgements, (r) => r.fields['recall_id'] === notice.id);
    const rows = acks
      .map((a) => {
        const f = a.fields as AckFields;
        const icon = f.status === 'ack' ? '✅' : f.status === 'overdue' ? '🔴' : '🟠';
        return `| ${f.outlet_id} | ${f.outlet_name} | ${icon} ${f.status} | ${fmt(f.sent_at)} | ${f.ack_at ? fmt(f.ack_at) : '—'} |`;
      })
      .join('\n');
    sections.push(`## ${notice.id} — ${notice.product} (batch ${notice.batch})

Severity **${notice.severity}** · acknowledgement deadline **${fmt(notice.deadline)}**

| Outlet | Name | Status | Notice sent | Acknowledged |
|---|---|---|---|---|
${rows || '| — | no notices dispatched yet | | | |'}`);
  }

  const md = `# Recall acknowledgement tracker

Generated ${now.toISOString()} · MODE=${MODE}

${sections.join('\n\n')}
`;
  fs.mkdirSync(path.dirname(TRACKER_PATH), { recursive: true });
  fs.writeFileSync(TRACKER_PATH, md, 'utf8');
}

// Operational entry: `tsx agents/08-recall-tracker/index.ts` (scheduled — the
// cycle is idempotent, so run it as often as the deadline granularity needs)
if (require.main === module) {
  runRecallCycle()
    .then((r) => {
      console.log(
        `Recall cycle done: ${r.recallsIngested} new recall(s), ${r.noticesDispatched} notice(s) dispatched, ${r.preDeadlineEscalations} pre-deadline escalation(s), ${r.markedOverdue} marked overdue.`
      );
    })
    .catch((err) => {
      console.error('Recall cycle failed:', err);
      process.exit(1);
    });
}
