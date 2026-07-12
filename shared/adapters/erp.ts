// ERP/WMS read adapter — the OPTIONAL enterprise data module. Agents that can
// run without it (e.g. P1) must not require it; agents that need it (P2, P5,
// P6) read inventory, consumption, POs, GRNs, and trips only through here.
import { MODE, requireEnv } from '../config/env';
import { loadFixture } from '../lib/fixtures';
import { withRetry } from '../lib/retry';
import type {
  ConsumptionRate,
  GoodsReceipt,
  InventoryItem,
  PurchaseOrder,
  Trip,
} from '../types/index';

/** Current stock levels per SKU. */
export async function getInventory(): Promise<InventoryItem[]> {
  if (MODE === 'mock') return loadFixture<InventoryItem[]>('erp_inventory.json');
  return liveErpGet<InventoryItem[]>('/inventory');
}

/** Average daily consumption per SKU. */
export async function getConsumption(): Promise<ConsumptionRate[]> {
  if (MODE === 'mock') return loadFixture<ConsumptionRate[]>('erp_consumption.json');
  return liveErpGet<ConsumptionRate[]>('/consumption');
}

/** Open/recent purchase orders. */
export async function getPurchaseOrders(): Promise<PurchaseOrder[]> {
  if (MODE === 'mock') return loadFixture<PurchaseOrder[]>('erp_pos.json');
  return liveErpGet<PurchaseOrder[]>('/purchase-orders');
}

/** Goods receipt notes. */
export async function getGoodsReceipts(): Promise<GoodsReceipt[]> {
  if (MODE === 'mock') return loadFixture<GoodsReceipt[]>('erp_grns.json');
  return liveErpGet<GoodsReceipt[]>('/goods-receipts');
}

/** Active delivery trips (dispatch board). */
export async function getTrips(): Promise<Trip[]> {
  if (MODE === 'mock') return loadFixture<Trip[]>('erp_trips.json');
  return liveErpGet<Trip[]>('/trips');
}

// TODO(LIVE): needs ERP_BASE_URL + ERP_API_KEY in .env. The endpoint paths
// above are placeholders — adjust them to the client's real ERP/WMS export API
// (or point them at a scheduled folder-drop parser) during deployment.
async function liveErpGet<T>(endpoint: string): Promise<T> {
  const baseUrl = requireEnv('ERP_BASE_URL').replace(/\/$/, '');
  const apiKey = requireEnv('ERP_API_KEY');
  return withRetry(`erp.GET ${endpoint}`, async () => {
    const res = await fetch(`${baseUrl}${endpoint}`, {
      headers: { Authorization: `Bearer ${apiKey}`, Accept: 'application/json' },
    });
    if (!res.ok) {
      throw new Error(`ERP GET ${endpoint} failed: HTTP ${res.status} ${await res.text()}`);
    }
    return (await res.json()) as T;
  });
}
