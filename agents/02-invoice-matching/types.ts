// Data shapes for the Invoice-Matching Agent, matching the P2 data model in
// docs/SPEC.md (Invoices, POs, GRNs, MatchResults, Exceptions).
import type { LineItem } from '../../shared/types/index';

/** A raw invoice document as ingested (text extracted from PDF/CSV/OCR). */
export interface InvoiceDoc {
  id: string;
  text: string;
  doc_url: string;
}

/** A parsed + normalized invoice (Claude parses; normalization is code). */
export interface ParsedInvoice {
  id: string;
  supplier: string;
  po_ref: string;
  currency: string;
  line_items: LineItem[];
  total: number;
  notes: string;
  doc_url: string;
  parsed_at: string;
}

export type MatchStatus = 'clean' | 'price_var' | 'qty_var' | 'missing_grn' | 'missing_po';

/** Result of the deterministic 3-way match for one invoice. */
export interface MatchComputation {
  status: MatchStatus;
  /** Net SAR amount at risk (0 when clean). */
  variance: number;
  /** Human-readable line-level findings backing the status. */
  discrepancies: string[];
}

export interface MatchResultFields extends Record<string, unknown> {
  invoice_id: string;
  match_status: MatchStatus;
  variance: number;
  discrepancies: string[];
  matched_at: string;
}

export interface ExceptionFields extends Record<string, unknown> {
  invoice_id: string;
  reason: string;
  assigned_to: string;
  resolved: boolean;
}

export interface InvoiceRunReport {
  ingested: number;
  parsed: number;
  autoCleared: number;
  exceptions: number;
  results: { invoiceId: string; status: MatchStatus | 'parse_failed'; variance: number }[];
  reportPath: string;
}
