// KPI/event logger — the observability layer. Agents log every meaningful
// event through logKpiEvent so the dashboard has data to render.
// Events are appended as JSON lines to data/kpi_events.jsonl.
import * as fs from 'node:fs';
import * as path from 'node:path';
import type { KpiEvent } from '../types/index';

const DATA_DIR = path.resolve(__dirname, '../../data');
const KPI_FILE = path.join(DATA_DIR, 'kpi_events.jsonl');

export function info(tag: string, message: string): void {
  console.log(`[${tag}] ${message}`);
}

export function warn(tag: string, message: string): void {
  console.warn(`[${tag}] WARN: ${message}`);
}

export function error(tag: string, message: string): void {
  console.error(`[${tag}] ERROR: ${message}`);
}

export interface KpiEventInput {
  ticket_id?: string;
  value?: number;
  meta?: Record<string, unknown>;
}

/** Append a KPI event to the event log and echo it to the console. */
export function logKpiEvent(event_type: string, data: KpiEventInput = {}): KpiEvent {
  const event: KpiEvent = {
    id: `evt_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`,
    event_type,
    timestamp: new Date().toISOString(),
    ...data,
  };
  fs.mkdirSync(DATA_DIR, { recursive: true });
  fs.appendFileSync(KPI_FILE, JSON.stringify(event) + '\n', 'utf8');
  const extras = [
    data.ticket_id !== undefined ? `ticket=${data.ticket_id}` : '',
    data.value !== undefined ? `value=${data.value}` : '',
  ]
    .filter(Boolean)
    .join(' ');
  console.log(`[kpi] ${event_type}${extras ? ' ' + extras : ''}`);
  return event;
}

/** Demo helper: clear the KPI event log for a deterministic run. */
export function clearKpiEvents(): void {
  if (fs.existsSync(KPI_FILE)) fs.unlinkSync(KPI_FILE);
}

/** Read all logged KPI events (used by the dashboard). */
export function readKpiEvents(): KpiEvent[] {
  if (!fs.existsSync(KPI_FILE)) return [];
  return fs
    .readFileSync(KPI_FILE, 'utf8')
    .split('\n')
    .filter(Boolean)
    .map((line) => JSON.parse(line) as KpiEvent);
}
