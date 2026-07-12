// Pre-audit prep configuration + agent-local fixture loading. The required-
// document checklists are content, not code (portability rule): fixtures in
// mock, an editable AuditRequirements table in live — a new client or a new
// audit type is a content swap.
import * as fs from 'node:fs';
import * as path from 'node:path';

export const auditPrepConfig = {
  tables: {
    auditPacks: 'AuditPacks',
    auditRequirements: 'AuditRequirements',
  },
  /** Where compiled packs are written (mock/local mode). */
  packsDir: path.resolve(__dirname, '../../data/audit-packs'),
} as const;

const FIXTURES_DIR = path.resolve(__dirname, 'fixtures');

/** Load a JSON fixture from this agent's fixtures/ folder. */
export function loadAgentFixture<T>(name: string): T {
  const file = path.join(FIXTURES_DIR, name);
  if (!fs.existsSync(file)) throw new Error(`Agent fixture not found: ${file}`);
  return JSON.parse(fs.readFileSync(file, 'utf8')) as T;
}
