// P7 demo — audit packs + gap lists from a synthetic document repository in
// MODE=mock: checklist matching, expiry vs the audit date, latest-certificate
// selection, human gap escalation with re-run dedupe, and the missing-template
// data gap surfaced.
// Run with: npm run demo:audit
import * as fs from 'node:fs';
import { MODE } from '../../shared/config/env';
import * as docs from '../../shared/adapters/docs';
import * as store from '../../shared/adapters/store';
import { clearKpiEvents, readKpiEvents } from '../../shared/lib/logger';
import type { ScheduledAudit } from '../../shared/types/index';
import { auditPrepConfig, compilePack, loadRequirements, runAuditPrep } from './index';
import type { AuditPackFields } from './types';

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
  console.log('Raynix MedLog Suite — P7 Pre-Audit Prep demo');
  console.log(`MODE=${MODE}`);
  if (MODE !== 'mock') {
    console.error('This demo is meant to run in MODE=mock (set MODE=mock in .env).');
    process.exit(1);
  }

  await store.resetTable(auditPrepConfig.tables.auditPacks);
  await store.resetTable('KPI_Events');
  clearKpiEvents();

  const now = new Date('2026-07-12T06:00:00Z');
  const T = auditPrepConfig.tables;

  section('1. Compile packs for the scheduled audits (now = 2026-07-12)');
  const report = await runAuditPrep(now);
  check('2 packs compiled from 3 calendar entries', report.packs.length === 2);
  check('Audit without a checklist template surfaced, not silent', report.skippedNoTemplate.length === 1 && report.skippedNoTemplate[0] === 'AUD-2026-003');

  section('2. SFDA GDP audit (AUD-2026-001): gaps found');
  const gdp = report.packs.find((p) => p.auditId === 'AUD-2026-001');
  check('Status gaps_flagged with exactly 2 gaps', gdp?.status === 'gaps_flagged' && gdp.gaps.length === 2);
  check('Missing doc flagged (staff_training_records)', gdp?.gaps.some((g) => g.doc_type === 'staff_training_records' && g.reason === 'missing') === true);
  check('Expired-by-audit-date doc flagged (pest control, 2026-08-01 < 2026-08-15)', gdp?.gaps.some((g) => g.doc_type === 'pest_control_records' && g.reason === 'expired') === true);
  const gdpMd = gdp ? fs.readFileSync(gdp.packPath, 'utf8') : '';
  check('Pack lists ready documents with repository locations', gdpMd.includes('sharepoint://compliance/licenses/warehouse-license-2026.pdf') && gdpMd.includes('4/6'));
  check('Latest valid certificate chosen (2026 batch, not the expired 2025)', gdpMd.includes('thermometers-2026.pdf') && !gdpMd.includes('thermometers-2025.pdf'));
  console.log(`     Pack: ${gdp?.packPath}`);

  section('3. Recall-readiness audit (AUD-2026-002): complete');
  const rcl = report.packs.find((p) => p.auditId === 'AUD-2026-002');
  const rclMd = rcl ? fs.readFileSync(rcl.packPath, 'utf8') : '';
  check('Status complete, 0 gaps', rcl?.status === 'complete' && rcl.gaps.length === 0);
  check('Pack marked COMPLETE with all 3 docs', rclMd.includes('COMPLETE') && rclMd.includes('3/3'));

  section('4. Gaps flagged to a human (once, not per run)');
  const notified = () => readKpiEvents().filter((e) => e.event_type === 'escalation_notified');
  check('Manager notified for the gapped audit only', notified().length === 1 && String((notified()[0]?.meta as { reason?: string })?.reason ?? '').includes('AUD-2026-001'));
  const rerun = await runAuditPrep(now);
  check('Re-run recompiles both packs (fresh data each run)', rerun.packs.length === 2);
  check('AuditPacks table still has 2 records (upsert, no duplicates)', (await store.listRecords(T.auditPacks)).length === 2);
  check('No repeat escalation while the gap list is unchanged', notified().length === 1);

  section('5. Changed gap list re-notifies (data model round-trip)');
  const packRecords = await store.listRecords(T.auditPacks, (r) => r.fields['audit_id'] === 'AUD-2026-001');
  const gdpRecord = packRecords[0];
  if (gdpRecord) {
    const oldGaps = (gdpRecord.fields as AuditPackFields).gaps;
    await store.updateRecord(T.auditPacks, gdpRecord.id, { gaps: oldGaps.slice(0, 1) });
  }
  await runAuditPrep(now);
  check('Escalation fires again when the recorded gaps differ', notified().length === 2);

  section('6. The pure math: fixes close the gaps, boundary dates count');
  const requirements = await loadRequirements();
  const gdpReq = requirements.find((r) => r.audit_type === 'SFDA_GDP');
  const audit: ScheduledAudit = { id: 'AUD-TEST', audit_type: 'SFDA_GDP', auditor: 'SFDA', scheduled_for: '2026-08-15' };
  const repo = await docs.listDocuments();
  const fixedRepo = [
    ...repo,
    { id: 'DOC-NEW-1', doc_type: 'staff_training_records', title: 'Staff GDP training records 2026', location: 'sharepoint://hr/training-2026.pdf', valid_until: null },
    { id: 'DOC-NEW-2', doc_type: 'pest_control_records', title: 'Pest-control service report Q3 2026', location: 'sharepoint://facilities/pest-control-q3-2026.pdf', valid_until: '2026-11-01' },
  ];
  const fixed = gdpReq ? compilePack(audit, gdpReq, fixedRepo) : null;
  check('Adding the two documents closes all gaps (6/6)', fixed !== null && fixed.gaps.length === 0 && fixed.matched.length === 6);
  const boundaryRepo = repo.map((d) => (d.id === 'DOC-003' ? { ...d, valid_until: '2026-08-15' } : d));
  const boundary = gdpReq ? compilePack(audit, gdpReq, boundaryRepo) : null;
  check('Document valid ON the audit day counts as valid', boundary !== null && !boundary.gaps.some((g) => g.doc_type === 'pest_control_records'));

  section('7. KPI events');
  const events = readKpiEvents();
  const count = (t: string) => events.filter((e) => e.event_type === t).length;
  check('audit_pack_compiled x6 (2 packs x 3 runs)', count('audit_pack_compiled') === 6, `${count('audit_pack_compiled')}`);
  check('audit_gap_flagged x4 (2 on first run + 2 on the changed re-run)', count('audit_gap_flagged') === 4);
  check('audit_requirements_missing x3 (surfaced every run)', count('audit_requirements_missing') === 3);

  console.log(`\n${'═'.repeat(64)}`);
  if (failed === 0) {
    console.log(`✅ ALL GREEN — ${passed} checks passed in MODE=${MODE}.`);
    console.log('   Open the audit pack files above to see the compiled checklists.');
  } else {
    console.error(`❌ ${failed} check(s) failed, ${passed} passed.`);
  }
  process.exit(failed === 0 ? 0 : 1);
}

main().catch((err) => {
  console.error('Demo crashed:', err);
  process.exit(1);
});
