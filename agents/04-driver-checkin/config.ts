// Driver check-in configuration + agent-local fixture loading. Thresholds
// and the coordinator target are config, never hardcoded in logic.
import * as fs from 'node:fs';
import * as path from 'node:path';
import type { Language } from '../../shared/types/index';

export const checkinConfig = {
  // PLACEHOLDER business default — confirm with the operator per client.
  // A trip this many minutes past its ETA without a "delivered" confirmation
  // is auto-flagged as delayed.
  delayGraceMin: 15,
  // TODO(LIVE): the dispatch coordinator's real WhatsApp number goes here
  // (content/config, not code). Mock uses a synthetic number.
  coordinator: {
    name: 'Dispatch Coordinator',
    whatsapp: '+966500000003',
  },
  tables: {
    drivers: 'Drivers',
    trips: 'Trips',
    checkIns: 'CheckIns',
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
export interface CheckinTemplates {
  checkin_question: string; // bilingual single message, {driver} {trip_id}
  outlet_notice_fallback: Record<Language, string>; // {trip_id} {outlet}
}

export function loadTemplates(): CheckinTemplates {
  return loadAgentFixture<CheckinTemplates>('templates.json');
}
