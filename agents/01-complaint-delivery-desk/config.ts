// Desk configuration + agent-local fixture loading. All tunable business
// values live here (portability rule: a small clinic's numbers are just
// different config, never a code change).
import * as fs from 'node:fs';
import * as path from 'node:path';
import type { Language } from '../../shared/types/index';

export const deskConfig = {
  // PLACEHOLDER default — confirm with the operator per client. How long a
  // routine ticket may sit without activity before the desk follows up.
  followUpIntervalHours: 24,
  // Max knowledge-base snippets handed to the responder prompt.
  maxKbSnippets: 3,
  // Store table names (must match the Airtable base in live mode).
  tables: {
    tickets: 'Tickets',
    contacts: 'Contacts',
    kbArticles: 'KB_Articles',
    escalations: 'Escalations',
    kpiEvents: 'KPI_Events',
    processedMessages: 'ProcessedMessages',
  },
} as const;

const FIXTURES_DIR = path.resolve(__dirname, 'fixtures');

/** Load a JSON fixture from this agent's fixtures/ folder. */
export function loadAgentFixture<T>(name: string): T {
  const file = path.join(FIXTURES_DIR, name);
  if (!fs.existsSync(file)) throw new Error(`Agent fixture not found: ${file}`);
  return JSON.parse(fs.readFileSync(file, 'utf8')) as T;
}

/** Bilingual message templates — content is data (fixtures), not code. */
export interface MessageTemplates {
  fallback_ack: Record<Language, string>;
  other_ack: Record<Language, string>;
  followup: Record<Language, string>;
}

export function loadTemplates(): MessageTemplates {
  return loadAgentFixture<MessageTemplates>('templates.json');
}
