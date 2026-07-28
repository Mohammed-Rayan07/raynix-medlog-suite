// P5 — Stock-Out Early-Warning. No LLM anywhere in this agent: days of cover,
// the predicted stock-out date and the severity tier are arithmetic, so every
// number on the P5 tab comes from computeAssessment() itself.
import * as erp from '../../../shared/adapters/erp';
import * as store from '../../../shared/adapters/store';
import { ackAlert, raiseAlerts } from '../../../agents/05-stockout-warning/alerts';
import { computeAssessment } from '../../../agents/05-stockout-warning/assess';
import { stockoutConfig } from '../../../agents/05-stockout-warning/config';
import { runStockCheck } from '../../../agents/05-stockout-warning/index';
import { get, post, HttpError, type Route } from '../http';
import { p5Scenarios } from '../presets/p5';
import { capture } from '../runtime';
import { clockFrom } from './common';

const T = stockoutConfig.tables;

/**
 * Subjects the alerting code can emit. It uses the first line of the message as
 * the email subject; the digest's first line itself contains ": ", which the
 * console tap would otherwise split in the wrong place. Only six SKUs exist, so
 * the digest candidates are bounded.
 */
function subjectHints(at: Date): string[] {
  const date = at.toISOString().slice(0, 10);
  return [
    '🔴 STOCK-OUT WARNING (RED)',
    '🟠 STOCK-OUT WARNING (AMBER)',
    ...Array.from({ length: 8 }, (_, i) => `Stock-out early-warning digest (${date}): ${i + 1} alert(s)`),
  ];
}

export const p5Routes: Route[] = [
  get('/p5/board', async (ctx) => {
    const now = clockFrom(ctx.query('now'));
    const [inventory, consumption] = await Promise.all([erp.getInventory(), erp.getConsumption()]);
    return {
      inventory,
      consumption,
      // The current position at this instant — the same pure function the
      // scheduled run uses, called here without raising anything.
      assessed: computeAssessment(inventory, consumption, now),
      alerts: await store.listRecords(T.alerts),
      scenarios: p5Scenarios,
      config: {
        thresholds: stockoutConfig.thresholds,
        procurement: stockoutConfig.procurement,
      },
    };
  }),

  // The scheduled run: assess, surface data gaps, raise deduped alerts, notify
  // procurement on both channels, write the markdown report.
  post('/p5/check', async (ctx) => {
    const { now } = await ctx.body<{ now?: string }>();
    const at = clockFrom(now);
    return capture(
      async () => ({
        report: await runStockCheck(at),
        alerts: await store.listRecords(T.alerts),
      }),
      { subjectHints: subjectHints(at), at: at.toISOString() }
    );
  }),

  /**
   * "What if consumption changes?" — the demo's escalation scenario, driven
   * from the UI. The override replaces one SKU's average daily use in the
   * consumption feed; the assessment itself is the agent's own function, and
   * raising is its own deduping raiseAlerts().
   */
  post('/p5/whatif', async (ctx) => {
    const { sku, avgDailyUse, raise = false, now } = await ctx.body<{
      sku?: string;
      avgDailyUse?: number;
      raise?: boolean;
      now?: string;
    }>();
    if (sku === undefined || sku === '') throw new HttpError(400, 'sku is required.');
    if (typeof avgDailyUse !== 'number' || !Number.isFinite(avgDailyUse) || avgDailyUse < 0) {
      throw new HttpError(400, 'avgDailyUse must be a non-negative number.');
    }
    const at = clockFrom(now);

    return capture(
      async () => {
        const [inventory, consumption] = await Promise.all([erp.getInventory(), erp.getConsumption()]);
        const overridden = consumption.map((rate) =>
          rate.sku === sku ? { ...rate, avg_daily_use: avgDailyUse } : rate
        );
        const assessed = computeAssessment(inventory, overridden, at);
        const alertsRaised = raise ? await raiseAlerts(assessed, at) : 0;
        return {
          sku,
          avgDailyUse,
          baseline: computeAssessment(inventory, consumption, at),
          assessed,
          raised: raise,
          alertsRaised,
          alerts: await store.listRecords(T.alerts),
        };
      },
      { subjectHints: subjectHints(at), at: at.toISOString() }
    );
  }),

  post('/p5/ack', async (ctx) => {
    const { alertId } = await ctx.body<{ alertId?: string }>();
    if (alertId === undefined || alertId === '') throw new HttpError(400, 'alertId is required.');
    return capture(async () => {
      await ackAlert(alertId);
      return { alerts: await store.listRecords(T.alerts) };
    });
  }),

  post('/p5/reset', async () =>
    capture(async () => {
      await store.resetTable(T.alerts);
      return { reset: [T.alerts] };
    })
  ),
];
