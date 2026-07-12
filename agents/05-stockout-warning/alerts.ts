// Tiered alerting to procurement. Dedupe: a SKU with an existing alert of the
// same-or-worse severity is not re-alerted (no daily spam); a worsening SKU
// (amber -> red) escalates with a new alert. Channel failures degrade
// gracefully and never block other alerts.
import * as email from '../../shared/adapters/email';
import * as store from '../../shared/adapters/store';
import * as whatsapp from '../../shared/adapters/whatsapp';
import { logKpi } from '../../shared/lib/kpi';
import { info } from '../../shared/lib/logger';
import { withFallback } from '../../shared/lib/retry';
import { stockoutConfig } from './config';
import type { AlertFields, AlertSeverity, AssessedItem } from './types';

const T = stockoutConfig.tables;
const RANK: Record<AlertSeverity, number> = { amber: 1, red: 2 };

/** Raise alerts for at-risk SKUs (deduped) and notify procurement. */
export async function raiseAlerts(assessed: AssessedItem[], now: Date): Promise<number> {
  const atRisk = assessed.filter(
    (a): a is AssessedItem & { severity: AlertSeverity; days_of_cover: number; stockout_date: string } =>
      (a.severity === 'red' || a.severity === 'amber') && a.days_of_cover !== null && a.stockout_date !== null
  );

  const existing = await store.listRecords(T.alerts);
  const worstBySku = new Map<string, number>();
  for (const record of existing) {
    const f = record.fields as AlertFields;
    worstBySku.set(f.sku, Math.max(worstBySku.get(f.sku) ?? 0, RANK[f.severity]));
  }

  const raised: AlertFields[] = [];
  for (const item of atRisk) {
    if ((worstBySku.get(item.sku) ?? 0) >= RANK[item.severity]) {
      info('stockout', `${item.sku} already has an open ${item.severity}-or-worse alert — not re-raising.`);
      continue;
    }
    const fields: AlertFields = {
      sku: item.sku,
      desc: item.desc,
      days_of_cover: item.days_of_cover,
      severity: item.severity,
      stockout_date: item.stockout_date,
      raised_at: now.toISOString(),
      acknowledged: false,
    };
    await store.createRecord(T.alerts, fields);
    await logKpi('stock_alert_raised', { value: item.days_of_cover, meta: { sku: item.sku, severity: item.severity } });
    await notifyProcurement(alertMessage(item));
    raised.push(fields);
  }

  if (raised.length > 0) {
    await notifyProcurement(digestMessage(raised, now));
  }
  return raised.length;
}

/** Procurement acknowledges an alert. */
export async function ackAlert(alertId: string): Promise<void> {
  await store.updateRecord(T.alerts, alertId, { acknowledged: true });
  const record = await store.getRecord(T.alerts, alertId);
  await logKpi('stock_alert_acked', { meta: { sku: (record?.fields as AlertFields | undefined)?.sku ?? '' } });
}

function alertMessage(item: AssessedItem & { severity: AlertSeverity; days_of_cover: number; stockout_date: string }): string {
  const icon = item.severity === 'red' ? '🔴' : '🟠';
  return [
    `${icon} STOCK-OUT WARNING (${item.severity.toUpperCase()})`,
    `${item.desc} (${item.sku})`,
    `Days of cover: ${item.days_of_cover} (${item.on_hand} on hand, ~${item.avg_daily_use}/day)`,
    `Predicted stock-out: ${item.stockout_date}`,
    `${item.is_critical ? 'CRITICAL item — ' : ''}${item.below_reorder ? 'below reorder point — ' : ''}procurement action required.`,
  ].join('\n');
}

function digestMessage(raised: AlertFields[], now: Date): string {
  const lines = raised.map(
    (a) => `• ${a.severity === 'red' ? '🔴' : '🟠'} ${a.sku} — ${a.days_of_cover} days of cover, stock-out ~${a.stockout_date}`
  );
  return `Stock-out early-warning digest (${now.toISOString().slice(0, 10)}): ${raised.length} alert(s)\n${lines.join('\n')}`;
}

async function notifyProcurement(text: string): Promise<void> {
  await withFallback(
    'stockout.notify.whatsapp',
    async () => {
      await whatsapp.sendMessage(stockoutConfig.procurement.whatsapp, text);
      return true;
    },
    false
  );
  await withFallback(
    'stockout.notify.email',
    async () => {
      await email.sendEmail({ to: stockoutConfig.procurement.email, subject: text.split('\n')[0] ?? 'Stock alert', body: text });
      return true;
    },
    false
  );
}
