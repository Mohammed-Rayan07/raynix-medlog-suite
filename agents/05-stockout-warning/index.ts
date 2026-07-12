// Agent 05 — Stock-Out Early-Warning: entry point. Pull inventory +
// consumption → compute days-of-cover → predict stock-out dates → tiered
// alerts to procurement before zero. Pure deterministic math — no LLM (per
// the spec, the LLM is only for reasoning tasks; this is arithmetic).
import * as fs from 'node:fs';
import * as path from 'node:path';
import * as erp from '../../shared/adapters/erp';
import { MODE } from '../../shared/config/env';
import { logKpi } from '../../shared/lib/kpi';
import { error, info } from '../../shared/lib/logger';
import { withFallback } from '../../shared/lib/retry';
import { raiseAlerts } from './alerts';
import { computeAssessment } from './assess';
import { stockoutConfig } from './config';
import type { StockCheckReport } from './types';

export { computeAssessment } from './assess';
export { ackAlert, raiseAlerts } from './alerts';
export { stockoutConfig } from './config';

const REPORT_PATH = path.resolve(__dirname, '../../data/stockout-report.md');

export async function runStockCheck(now = new Date()): Promise<StockCheckReport> {
  // TODO(LIVE): the live inventory + consumption feed comes from the ERP/WMS
  // via the shared erp adapter (ERP_BASE_URL, ERP_API_KEY).
  const inventory = await withFallback('stockout.erp.inventory', () => erp.getInventory(), null);
  const consumption = await withFallback('stockout.erp.consumption', () => erp.getConsumption(), null);
  if (inventory === null || consumption === null) {
    error('stockout', 'ERP unreachable — aborting the stock check without raising alerts.');
    await logKpi('stockcheck_aborted', { meta: { reason: 'erp_unreachable' } });
    return { assessed: [], alertsRaised: 0, dataGaps: 0, reportPath: '' };
  }

  const assessed = computeAssessment(inventory, consumption, now);
  for (const item of assessed) {
    info(
      'stockout',
      `${item.sku}: ${item.days_of_cover ?? '?'} days of cover -> ${item.severity}${item.stockout_date ? ` (out ~${item.stockout_date})` : ''}`
    );
  }

  // Data gaps are surfaced, never silently skipped — an unpredictable
  // critical SKU is itself a risk.
  const gaps = assessed.filter((a) => a.severity === 'unknown');
  for (const gap of gaps) {
    await logKpi('stock_data_gap', { meta: { sku: gap.sku, reason: 'no usable consumption rate' } });
  }

  const alertsRaised = await raiseAlerts(assessed, now);
  await logKpi('stockcheck_run', { value: alertsRaised, meta: { skus: assessed.length, gaps: gaps.length } });

  writeReport(assessed, alertsRaised, now);
  return { assessed, alertsRaised, dataGaps: gaps.length, reportPath: REPORT_PATH };
}

function writeReport(assessed: StockCheckReport['assessed'], alertsRaised: number, now: Date): void {
  const rows = assessed
    .map(
      (a) =>
        `| ${a.sku} | ${a.desc} | ${a.on_hand} | ${a.avg_daily_use || '—'} | ${a.days_of_cover ?? '—'} | ${a.stockout_date ?? '—'} | ${a.is_critical ? 'yes' : 'no'} | ${a.severity} |`
    )
    .join('\n');
  const md = `# Stock-out early-warning report

Generated ${now.toISOString()} · MODE=${MODE} · ${alertsRaised} new alert(s)

| SKU | Description | On hand | Daily use | Days of cover | Stock-out | Critical | Severity |
|---|---|---|---|---|---|---|---|
${rows}

Tiers (config): red ≤ ${stockoutConfig.thresholds.redDays}/${stockoutConfig.thresholds.criticalRedDays} days, amber ≤ ${stockoutConfig.thresholds.amberDays}/${stockoutConfig.thresholds.criticalAmberDays} days (normal/critical items); below reorder point elevates to at least amber. "unknown" = no usable consumption rate (data gap).
`;
  fs.mkdirSync(path.dirname(REPORT_PATH), { recursive: true });
  fs.writeFileSync(REPORT_PATH, md, 'utf8');
}

// Operational entry: `tsx agents/05-stockout-warning/index.ts` (scheduled)
if (require.main === module) {
  runStockCheck()
    .then((r) => {
      console.log(`Stock check done: ${r.assessed.length} SKU(s), ${r.alertsRaised} alert(s), ${r.dataGaps} data gap(s).`);
    })
    .catch((err) => {
      console.error('Stock check failed:', err);
      process.exit(1);
    });
}
