// Data shapes for the Live Stock & Delivery Status Agent (P6). The customer
// query itself arrives through Agent 1's desk (InboundMessage); these types
// cover the deterministic lookup layer on top of the ERP read models.
import type { InventoryItem, Trip } from '../../shared/types/index';
import type { StatusKind } from '../01-complaint-delivery-desk/types';

export type { StatusKind, StatusTool, StatusToolResult } from '../01-complaint-delivery-desk/types';

/** Bilingual term → SKU mapping (content is data-driven, per the SPEC). */
export interface ProductTerm {
  sku: string;
  terms: string[];
}

/** Bilingual keyword sets that mark a message as a delivery or stock query. */
export interface StatusTerms {
  delivery: string[];
  stock: string[];
}

/** What the deterministic lookup resolved from the live ERP/WMS data. */
export interface LookupResult {
  trips: Trip[];
  items: InventoryItem[];
  /**
   * References the customer quoted that the connected systems cannot resolve
   * (unknown trip/SKU codes, or order/invoice refs with no live API yet).
   * Any unresolved reference sends the whole query to a human — never guess.
   */
  unresolvedRefs: string[];
  kinds: StatusKind[];
  /** True when a needed ERP call failed; the tool then declines to answer. */
  erpUnavailable: boolean;
}
