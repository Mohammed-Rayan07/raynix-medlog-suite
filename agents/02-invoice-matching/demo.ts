// P2 demo — the full invoice-matching pipeline on synthetic invoice documents
// against the synthetic ERP POs/GRNs, end to end in MODE=mock.
// Run with: npm run demo:invoices
import * as fs from 'node:fs';
import { MODE } from '../../shared/config/env';
import * as store from '../../shared/adapters/store';
import { clearKpiEvents, readKpiEvents } from '../../shared/lib/logger';
import { invoiceConfig } from './config';
import { registerInvoiceMockLlm, runInvoiceMatching } from './index';
import type { ExceptionFields, MatchResultFields, MatchStatus } from './types';

let passed = 0;
let failed = 0;

function check(name: string, condition: boolean, detail = ''): void {
  if (condition) {
    passed++;
    console.log(`  ✅ ${name}${detail ? ` — ${detail}` : ''}`);
  } else {
    failed++;
    console.error(`  ❌ ${name}${detail ? ` — ${detail}` : ''}`);
  }
}

function section(title: string): void {
  console.log(`\n── ${title} ${'─'.repeat(Math.max(0, 60 - title.length))}`);
}

async function main(): Promise<void> {
  console.log('Raynix MedLog Suite — P2 Invoice-Matching demo');
  console.log(`MODE=${MODE}`);
  if (MODE !== 'mock') {
    console.error('This demo is meant to run in MODE=mock (set MODE=mock in .env).');
    process.exit(1);
  }

  // Deterministic start (this demo owns the KPI log; re-run demo:desk to
  // repopulate the desk dashboard afterwards).
  for (const table of Object.values(invoiceConfig.tables)) await store.resetTable(table);
  await store.resetTable('KPI_Events');
  clearKpiEvents();
  registerInvoiceMockLlm();

  section('1. Ingest → parse → 3-way match on synthetic documents');
  const report = await runInvoiceMatching();
  check('6 documents ingested (5 valid + 1 corrupt scan)', report.ingested === 6);
  check('5 invoices parsed', report.parsed === 5);
  check('Corrupt scan routed to exceptions, run not crashed', report.results.some((r) => r.invoiceId === 'INV-7999' && r.status === 'parse_failed'));

  section('2. Every match status exercised (deterministic math)');
  const expect: Record<string, { status: MatchStatus; variance: number }> = {
    'INV-7001': { status: 'clean', variance: 0 },
    'INV-7002': { status: 'price_var', variance: 150.0 },
    'INV-7003': { status: 'qty_var', variance: 1450.0 },
    'INV-7004': { status: 'missing_grn', variance: 3300.0 },
    'INV-7005': { status: 'missing_po', variance: 1980.0 },
  };
  for (const [id, exp] of Object.entries(expect)) {
    const result = report.results.find((r) => r.invoiceId === id);
    check(
      `${id} -> ${exp.status} (${exp.variance.toFixed(2)} SAR)`,
      result?.status === exp.status && result.variance === exp.variance,
      result ? `got ${result.status} ${result.variance.toFixed(2)}` : 'missing'
    );
  }

  section('3. Auto-clear vs human exception queue');
  check('1 clean invoice auto-cleared', report.autoCleared === 1);
  check('5 exceptions queued (4 variances + 1 parse failure)', report.exceptions === 5);
  const exceptions = await store.listRecords(invoiceConfig.tables.exceptions);
  check('Exceptions table matches', exceptions.length === 5);
  const fields = exceptions.map((e) => e.fields as ExceptionFields);
  check('Every exception has a reason and is unresolved', fields.every((f) => f.reason.length > 10 && f.resolved === false));
  check(`Every exception assigned to "${invoiceConfig.exceptionAssignee}"`, fields.every((f) => f.assigned_to === invoiceConfig.exceptionAssignee));
  const priceException = fields.find((f) => f.invoice_id === 'INV-7002');
  check('Exception reason is a clerk-facing summary', priceException !== undefined && priceException.reason.includes('150.00 SAR'));

  section('4. Data model + report artifacts');
  const invoices = await store.listRecords(invoiceConfig.tables.invoices);
  check('Invoices table has 5 parsed invoices', invoices.length === 5);
  const matches = await store.listRecords(invoiceConfig.tables.matchResults);
  check('MatchResults table has 5 results', matches.length === 5);
  const withDiscrepancies = matches.filter((m) => ((m.fields as MatchResultFields).discrepancies).length > 0);
  check('Non-clean matches carry line-level discrepancies', withDiscrepancies.length === 4);
  const md = fs.existsSync(report.reportPath) ? fs.readFileSync(report.reportPath, 'utf8') : '';
  check('Match report written (markdown)', md.includes('| INV-7002 |') && md.includes('auto-cleared'));
  console.log(`     Report: ${report.reportPath}`);

  section('5. KPI events');
  const events = readKpiEvents();
  const count = (t: string) => events.filter((e) => e.event_type === t).length;
  check('invoice_parsed x5', count('invoice_parsed') === 5);
  check('invoice_auto_cleared x1', count('invoice_auto_cleared') === 1);
  check('invoice_exception x4', count('invoice_exception') === 4);
  check('invoice_parse_failed x1', count('invoice_parse_failed') === 1);

  console.log(`\n${'═'.repeat(64)}`);
  if (failed === 0) {
    console.log(`✅ ALL GREEN — ${passed} checks passed in MODE=${MODE}.`);
    console.log('   Open the match report above to see the exception queue.');
  } else {
    console.error(`❌ ${failed} check(s) failed, ${passed} passed.`);
  }
  process.exit(failed === 0 ? 0 : 1);
}

main().catch((err) => {
  console.error('Demo crashed:', err);
  process.exit(1);
});
