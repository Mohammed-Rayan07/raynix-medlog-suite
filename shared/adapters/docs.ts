// Document repository + audit calendar read adapter — the P7 data feeds.
// Mock: synthetic fixtures. Live: the client's SharePoint/Drive document
// index and compliance audit calendar.
import { MODE, requireEnv } from '../config/env';
import { loadFixture } from '../lib/fixtures';
import { withRetry } from '../lib/retry';
import type { DocIndexEntry, ScheduledAudit } from '../types/index';

/** The indexed document repository (compliance/QA document index). */
export async function listDocuments(): Promise<DocIndexEntry[]> {
  if (MODE === 'mock') return loadFixture<DocIndexEntry[]>('doc_repository.json');
  // TODO(LIVE): needs DOCS_BASE_URL + DOCS_API_KEY in .env — point them at the
  // client's SharePoint/Drive index API (or a scheduled export of it).
  return liveDocsGet<DocIndexEntry[]>(requireEnv('DOCS_BASE_URL'), '/documents', requireEnv('DOCS_API_KEY'));
}

/** Scheduled audits from the compliance calendar. */
export async function getScheduledAudits(): Promise<ScheduledAudit[]> {
  if (MODE === 'mock') return loadFixture<ScheduledAudit[]>('audit_calendar.json');
  // TODO(LIVE): needs AUDIT_CALENDAR_URL + DOCS_API_KEY in .env — the audit
  // calendar feed (compliance calendar API, sheet export, or Airtable view).
  return liveDocsGet<ScheduledAudit[]>(requireEnv('AUDIT_CALENDAR_URL'), '', requireEnv('DOCS_API_KEY'));
}

async function liveDocsGet<T>(baseUrl: string, endpoint: string, apiKey: string): Promise<T> {
  const url = `${baseUrl.replace(/\/$/, '')}${endpoint}`;
  return withRetry(`docs.GET ${endpoint || baseUrl}`, async () => {
    const res = await fetch(url, {
      headers: { Authorization: `Bearer ${apiKey}`, Accept: 'application/json' },
    });
    if (!res.ok) {
      throw new Error(`Docs GET ${url} failed: HTTP ${res.status} ${await res.text()}`);
    }
    return (await res.json()) as T;
  });
}
