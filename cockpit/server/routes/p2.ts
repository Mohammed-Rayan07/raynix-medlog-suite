// P2 — Invoice Matching. Two entry points, both the agent's own code:
//
//   /p2/inspect  parseInvoice() then matchInvoice() for a single document — the
//                same two calls index.ts makes per document, in the same order.
//                Read-only: it writes no records and logs no KPI events, so the
//                three-way panel can be replayed as often as you like.
//   /p2/run      runInvoiceMatching() — the real batch: parse, match, auto-clear,
//                route exceptions, write the markdown report, log KPIs.
import * as erp from '../../../shared/adapters/erp';
import * as store from '../../../shared/adapters/store';
import type { GoodsReceipt, PurchaseOrder } from '../../../shared/types/index';
import { invoiceConfig, loadAgentFixture } from '../../../agents/02-invoice-matching/config';
import { runInvoiceMatching } from '../../../agents/02-invoice-matching/index';
import { ingestInvoiceDocs } from '../../../agents/02-invoice-matching/ingest';
import { matchInvoice } from '../../../agents/02-invoice-matching/match';
import { parseInvoice } from '../../../agents/02-invoice-matching/parse';
import type { InvoiceDoc, MatchComputation, ParsedInvoice } from '../../../agents/02-invoice-matching/types';
import { get, post, HttpError, type Route } from '../http';
import { p2CockpitDocs, p2DocNotes } from '../presets/p2';
import { capture } from '../runtime';

const T = invoiceConfig.tables;

/**
 * Which documents have deterministic parser output registered for MODE=mock.
 * Read from the agent's own fixture — the same file registerInvoiceMockLlm()
 * hands to the LLM adapter — so the UI's honesty chip can never drift from it.
 */
function cannedParserDocIds(): string[] {
  const responses = loadAgentFixture<Record<string, string>>('llm_responses.json');
  return Object.keys(responses)
    .filter((key) => key.startsWith('invoice_parse:'))
    .map((key) => key.slice('invoice_parse:'.length));
}

interface InspectResult {
  doc: InvoiceDoc;
  invoice: ParsedInvoice | null;
  match: MatchComputation | null;
  po: PurchaseOrder | null;
  grns: GoodsReceipt[];
  /** Set when the parser rejected the document — the real exception path. */
  parseError: string | null;
}

let pastedSeq = 0;

/**
 * Everything the inspector can open: the agent's own document folder (which is
 * also what the batch run ingests) plus the cockpit's extra documents, marked
 * so the UI can say they are inspector-only.
 */
async function inspectableDocs(): Promise<InvoiceDoc[]> {
  return [...(await ingestInvoiceDocs()), ...p2CockpitDocs.map(({ id, text, doc_url }) => ({ id, text, doc_url }))];
}

export const p2Routes: Route[] = [
  get('/p2/board', async () => {
    const docs = await ingestInvoiceDocs();
    const canned = new Set(cannedParserDocIds());
    return {
      docs: [
        ...docs.map((doc) => ({
          ...doc,
          llmFixture: canned.has(doc.id),
          inBatch: true,
          ...(p2DocNotes[doc.id] !== undefined ? { annotation: p2DocNotes[doc.id] } : {}),
        })),
        ...p2CockpitDocs.map((doc) => ({
          id: doc.id,
          text: doc.text,
          doc_url: doc.doc_url,
          llmFixture: true,
          // Not in the agent's folder, so the batch run never sees it.
          inBatch: false,
          annotation: doc.annotation,
        })),
      ],
      pos: await erp.getPurchaseOrders(),
      grns: await erp.getGoodsReceipts(),
      invoices: await store.listRecords(T.invoices),
      matchResults: await store.listRecords(T.matchResults),
      exceptions: await store.listRecords(T.exceptions),
      config: {
        priceTolerancePct: invoiceConfig.priceTolerancePct,
        qtyToleranceUnits: invoiceConfig.qtyToleranceUnits,
        exceptionAssignee: invoiceConfig.exceptionAssignee,
        currency: invoiceConfig.expectedCurrency,
      },
    };
  }),

  /**
   * One document through parse + 3-way match, with the PO and GRNs it was
   * matched against so the UI can show the comparison the agent actually made.
   *
   * An edited document gets a fresh id: canned parser output is keyed by
   * document id, so keeping the id would parse the fixture text rather than
   * what is on screen. With a new id there is no canned output and the real
   * "document could not be parsed" guard runs — same rule as P1's free text.
   */
  post('/p2/inspect', async (ctx) => {
    const input = await ctx.body<{ docId?: string; text?: string }>();
    const docs = await inspectableDocs();
    const fixture = docs.find((doc) => doc.id === input.docId) ?? null;
    const text = (input.text ?? fixture?.text ?? '').trim();
    if (text === '') throw new HttpError(400, 'Document text is required.');

    const edited = fixture === null || fixture.text.trim() !== text;
    const doc: InvoiceDoc = edited
      ? {
          id: `ck-doc-${++pastedSeq}`,
          text,
          doc_url: fixture === null ? '(pasted into the cockpit)' : `${fixture.doc_url} (edited in the cockpit)`,
        }
      : fixture;

    return capture(async (): Promise<InspectResult> => {
      const pos = await erp.getPurchaseOrders();
      const grns = await erp.getGoodsReceipts();
      try {
        const invoice = await parseInvoice(doc);
        return {
          doc,
          invoice,
          match: matchInvoice(invoice, pos, grns),
          po: pos.find((po) => po.id === invoice.po_ref) ?? null,
          grns: grns.filter((grn) => grn.po_ref === invoice.po_ref),
          parseError: null,
        };
      } catch (err) {
        return { doc, invoice: null, match: null, po: null, grns: [], parseError: String(err) };
      }
    });
  }),

  // The demo's headline move: the whole document folder in one pass. P2 sends
  // no messages — its output is the store, the KPI log and the markdown report.
  post('/p2/run', async () =>
    capture(async () => ({
      report: await runInvoiceMatching(),
      invoices: await store.listRecords(T.invoices),
      matchResults: await store.listRecords(T.matchResults),
      exceptions: await store.listRecords(T.exceptions),
    }))
  ),

  // Deterministic restart: the agent's three tables, as the demo does on startup.
  post('/p2/reset', async () =>
    capture(async () => {
      for (const table of [T.invoices, T.matchResults, T.exceptions]) await store.resetTable(table);
      return { reset: [T.invoices, T.matchResults, T.exceptions] };
    })
  ),
];
