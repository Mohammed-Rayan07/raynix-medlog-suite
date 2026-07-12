// Schedule logic — pure functions deciding what is due on a given date.
// TODO(LIVE): the actual trigger is a cron at deploy time (n8n schedule node,
// Windows Task Scheduler, or `cron` on the host) running:
//   npx tsx agents/03-report-builder/index.ts
// daily after the ERP export lands. No code changes needed here.
import type { ReportTemplate } from './types';

/** YYYY-MM-DD (UTC) — the logical run date and dedupe key. */
export function toRunDate(date: Date): string {
  return date.toISOString().slice(0, 10);
}

export function isMonthEnd(date: Date): boolean {
  const lastDay = new Date(Date.UTC(date.getUTCFullYear(), date.getUTCMonth() + 1, 0)).getUTCDate();
  return date.getUTCDate() === lastDay;
}

/** Daily reports run every day; monthly reports run on the last day of the month. */
export function isDue(template: ReportTemplate, date: Date): boolean {
  if (template.schedule === 'daily') return true;
  return isMonthEnd(date);
}
