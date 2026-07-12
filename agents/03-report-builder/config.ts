// Report-builder configuration + agent-local fixture loading. Templates are
// content, not code: fixtures in mock, the ReportTemplates table in live —
// a new client's reports are a content swap.
import * as fs from 'node:fs';
import * as path from 'node:path';
import { MODE } from '../../shared/config/env';
import * as store from '../../shared/adapters/store';
import type { ReportTemplate } from './types';

export const reportConfig = {
  tables: {
    reportTemplates: 'ReportTemplates',
    reportRuns: 'ReportRuns',
  },
  outputDir: path.resolve(__dirname, '../../data/reports'),
} as const;

const FIXTURES_DIR = path.resolve(__dirname, 'fixtures');

/** Load a JSON fixture from this agent's fixtures/ folder. */
export function loadAgentFixture<T>(name: string): T {
  const file = path.join(FIXTURES_DIR, name);
  if (!fs.existsSync(file)) throw new Error(`Agent fixture not found: ${file}`);
  return JSON.parse(fs.readFileSync(file, 'utf8')) as T;
}

/** Load report templates. Content is data-driven: fixtures mock, store live. */
export async function loadTemplates(): Promise<ReportTemplate[]> {
  if (MODE === 'mock') {
    return loadAgentFixture<ReportTemplate[]>('report_templates.json');
  }
  // TODO(LIVE): real templates live in the ReportTemplates table of the
  // Airtable base (AIRTABLE_API_KEY, AIRTABLE_BASE_ID) — sections and
  // recipients are edited there, never in code.
  const records = await store.listRecords(reportConfig.tables.reportTemplates);
  return records.map((r) => ({ id: r.id, ...(r.fields as Omit<ReportTemplate, 'id'>) }));
}
