// Recall-tracker configuration + agent-local fixture loading. Thresholds are
// config, outlet contacts and message wording are content (fixtures in mock,
// store tables in live) — a new client is a content swap, never a rewrite.
import * as fs from 'node:fs';
import * as path from 'node:path';

export const recallConfig = {
  // PLACEHOLDER business default — confirm with the operator per client. How
  // long before a recall's deadline non-acknowledgers are escalated to the
  // manager (SFDA windows are 24–72h, so a 6h warning leaves time to chase).
  escalateBeforeHours: 6,
  tables: {
    recalls: 'Recalls',
    outlets: 'Outlets',
    acknowledgements: 'Acknowledgements',
  },
} as const;

const FIXTURES_DIR = path.resolve(__dirname, 'fixtures');

/** Load a JSON fixture from this agent's fixtures/ folder. */
export function loadAgentFixture<T>(name: string): T {
  const file = path.join(FIXTURES_DIR, name);
  if (!fs.existsSync(file)) throw new Error(`Agent fixture not found: ${file}`);
  return JSON.parse(fs.readFileSync(file, 'utf8')) as T;
}
