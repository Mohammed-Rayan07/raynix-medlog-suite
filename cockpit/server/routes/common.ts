// Cross-tab routes: runtime health, the live KPI stream, raw store tables,
// per-tab resets, and artifact previews (rendered reports / audit packs).
import * as fs from 'node:fs';
import * as path from 'node:path';
import * as store from '../../../shared/adapters/store';
import { MODE } from '../../../shared/config/env';
import { clearKpiEvents, readKpiEvents } from '../../../shared/lib/logger';
import { get, post, HttpError, type Route } from '../http';

/**
 * Default simulated clock. The whole fixture universe is dated 2026-07-12
 * (inbound messages, trip ETAs, recall deadlines, audit dates), so the cockpit
 * runs the agents against that date instead of the real one — exactly as every
 * demo script does. The UI labels it "simulated clock".
 */
export const DEFAULT_CLOCK = '2026-07-12T07:00:00Z';

const REPO_ROOT = path.resolve(__dirname, '../../..');
const DATA_DIR = path.join(REPO_ROOT, 'data');

/** The simulated instant a request asks the agents to run at ("now"). */
export function clockFrom(value: unknown): Date {
  const iso = typeof value === 'string' && value !== '' ? value : new Date().toISOString();
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) throw new HttpError(400, `Invalid timestamp: ${String(value)}`);
  return date;
}

/** Read a generated artifact. Confined to data/ — the bridge never serves arbitrary files. */
export function readArtifact(rawPath: string): { path: string; content: string } {
  const resolved = path.resolve(REPO_ROOT, rawPath);
  const relative = path.relative(DATA_DIR, resolved);
  if (relative.startsWith('..') || path.isAbsolute(relative)) {
    throw new HttpError(400, `Artifact path must be inside data/: ${rawPath}`);
  }
  if (!fs.existsSync(resolved)) {
    throw new HttpError(404, `Artifact not found: ${rawPath}`);
  }
  return { path: resolved, content: fs.readFileSync(resolved, 'utf8') };
}

export const commonRoutes: Route[] = [
  get('/health', () => ({
    ok: true,
    mode: MODE,
    defaultClock: DEFAULT_CLOCK,
    kpiEvents: readKpiEvents().length,
    startedAt: new Date().toISOString(),
  })),

  // Live event feed: the UI polls with the count it has already seen.
  get('/kpi/events', (ctx) => {
    const events = readKpiEvents();
    const since = Number(ctx.query('since') ?? '0');
    const from = Number.isFinite(since) && since > 0 ? Math.min(since, events.length) : 0;
    return { total: events.length, events: events.slice(from) };
  }),

  get('/store/:table', async (ctx) => ({
    table: ctx.params['table'],
    records: await store.listRecords(ctx.params['table'] ?? ''),
  })),

  // Deterministic restart for a tab, mirroring what each demo does on startup.
  post('/reset', async (ctx) => {
    const { tables = [], clearKpi = false } = await ctx.body<{ tables?: string[]; clearKpi?: boolean }>();
    for (const table of tables) await store.resetTable(table);
    if (clearKpi) clearKpiEvents();
    return { reset: tables, clearedKpi: clearKpi };
  }),

  get('/artifact', (ctx) => {
    const raw = ctx.query('path');
    if (raw === null || raw === '') throw new HttpError(400, 'Missing ?path=');
    const { path: resolved, content } = readArtifact(raw);
    return { path: resolved, content };
  }),
];
