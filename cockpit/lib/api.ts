// Typed client for the agent bridge. Everything goes through /api/agent/*,
// which next.config.mjs rewrites to the bridge process on loopback.
import type { Health, KpiEvent, StoreRecord } from './types';

const BASE = '/api/agent';

export class BridgeError extends Error {}

async function request<T>(path: string, init?: RequestInit): Promise<T> {
  let res: Response;
  try {
    res = await fetch(`${BASE}${path}`, {
      ...init,
      headers: { 'content-type': 'application/json', ...(init?.headers ?? {}) },
      cache: 'no-store',
    });
  } catch {
    throw new BridgeError(
      'Cannot reach the agent bridge. Start it with `npm run cockpit` (or `npm run cockpit:server`).'
    );
  }
  const payload: unknown = await res.json().catch(() => null);
  if (!res.ok) {
    const message =
      payload !== null && typeof payload === 'object' && 'error' in payload
        ? String((payload as { error: unknown }).error)
        : `Bridge returned HTTP ${res.status}`;
    throw new BridgeError(message);
  }
  return payload as T;
}

export const api = {
  get: <T,>(path: string) => request<T>(path),
  post: <T,>(path: string, body?: unknown) =>
    request<T>(path, { method: 'POST', body: JSON.stringify(body ?? {}) }),

  health: () => request<Health>('/health'),

  kpiEvents: (since: number) =>
    request<{ total: number; events: KpiEvent[] }>(`/kpi/events?since=${since}`),

  table: (table: string) =>
    request<{ table: string; records: StoreRecord[] }>(`/store/${encodeURIComponent(table)}`),

  reset: (tables: string[], clearKpi = false) =>
    request<{ reset: string[]; clearedKpi: boolean }>('/reset', {
      method: 'POST',
      body: JSON.stringify({ tables, clearKpi }),
    }),

  artifact: (path: string) =>
    request<{ path: string; content: string }>(`/artifact?path=${encodeURIComponent(path)}`),
};
