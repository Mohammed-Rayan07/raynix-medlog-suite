// Invoice-matching configuration + agent-local fixture loading. Tolerances
// are config, never hardcoded in the matching logic (portability rule).
import * as fs from 'node:fs';
import * as path from 'node:path';

export const invoiceConfig = {
  // PLACEHOLDER business defaults — confirm with the operator per client.
  // A price within this % of the PO price clears; a billed qty may exceed the
  // received qty by this many units and still clear.
  priceTolerancePct: 1.0,
  qtyToleranceUnits: 0,
  // Where routed exceptions land until a human picks them up.
  exceptionAssignee: 'AP Review Queue',
  expectedCurrency: 'SAR',
  tables: {
    invoices: 'Invoices',
    matchResults: 'MatchResults',
    exceptions: 'Exceptions',
  },
} as const;

const FIXTURES_DIR = path.resolve(__dirname, 'fixtures');

/** Load a JSON fixture from this agent's fixtures/ folder. */
export function loadAgentFixture<T>(name: string): T {
  const file = path.join(FIXTURES_DIR, name);
  if (!fs.existsSync(file)) throw new Error(`Agent fixture not found: ${file}`);
  return JSON.parse(fs.readFileSync(file, 'utf8')) as T;
}

export const INVOICE_DOCS_DIR = path.join(FIXTURES_DIR, 'invoices');
