// Agent 02 — Invoice-Matching: entry point. Ingest → Claude parse →
// normalize → deterministic 3-way match → auto-clear clean invoices, route
// exceptions to the human queue → KPI log + match report. A single bad
// document never crashes the run.
import * as fs from 'node:fs';
import * as path from 'node:path';
import * as erp from '../../shared/adapters/erp';
import * as llm from '../../shared/adapters/llm';
import * as store from '../../shared/adapters/store';
import { MODE } from '../../shared/config/env';
import { logKpi } from '../../shared/lib/kpi';
import { error, info, warn } from '../../shared/lib/logger';
import { withFallback } from '../../shared/lib/retry';
import { exceptionSummaryPrompt } from '../../shared/prompts/invoice-parser';
import { invoiceConfig, loadAgentFixture } from './config';
import { ingestInvoiceDocs } from './ingest';
import { matchInvoice } from './match';
import { parseInvoice } from './parse';
import type {
  ExceptionFields,
  InvoiceRunReport,
  MatchComputation,
  MatchResultFields,
  ParsedInvoice,
} from './types';

const T = invoiceConfig.tables;
const REPORT_PATH = path.resolve(__dirname, '../../data/invoice-match-report.md');

/** MODE=mock: register this agent's canned Claude outputs for its fixtures. */
export function registerInvoiceMockLlm(): void {
  if (MODE === 'mock') {
    llm.registerMockResponses(loadAgentFixture<Record<string, string>>('llm_responses.json'));
  }
}

export async function runInvoiceMatching(): Promise<InvoiceRunReport> {
  const docs = await ingestInvoiceDocs();
  info('invoices', `Ingested ${docs.length} invoice document(s).`);

  // One ERP failure must not mark every invoice missing_po — abort cleanly.
  const pos = await withFallback('invoices.erp.pos', () => erp.getPurchaseOrders(), null);
  const grns = await withFallback('invoices.erp.grns', () => erp.getGoodsReceipts(), null);
  if (pos === null || grns === null) {
    error('invoices', 'ERP unreachable — aborting the run without creating match results.');
    await logKpi('invoice_run_aborted', { meta: { reason: 'erp_unreachable' } });
    return { ingested: docs.length, parsed: 0, autoCleared: 0, exceptions: 0, results: [], reportPath: '' };
  }

  const report: InvoiceRunReport = {
    ingested: docs.length,
    parsed: 0,
    autoCleared: 0,
    exceptions: 0,
    results: [],
    reportPath: REPORT_PATH,
  };
  const reportRows: string[] = [];

  for (const doc of docs) {
    let invoice: ParsedInvoice;
    try {
      invoice = await parseInvoice(doc);
    } catch (err) {
      warn('invoices', `Parse failed for ${doc.id}: ${String(err)}`);
      await routeException(doc.id, `Document could not be parsed (${String(err)}). Manual entry required.`);
      await logKpi('invoice_parse_failed', { meta: { invoice_id: doc.id } });
      report.exceptions++;
      report.results.push({ invoiceId: doc.id, status: 'parse_failed', variance: 0 });
      reportRows.push(`| ${doc.id} | — | — | parse_failed | — | exception |`);
      continue;
    }

    await store.createRecord(T.invoices, { ...invoice });
    await logKpi('invoice_parsed', { meta: { invoice_id: invoice.id, supplier: invoice.supplier } });
    report.parsed++;

    const match = matchInvoice(invoice, pos, grns);
    const matchFields: MatchResultFields = {
      invoice_id: invoice.id,
      match_status: match.status,
      variance: match.variance,
      discrepancies: match.discrepancies,
      matched_at: new Date().toISOString(),
    };
    await store.createRecord(T.matchResults, matchFields);
    info('invoices', `${invoice.id} -> ${match.status}${match.variance ? ` (variance ${match.variance.toFixed(2)} SAR)` : ''}`);

    if (match.status === 'clean') {
      await logKpi('invoice_auto_cleared', { value: invoice.total, meta: { invoice_id: invoice.id } });
      report.autoCleared++;
    } else {
      const reason = await draftExceptionReason(invoice, match);
      await routeException(invoice.id, reason);
      await logKpi('invoice_exception', { value: match.variance, meta: { invoice_id: invoice.id, status: match.status } });
      report.exceptions++;
    }
    report.results.push({ invoiceId: invoice.id, status: match.status, variance: match.variance });
    reportRows.push(
      `| ${invoice.id} | ${invoice.supplier} | ${invoice.po_ref} | ${match.status} | ${match.variance.toFixed(2)} | ${match.status === 'clean' ? 'auto-cleared' : 'exception'} |`
    );
  }

  writeMatchReport(reportRows, report);
  info('invoices', `Match report written to ${REPORT_PATH}`);
  return report;
}

/** Claude drafts the clerk-facing summary; deterministic fallback if it fails. */
async function draftExceptionReason(invoice: ParsedInvoice, match: MatchComputation): Promise<string> {
  const fallback = `${match.status}: ${match.discrepancies.join(' ')}`;
  return withFallback(
    `invoices.summary.${invoice.id}`,
    async () => {
      const raw = await llm.complete({
        prompt: exceptionSummaryPrompt(
          JSON.stringify({ invoice_id: invoice.id, supplier: invoice.supplier, po_ref: invoice.po_ref, status: match.status, variance: match.variance, discrepancies: match.discrepancies })
        ),
        maxTokens: 300,
        mockKey: `exception_summary:${invoice.id}`,
      });
      // The summary is prose; if the mock returns the generic placeholder, keep the deterministic reason.
      return raw.startsWith('[MOCK LLM]') ? fallback : raw;
    },
    fallback
  );
}

async function routeException(invoiceId: string, reason: string): Promise<void> {
  const fields: ExceptionFields = {
    invoice_id: invoiceId,
    reason,
    assigned_to: invoiceConfig.exceptionAssignee,
    resolved: false,
  };
  await store.createRecord(T.exceptions, fields);
}

function writeMatchReport(rows: string[], report: InvoiceRunReport): void {
  const md = `# Invoice match report

Generated ${new Date().toISOString()} · MODE=${MODE}

Ingested **${report.ingested}** · parsed **${report.parsed}** · auto-cleared **${report.autoCleared}** · exceptions **${report.exceptions}**

| Invoice | Supplier | PO ref | Status | Variance (SAR) | Routing |
|---|---|---|---|---|---|
${rows.join('\n')}

Exceptions are queued in the \`Exceptions\` table, assigned to "${invoiceConfig.exceptionAssignee}".
Tolerances: price ±${invoiceConfig.priceTolerancePct}%, qty +${invoiceConfig.qtyToleranceUnits} units (see agents/02-invoice-matching/config.ts).
`;
  fs.mkdirSync(path.dirname(REPORT_PATH), { recursive: true });
  fs.writeFileSync(REPORT_PATH, md, 'utf8');
}

// Operational entry: `tsx agents/02-invoice-matching/index.ts`
if (require.main === module) {
  registerInvoiceMockLlm();
  runInvoiceMatching()
    .then((r) => {
      console.log(`Invoice run done: ${r.parsed}/${r.ingested} parsed, ${r.autoCleared} auto-cleared, ${r.exceptions} exception(s).`);
    })
    .catch((err) => {
      console.error('Invoice run failed:', err);
      process.exit(1);
    });
}
