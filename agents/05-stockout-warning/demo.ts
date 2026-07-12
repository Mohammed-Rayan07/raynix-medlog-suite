// P5 demo — days-of-cover computation + tiered alerts on synthetic inventory
// in MODE=mock: red/amber/ok tiers, a data gap, dedupe on re-run, escalation
// on worsening consumption, and procurement acknowledgment.
// Run with: npm run demo:stockout
import * as fs from 'node:fs';
import { MODE } from '../../shared/config/env';
import * as erp from '../../shared/adapters/erp';
import * as store from '../../shared/adapters/store';
import { clearKpiEvents, readKpiEvents } from '../../shared/lib/logger';
import { ackAlert, computeAssessment, raiseAlerts, runStockCheck, stockoutConfig } from './index';
import type { AlertFields } from './types';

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
  console.log('Raynix MedLog Suite — P5 Stock-Out Early-Warning demo');
  console.log(`MODE=${MODE}`);
  if (MODE !== 'mock') {
    console.error('This demo is meant to run in MODE=mock (set MODE=mock in .env).');
    process.exit(1);
  }

  await store.resetTable(stockoutConfig.tables.alerts);
  await store.resetTable('KPI_Events');
  clearKpiEvents();

  section('1. Days-of-cover + stock-out prediction (now = 2026-07-12 06:00Z)');
  const now = new Date('2026-07-12T06:00:00Z');
  const report = await runStockCheck(now);
  check('6 SKUs assessed', report.assessed.length === 6);
  const bySku = new Map(report.assessed.map((a) => [a.sku, a]));
  check('Gauze: 3.6 days of cover, stock-out 2026-07-15', bySku.get('SKU-GZE-10')?.days_of_cover === 3.6 && bySku.get('SKU-GZE-10')?.stockout_date === '2026-07-15');
  check('IV kits: 2.9 days of cover, stock-out 2026-07-15', bySku.get('SKU-IVK-01')?.days_of_cover === 2.9 && bySku.get('SKU-IVK-01')?.stockout_date === '2026-07-15');
  check('Alcohol swabs: 6.5 days of cover, stock-out 2026-07-18', bySku.get('SKU-ALC-70')?.days_of_cover === 6.5 && bySku.get('SKU-ALC-70')?.stockout_date === '2026-07-18');
  check('Gloves: 14 days, syringes: 20 days', bySku.get('SKU-GLV-M')?.days_of_cover === 14 && bySku.get('SKU-SYR-5')?.days_of_cover === 20);

  section('2. Tiered severity classification');
  check('2 red (critical items ≤5 days): gauze + IV kits', bySku.get('SKU-GZE-10')?.severity === 'red' && bySku.get('SKU-IVK-01')?.severity === 'red');
  check('1 amber (≤7 days): alcohol swabs', bySku.get('SKU-ALC-70')?.severity === 'amber');
  check('2 ok: gloves + syringes', bySku.get('SKU-GLV-M')?.severity === 'ok' && bySku.get('SKU-SYR-5')?.severity === 'ok');
  check('N95 masks: data gap surfaced (no usable consumption rate)', bySku.get('SKU-MSK-N95')?.severity === 'unknown' && report.dataGaps === 1);

  section('3. Alerts raised + procurement notified');
  check('3 alerts raised (2 red + 1 amber)', report.alertsRaised === 3);
  const alerts = await store.listRecords(stockoutConfig.tables.alerts);
  const alertFields = alerts.map((a) => a.fields as AlertFields);
  check('Alerts table matches the data model', alerts.length === 3 && alertFields.every((f) => f.raised_at.length > 0 && f.acknowledged === false && f.stockout_date.length === 10));
  const md = fs.existsSync(report.reportPath) ? fs.readFileSync(report.reportPath, 'utf8') : '';
  check('Stock report written', md.includes('SKU-GZE-10') && md.includes('unknown'));
  console.log(`     Report: ${report.reportPath}`);

  section('4. Re-run does not spam (dedupe on open alerts)');
  const rerun = await runStockCheck(now);
  check('0 new alerts on identical re-run', rerun.alertsRaised === 0);
  check('Alerts table still has 3', (await store.listRecords(stockoutConfig.tables.alerts)).length === 3);

  section('5. Worsening SKU escalates (amber -> red)');
  const inventory = await erp.getInventory();
  const consumption = await erp.getConsumption();
  const spiked = consumption.map((c) => (c.sku === 'SKU-ALC-70' ? { ...c, avg_daily_use: 120 } : c));
  const worse = computeAssessment(inventory, spiked, now);
  check('Swabs at 120/day: 2.2 days -> red', worse.find((a) => a.sku === 'SKU-ALC-70')?.severity === 'red');
  const escalated = await raiseAlerts(worse, now);
  check('Escalation raises exactly 1 new alert (others deduped)', escalated === 1);

  section('6. Procurement acknowledgment');
  const firstAlert = alerts[0];
  if (firstAlert) await ackAlert(firstAlert.id);
  const acked = firstAlert ? await store.getRecord(stockoutConfig.tables.alerts, firstAlert.id) : null;
  check('Alert acknowledged', (acked?.fields as AlertFields | undefined)?.acknowledged === true);

  section('7. KPI events');
  const events = readKpiEvents();
  const count = (t: string) => events.filter((e) => e.event_type === t).length;
  check('stock_alert_raised x4 (3 initial + 1 escalation)', count('stock_alert_raised') === 4);
  check('stock_data_gap x2 (one per run)', count('stock_data_gap') === 2);
  check('stockcheck_run x2', count('stockcheck_run') === 2);
  check('stock_alert_acked x1', count('stock_alert_acked') === 1);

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
