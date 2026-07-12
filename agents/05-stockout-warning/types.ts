// Data shapes for the Stock-Out Early-Warning Agent, matching the P5 data
// model in docs/SPEC.md (Inventory, Consumption via the ERP adapter; Alerts).

export type AlertSeverity = 'red' | 'amber';
export type ItemSeverity = AlertSeverity | 'ok' | 'unknown';

/** One SKU's computed position (pure function of inventory + consumption). */
export interface AssessedItem {
  sku: string;
  desc: string;
  on_hand: number;
  reorder_point: number;
  is_critical: boolean;
  avg_daily_use: number;
  /** on_hand / avg_daily_use, 1 decimal; null when consumption data is unusable. */
  days_of_cover: number | null;
  /** Predicted date stock hits zero (YYYY-MM-DD); null when unpredictable. */
  stockout_date: string | null;
  below_reorder: boolean;
  severity: ItemSeverity;
}

export interface AlertFields extends Record<string, unknown> {
  sku: string;
  desc: string;
  days_of_cover: number;
  severity: AlertSeverity;
  stockout_date: string;
  raised_at: string;
  acknowledged: boolean;
}

export interface StockCheckReport {
  assessed: AssessedItem[];
  alertsRaised: number;
  dataGaps: number;
  reportPath: string;
}
