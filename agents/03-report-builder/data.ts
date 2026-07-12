// Section dataset builders — ALL aggregation is deterministic code against
// the ERP read adapter and the KPI log. Claude never computes a number.
import * as erp from '../../shared/adapters/erp';
import { readKpiEvents } from '../../shared/lib/logger';
import type { SectionData, SectionSource } from './types';

export async function buildSectionData(source: SectionSource): Promise<SectionData> {
  switch (source) {
    case 'delivery_status':
      return deliveryStatus();
    case 'stock_position':
      return stockPosition();
    case 'open_pos':
      return openPurchaseOrders();
    case 'monthly_po_grn':
      return monthlyPoGrn();
    case 'kpi_summary':
      return kpiSummary();
  }
}

const r2 = (n: number): number => Math.round(n * 100) / 100;

async function deliveryStatus(): Promise<SectionData> {
  const trips = await erp.getTrips();
  const byStatus = (s: string) => trips.filter((t) => t.status === s).length;
  return {
    columns: ['Trip', 'Driver', 'Outlet', 'ETA', 'Status', 'Last check-in'],
    rows: trips.map((t) => [t.id, t.driver_name, t.outlet, t.eta, t.status, t.last_checkin ?? '—']),
    facts: {
      total_trips: trips.length,
      delivered: byStatus('delivered'),
      en_route: byStatus('en_route'),
      delayed: byStatus('delayed'),
      delayed_trips: trips.filter((t) => t.status === 'delayed').map((t) => ({ id: t.id, outlet: t.outlet, eta: t.eta })),
    },
  };
}

async function stockPosition(): Promise<SectionData> {
  const [inventory, consumption] = await Promise.all([erp.getInventory(), erp.getConsumption()]);
  const useBySku = new Map(consumption.map((c) => [c.sku, c.avg_daily_use]));
  const rows = inventory.map((item) => {
    const dailyUse = useBySku.get(item.sku) ?? 0;
    const daysOfCover = dailyUse > 0 ? r2(item.on_hand / dailyUse) : null;
    const belowReorder = item.on_hand < item.reorder_point;
    return {
      item,
      daysOfCover,
      belowReorder,
    };
  });
  const below = rows.filter((r) => r.belowReorder);
  return {
    columns: ['SKU', 'Description', 'On hand', 'Reorder point', 'Days of cover', 'Critical item', 'Below reorder'],
    rows: rows.map((r) => [
      r.item.sku,
      r.item.desc,
      r.item.on_hand,
      r.item.reorder_point,
      r.daysOfCover ?? '—',
      r.item.is_critical ? 'yes' : 'no',
      r.belowReorder ? 'YES' : '',
    ]),
    facts: {
      total_skus: rows.length,
      below_reorder: below.map((r) => ({
        sku: r.item.sku,
        desc: r.item.desc,
        on_hand: r.item.on_hand,
        reorder_point: r.item.reorder_point,
        days_of_cover: r.daysOfCover,
        is_critical: r.item.is_critical,
      })),
    },
  };
}

async function openPurchaseOrders(): Promise<SectionData> {
  const [pos, grns] = await Promise.all([erp.getPurchaseOrders(), erp.getGoodsReceipts()]);
  const receivedFor = (poId: string, sku: string): number =>
    grns
      .filter((g) => g.po_ref === poId)
      .flatMap((g) => g.received_items)
      .filter((i) => i.sku === sku)
      .reduce((sum, i) => sum + i.qty, 0);

  const open = pos
    .map((po) => {
      const outstanding = po.line_items
        .map((line) => {
          const remaining = Math.max(0, line.qty - receivedFor(po.id, line.sku));
          return { sku: line.sku, remaining, value: r2(remaining * line.unit_price) };
        })
        .filter((l) => l.remaining > 0);
      const outstandingValue = r2(outstanding.reduce((sum, l) => sum + l.value, 0));
      return { po, outstanding, outstandingValue };
    })
    .filter((o) => o.outstanding.length > 0);

  return {
    columns: ['PO', 'Supplier', 'Outstanding items', 'Outstanding value (SAR)'],
    rows: open.map((o) => [
      o.po.id,
      o.po.supplier,
      o.outstanding.map((l) => `${l.sku} ×${l.remaining}`).join(', '),
      o.outstandingValue.toFixed(2),
    ]),
    facts: {
      open_po_count: open.length,
      total_outstanding_sar: r2(open.reduce((sum, o) => sum + o.outstandingValue, 0)),
      open_pos: open.map((o) => ({ id: o.po.id, supplier: o.po.supplier, outstanding_sar: o.outstandingValue })),
    },
  };
}

async function monthlyPoGrn(): Promise<SectionData> {
  const [pos, grns] = await Promise.all([erp.getPurchaseOrders(), erp.getGoodsReceipts()]);
  const priceBySku = new Map(pos.flatMap((po) => po.line_items.map((l) => [l.sku, l.unit_price] as const)));
  const poTotal = r2(pos.reduce((sum, po) => sum + po.total, 0));
  const receivedValue = r2(
    grns
      .flatMap((g) => g.received_items)
      .reduce((sum, item) => sum + item.qty * (priceBySku.get(item.sku) ?? 0), 0)
  );
  return {
    columns: ['Measure', 'Value'],
    rows: [
      ['Purchase orders issued', pos.length],
      ['PO value (SAR)', poTotal.toFixed(2)],
      ['Goods receipts', grns.length],
      ['Received value (SAR)', receivedValue.toFixed(2)],
      ['Outstanding value (SAR)', r2(poTotal - receivedValue).toFixed(2)],
    ],
    facts: {
      po_count: pos.length,
      po_value_sar: poTotal,
      grn_count: grns.length,
      received_value_sar: receivedValue,
      outstanding_value_sar: r2(poTotal - receivedValue),
    },
  };
}

async function kpiSummary(): Promise<SectionData> {
  const events = readKpiEvents();
  const counts = new Map<string, number>();
  for (const e of events) counts.set(e.event_type, (counts.get(e.event_type) ?? 0) + 1);
  const sorted = [...counts.entries()].sort((a, b) => b[1] - a[1]);
  return {
    columns: ['Event type', 'Count'],
    rows: sorted.map(([type, count]) => [type, count]),
    facts: { total_events: events.length, by_type: Object.fromEntries(sorted) },
  };
}
