// KPI logging used by all agents: every event goes to the JSONL log (read by
// the dashboard) AND is mirrored into the KPI_Events table (SPEC data model).
import * as store from '../adapters/store';
import { logKpiEvent } from './logger';
import type { KpiEvent } from '../types/index';

export const KPI_EVENTS_TABLE = 'KPI_Events';

export interface KpiInput {
  ticket_id?: string;
  value?: number;
  meta?: Record<string, unknown>;
}

export async function logKpi(event_type: string, data: KpiInput = {}): Promise<KpiEvent> {
  const event = logKpiEvent(event_type, data);
  await store.createRecord(KPI_EVENTS_TABLE, {
    event_type,
    ticket_id: data.ticket_id ?? null,
    value: data.value ?? null,
    timestamp: event.timestamp,
  });
  return event;
}
