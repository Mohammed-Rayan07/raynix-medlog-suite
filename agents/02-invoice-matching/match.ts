// The 3-way match (invoice ↔ PO ↔ GRN) — 100% deterministic code, no LLM.
// Status priority: missing_po and missing_grn are structural (no basis to
// match); otherwise price/qty variances are computed per line within the
// configured tolerances and the larger SAR variance names the status
// (tie → price_var).
import type { GoodsReceipt, PurchaseOrder } from '../../shared/types/index';
import { invoiceConfig } from './config';
import { round2 } from './parse';
import type { MatchComputation, ParsedInvoice } from './types';

export function matchInvoice(
  invoice: ParsedInvoice,
  pos: PurchaseOrder[],
  grns: GoodsReceipt[]
): MatchComputation {
  const po = pos.find((p) => p.id === invoice.po_ref);
  if (!po) {
    return {
      status: 'missing_po',
      variance: invoice.total,
      discrepancies: [`PO "${invoice.po_ref}" not found in the ERP — entire invoice total ${fmt(invoice.total)} unverifiable.`],
    };
  }

  const poGrns = grns.filter((g) => g.po_ref === po.id);
  if (poGrns.length === 0) {
    return {
      status: 'missing_grn',
      variance: invoice.total,
      discrepancies: [`No goods receipt recorded against ${po.id} — invoice total ${fmt(invoice.total)} billed before receipt.`],
    };
  }

  // Received quantity per SKU across all GRNs for this PO.
  const received = new Map<string, number>();
  for (const grn of poGrns) {
    for (const item of grn.received_items) {
      received.set(item.sku, (received.get(item.sku) ?? 0) + item.qty);
    }
  }

  const discrepancies: string[] = [];
  let priceVariance = 0;
  let qtyVariance = 0;

  for (const line of invoice.line_items) {
    const poLine = po.line_items.find((l) => l.sku === line.sku);
    if (!poLine) {
      // Billed item that was never ordered: full line value is a qty variance.
      qtyVariance += line.line_total;
      discrepancies.push(`${line.sku}: billed ${line.qty} but the item is not on ${po.id} (+${fmt(line.line_total)}).`);
      continue;
    }

    const priceDeltaPct = poLine.unit_price === 0 ? 0 : (Math.abs(line.unit_price - poLine.unit_price) / poLine.unit_price) * 100;
    if (priceDeltaPct > invoiceConfig.priceTolerancePct) {
      const amount = round2((line.unit_price - poLine.unit_price) * line.qty);
      priceVariance += Math.abs(amount);
      discrepancies.push(
        `${line.sku}: unit price ${line.unit_price} vs PO ${poLine.unit_price} (${amount >= 0 ? '+' : ''}${fmt(amount)}).`
      );
    }

    const receivedQty = received.get(line.sku) ?? 0;
    const overBilled = line.qty - receivedQty;
    if (overBilled > invoiceConfig.qtyToleranceUnits) {
      const amount = round2(overBilled * line.unit_price);
      qtyVariance += amount;
      discrepancies.push(`${line.sku}: billed ${line.qty} but only ${receivedQty} received (+${fmt(amount)}).`);
    }
  }

  priceVariance = round2(priceVariance);
  qtyVariance = round2(qtyVariance);
  if (priceVariance === 0 && qtyVariance === 0) {
    return { status: 'clean', variance: 0, discrepancies: [] };
  }
  return {
    status: priceVariance >= qtyVariance ? 'price_var' : 'qty_var',
    variance: round2(priceVariance + qtyVariance),
    discrepancies,
  };
}

function fmt(amount: number): string {
  return `${amount.toFixed(2)} ${invoiceConfig.expectedCurrency}`;
}
