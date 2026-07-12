// Synthetic-fixture loader for MODE=mock. Fixtures live in shared/fixtures/
// (foundation-level) — agents keep their own under agents/NN-name/fixtures/.
import * as fs from 'node:fs';
import * as path from 'node:path';

const SHARED_FIXTURES_DIR = path.resolve(__dirname, '../fixtures');

/** Load a JSON fixture by file name from shared/fixtures/. */
export function loadFixture<T>(name: string): T {
  const file = path.join(SHARED_FIXTURES_DIR, name);
  if (!fs.existsSync(file)) {
    throw new Error(`Fixture not found: ${file}`);
  }
  return JSON.parse(fs.readFileSync(file, 'utf8')) as T;
}
