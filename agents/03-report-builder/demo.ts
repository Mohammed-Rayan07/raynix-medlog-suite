// P3 demo — scheduled report generation end to end in MODE=mock: a normal
// day (daily report only), a cron re-fire (dedupe), and a month-end day
// (daily + monthly), with rendered HTML and mock distribution.
// Run with: npm run demo:reports
import * as fs from 'node:fs';
import { MODE } from '../../shared/config/env';
import * as store from '../../shared/adapters/store';
import { clearKpiEvents, readKpiEvents } from '../../shared/lib/logger';
import { reportConfig } from './config';
import { registerReportMockLlm, runDueReports } from './index';
import { isMonthEnd } from './schedule';
import type { ReportRunFields } from './types';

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
  console.log('Raynix MedLog Suite — P3 Report-Builder demo');
  console.log(`MODE=${MODE}`);
  if (MODE !== 'mock') {
    console.error('This demo is meant to run in MODE=mock (set MODE=mock in .env).');
    process.exit(1);
  }

  await store.resetTable(reportConfig.tables.reportRuns);
  await store.resetTable('KPI_Events');
  clearKpiEvents();
  registerReportMockLlm();

  section('1. Normal day (2026-07-12): only the daily report is due');
  const day = new Date('2026-07-12T05:00:00Z');
  check('2026-07-12 is not month-end', !isMonthEnd(day));
  const dayRuns = await runDueReports(day);
  check('Exactly 1 report ran (daily-ops)', dayRuns.length === 1 && dayRuns[0]?.templateId === 'daily-ops');
  check('Report distributed to both recipients', dayRuns[0]?.status === 'sent' && dayRuns[0].deliveredTo === 2);
  const dailyHtml = dayRuns[0]?.outputPath && fs.existsSync(dayRuns[0].outputPath) ? fs.readFileSync(dayRuns[0].outputPath, 'utf8') : '';
  check('Daily HTML rendered with all 3 sections', dailyHtml.includes('Delivery status') && dailyHtml.includes('Stock position') && dailyHtml.includes('Open purchase orders'));
  check('Tables carry the synthetic ERP numbers', dailyHtml.includes('TRIP-302') && dailyHtml.includes('SKU-GZE-10') && dailyHtml.includes('PO-5524'));
  check('Narrative composed against the facts', dailyHtml.includes('Sunrise Pharmacy running behind'));
  console.log(`     Daily report: ${dayRuns[0]?.outputPath}`);

  section('2. Cron re-fire on the same date is deduped');
  const rerun = await runDueReports(day);
  check('Duplicate run skipped', rerun.length === 1 && rerun[0]?.status === 'skipped_duplicate');

  section('3. Month-end (2026-07-31): daily + monthly both due');
  const monthEnd = new Date('2026-07-31T05:00:00Z');
  check('2026-07-31 is month-end', isMonthEnd(monthEnd));
  const eomRuns = await runDueReports(monthEnd);
  check('2 reports ran (daily + monthly)', eomRuns.length === 2 && eomRuns.every((r) => r.status === 'sent'));
  const monthly = eomRuns.find((r) => r.templateId === 'monthly-summary');
  const monthlyHtml = monthly?.outputPath && fs.existsSync(monthly.outputPath) ? fs.readFileSync(monthly.outputPath, 'utf8') : '';
  check('Month-end HTML rendered', monthlyHtml.includes('Month-End Summary Report') && monthlyHtml.includes('Procurement &amp; receiving summary'));
  check('Deterministic month figures present (19000 PO / 11850 received / 7150 outstanding)', monthlyHtml.includes('19000.00') && monthlyHtml.includes('11850.00') && monthlyHtml.includes('7150.00'));
  check('Section without canned narrative falls back safely', monthlyHtml.includes('Narrative unavailable — see the table below'));
  console.log(`     Month-end report: ${monthly?.outputPath}`);

  section('4. ReportRuns data model + KPI events');
  const runs = await store.listRecords(reportConfig.tables.reportRuns);
  const fields = runs.map((r) => r.fields as ReportRunFields);
  check('3 runs recorded', runs.length === 3);
  check('All runs status=sent with output_url + generated_at', fields.every((f) => f.status === 'sent' && f.output_url.length > 0 && f.generated_at.length > 0));
  const events = readKpiEvents();
  const count = (t: string) => events.filter((e) => e.event_type === t).length;
  check('report_generated x3', count('report_generated') === 3);
  check('report_sent x3', count('report_sent') === 3);

  console.log(`\n${'═'.repeat(64)}`);
  if (failed === 0) {
    console.log(`✅ ALL GREEN — ${passed} checks passed in MODE=${MODE}.`);
    console.log('   Open the report files above in a browser (print-ready for PDF).');
  } else {
    console.error(`❌ ${failed} check(s) failed, ${passed} passed.`);
  }
  process.exit(failed === 0 ? 0 : 1);
}

main().catch((err) => {
  console.error('Demo crashed:', err);
  process.exit(1);
});
