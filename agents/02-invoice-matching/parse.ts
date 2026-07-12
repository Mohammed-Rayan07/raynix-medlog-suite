// Invoice parsing: Claude extracts structure ([INVOICE PARSER] prompt), then
// deterministic code validates and normalizes every number. A document that
// cannot be parsed throws — the caller routes it to the exception queue.
import * as llm from '../../shared/adapters/llm';
import { parseJsonBlock } from '../../shared/lib/json';
import { invoiceParserPrompt } from '../../shared/prompts/invoice-parser';
import type { LineItem } from '../../shared/types/index';
import { invoiceConfig } from './config';
import type { InvoiceDoc, ParsedInvoice } from './types';

interface RawParsedLine {
  sku?: unknown;
  desc?: unknown;
  qty?: unknown;
  unit_price?: unknown;
  line_total?: unknown;
}

interface RawParsedInvoice {
  supplier?: unknown;
  po_ref?: unknown;
  currency?: unknown;
  line_items?: unknown;
  total?: unknown;
  notes?: unknown;
}

export async function parseInvoice(doc: InvoiceDoc): Promise<ParsedInvoice> {
  const raw = await llm.complete({
    prompt: invoiceParserPrompt(doc.text),
    maxTokens: 1500,
    mockKey: `invoice_parse:${doc.id}`,
  });
  const parsed = parseJsonBlock(raw) as RawParsedInvoice;

  if (!Array.isArray(parsed.line_items) || parsed.line_items.length === 0) {
    throw new Error(`parser returned no line items for ${doc.id}`);
  }
  const lineItems: LineItem[] = parsed.line_items.map((item: RawParsedLine, i: number) => {
    const qty = toNumber(item.qty, `line ${i + 1} qty`);
    const unitPrice = toNumber(item.unit_price, `line ${i + 1} unit_price`);
    const lineTotal = item.line_total === undefined || item.line_total === null
      ? round2(qty * unitPrice)
      : toNumber(item.line_total, `line ${i + 1} line_total`);
    return {
      sku: String(item.sku ?? '').trim().toUpperCase(),
      desc: String(item.desc ?? '').trim(),
      qty,
      unit_price: unitPrice,
      line_total: lineTotal,
    };
  });

  const total = parsed.total === undefined || parsed.total === null
    ? round2(lineItems.reduce((sum, l) => sum + l.line_total, 0))
    : toNumber(parsed.total, 'total');

  return {
    id: doc.id,
    supplier: String(parsed.supplier ?? '').trim(),
    po_ref: String(parsed.po_ref ?? '').trim().toUpperCase(),
    currency: String(parsed.currency ?? invoiceConfig.expectedCurrency).trim().toUpperCase(),
    line_items: lineItems,
    total,
    notes: String(parsed.notes ?? ''),
    doc_url: doc.doc_url,
    parsed_at: new Date().toISOString(),
  };
}

function toNumber(value: unknown, label: string): number {
  const n = typeof value === 'string' ? Number(value.replace(/[,\s]/g, '')) : Number(value);
  if (!Number.isFinite(n)) throw new Error(`parser returned non-numeric ${label}: ${String(value)}`);
  return n;
}

export function round2(n: number): number {
  return Math.round(n * 100) / 100;
}
