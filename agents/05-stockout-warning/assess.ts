// Days-of-cover computation and severity tiers — a pure function of
// inventory + consumption, fully deterministic and unit-testable.
import type { ConsumptionRate, InventoryItem } from '../../shared/types/index';
import { stockoutConfig } from './config';
import type { AssessedItem, ItemSeverity } from './types';

const r1 = (n: number): number => Math.round(n * 10) / 10;

export function computeAssessment(
  inventory: InventoryItem[],
  consumption: ConsumptionRate[],
  now: Date
): AssessedItem[] {
  const useBySku = new Map(consumption.map((c) => [c.sku, c.avg_daily_use]));

  return inventory.map((item) => {
    const dailyUse = useBySku.get(item.sku);
    const belowReorder = item.on_hand < item.reorder_point;

    // No usable consumption rate -> we cannot predict; that is a data gap to
    // surface, never a reason to stay silent about a possibly-at-risk SKU.
    if (dailyUse === undefined || dailyUse <= 0) {
      return {
        sku: item.sku,
        desc: item.desc,
        on_hand: item.on_hand,
        reorder_point: item.reorder_point,
        is_critical: item.is_critical,
        avg_daily_use: dailyUse ?? 0,
        days_of_cover: null,
        stockout_date: null,
        below_reorder: belowReorder,
        severity: 'unknown',
      };
    }

    const rawDays = item.on_hand / dailyUse;
    const stockoutDate = new Date(now.getTime() + rawDays * 86_400_000).toISOString().slice(0, 10);
    return {
      sku: item.sku,
      desc: item.desc,
      on_hand: item.on_hand,
      reorder_point: item.reorder_point,
      is_critical: item.is_critical,
      avg_daily_use: dailyUse,
      days_of_cover: r1(rawDays),
      stockout_date: stockoutDate,
      below_reorder: belowReorder,
      severity: severityFor(rawDays, item.is_critical, belowReorder),
    };
  });
}

function severityFor(daysOfCover: number, isCritical: boolean, belowReorder: boolean): ItemSeverity {
  const t = stockoutConfig.thresholds;
  const red = isCritical ? t.criticalRedDays : t.redDays;
  const amber = isCritical ? t.criticalAmberDays : t.amberDays;
  if (daysOfCover <= red) return 'red';
  if (daysOfCover <= amber || belowReorder) return 'amber';
  return 'ok';
}
