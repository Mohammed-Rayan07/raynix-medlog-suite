// Live-status configuration + agent-local fixture loading. Tunables live
// here, matching vocabulary lives in fixtures (content is data, not code) —
// a new client is a content swap.
import * as fs from 'node:fs';
import * as path from 'node:path';

export const liveStatusConfig = {
  // PLACEHOLDER presentation caps — confirm per client. How many records a
  // single customer-facing answer may cite before it stops being readable.
  maxTripsPerAnswer: 3,
  maxItemsPerAnswer: 4,
} as const;

const FIXTURES_DIR = path.resolve(__dirname, 'fixtures');

/** Load a JSON fixture from this agent's fixtures/ folder. */
export function loadAgentFixture<T>(name: string): T {
  const file = path.join(FIXTURES_DIR, name);
  if (!fs.existsSync(file)) throw new Error(`Agent fixture not found: ${file}`);
  return JSON.parse(fs.readFileSync(file, 'utf8')) as T;
}
