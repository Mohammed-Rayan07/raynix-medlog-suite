// Deterministic query resolution against the live ERP/WMS read adapter:
// extract references + bilingual product/status terms from the message, then
// match them to trips (delivery API) and inventory (stock API). No LLM here —
// the LLM only phrases the final answer.
import * as erp from '../../shared/adapters/erp';
import { withFallback } from '../../shared/lib/retry';
import type { InventoryItem, Trip } from '../../shared/types/index';
import { loadAgentFixture } from './config';
import type { LookupResult, ProductTerm, StatusKind, StatusTerms } from './types';

const TRIP_REF = /\bTRIP-\d+\b/gi;
const SKU_REF = /\bSKU-[A-Z0-9]+(?:-[A-Z0-9]+)*\b/gi;
// Order/invoice/receipt refs customers quote but the ERP read adapter has no
// endpoint for — always unresolved, so a human answers them (never guess).
// TODO(LIVE): if the client's ERP exposes a sales-order/invoice status API,
// add it to shared/adapters/erp.ts (ERP_BASE_URL, ERP_API_KEY) and resolve
// these here instead of routing to a human.
const UNSUPPORTED_REF = /\b(?:SO|PO|INV|GRN)-\d+\b/gi;

/**
 * Resolve a status query from live data. Cautious by design: if the customer
 * quoted any reference we cannot fully resolve, the lookup reports it and the
 * tool declines, handing the whole query to a human.
 */
export async function lookupStatus(body: string, outlet: string): Promise<LookupResult> {
  const tokens = tokenize(body);
  const statusTerms = loadAgentFixture<StatusTerms>('status_terms.json');
  const productTerms = loadAgentFixture<ProductTerm[]>('product_terms.json');

  const tripRefs = matchRefs(body, TRIP_REF);
  const skuRefs = matchRefs(body, SKU_REF);
  const unresolvedRefs = matchRefs(body, UNSUPPORTED_REF);
  const wantsDelivery = tripRefs.length > 0 || hasAnyTerm(tokens, statusTerms.delivery);
  const productSkus = matchProducts(tokens, productTerms);
  const wantsStock = skuRefs.length > 0 || (productSkus.length > 0 && hasAnyTerm(tokens, statusTerms.stock));

  let trips: Trip[] = [];
  let items: InventoryItem[] = [];
  let erpUnavailable = false;

  if (wantsDelivery) {
    const board = await withFallback<Trip[] | null>('livestatus.erp.trips', () => erp.getTrips(), null);
    if (board === null) {
      erpUnavailable = true;
    } else if (tripRefs.length > 0) {
      trips = board.filter((t) => tripRefs.includes(t.id.toUpperCase()));
      unresolvedRefs.push(...tripRefs.filter((ref) => !trips.some((t) => t.id.toUpperCase() === ref)));
    } else {
      // No explicit trip ref: the customer is asking about their own outlet.
      trips = board.filter((t) => sameOutlet(t.outlet, outlet));
    }
  }

  if (wantsStock) {
    const inventory = await withFallback<InventoryItem[] | null>(
      'livestatus.erp.inventory',
      () => erp.getInventory(),
      null
    );
    if (inventory === null) {
      erpUnavailable = true;
    } else {
      const targetSkus = new Set([...skuRefs, ...productSkus]);
      items = inventory.filter((i) => targetSkus.has(i.sku.toUpperCase()));
      unresolvedRefs.push(...skuRefs.filter((ref) => !items.some((i) => i.sku.toUpperCase() === ref)));
    }
  }

  const kinds: StatusKind[] = [];
  if (trips.length > 0) kinds.push('delivery');
  if (items.length > 0) kinds.push('stock');
  return { trips, items, unresolvedRefs: [...new Set(unresolvedRefs)], kinds, erpUnavailable };
}

function matchRefs(body: string, pattern: RegExp): string[] {
  return [...new Set((body.toUpperCase().match(pattern) ?? []).map((r) => r.toUpperCase()))];
}

function matchProducts(tokens: string[], productTerms: ProductTerm[]): string[] {
  return productTerms
    .filter((p) => p.terms.some((term) => tokens.some((t) => tokensMatch(normalizeToken(term.toLowerCase()), t))))
    .map((p) => p.sku.toUpperCase());
}

function hasAnyTerm(tokens: string[], terms: string[]): boolean {
  return terms.some((term) => tokens.some((t) => tokensMatch(normalizeToken(term.toLowerCase()), t)));
}

/** Outlet match tolerant of branch suffixes ("Al-Noor Clinic — Riyadh"). */
function sameOutlet(a: string, b: string): boolean {
  if (b.trim() === '') return false;
  const na = a.trim().toLowerCase();
  const nb = b.trim().toLowerCase();
  return na === nb || na.includes(nb) || nb.includes(na);
}

// ─── Tokenization (same approach as the desk's KB matcher) ───────────────────

function tokenize(text: string): string[] {
  return (text.toLowerCase().match(/[\p{L}\p{N}]+/gu) ?? []).map(normalizeToken).filter((t) => t.length >= 2);
}

/** Light Arabic normalization: strip diacritics/tatweel, unify alef/yaa, drop "ال". */
function normalizeToken(token: string): string {
  let t = token
    .replace(/[ً-ْـ]/g, '')
    .replace(/[أإآ]/g, 'ا')
    .replace(/ى/g, 'ي');
  if (t.startsWith('ال') && t.length > 4) t = t.slice(2);
  return t;
}

/** Exact match, or shared stem for tokens of 3+ chars (handles AR/EN affixes). */
function tokensMatch(a: string, b: string): boolean {
  if (a === b) return true;
  if (a.length >= 3 && b.length >= 3) return a.startsWith(b) || b.startsWith(a);
  return false;
}
