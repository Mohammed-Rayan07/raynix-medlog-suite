// Shared type definitions for the Raynix Medical-Logistics AI Agent Suite.
// Data shapes follow the models in docs/SPEC.md.

export type Mode = 'mock' | 'live';
export type Language = 'ar' | 'en';
export type Channel = 'whatsapp' | 'email';

/** Result of an outbound send through a comms adapter. */
export interface SendResult {
  id: string;
  status: 'sent';
  channel: Channel;
  to: string;
}

/** An inbound customer message, normalized across channels. */
export interface InboundMessage {
  id: string;
  channel: Channel;
  from: string;
  name: string;
  body: string;
  subject?: string;
  received_at: string;
}

/** A KPI event row, as logged by shared/lib/logger and read by the dashboard. */
export interface KpiEvent {
  id: string;
  event_type: string;
  ticket_id?: string;
  value?: number;
  meta?: Record<string, unknown>;
  timestamp: string;
}

/** A generic record in the data store (Airtable-shaped: id + fields). */
export interface StoreRecord<T = Record<string, unknown>> {
  id: string;
  created_at: string;
  updated_at: string;
  fields: T;
}

/** An escalation sent to a human manager via the notifier. */
export interface EscalationNotice {
  reason: string;
  summary: string;
  severity?: 'critical' | 'routine';
  ticket_id?: string;
}

export interface NotifyResult {
  channel: Channel | 'console';
  ok: boolean;
  detail: string;
}

// ─── ERP / WMS read models ───────────────────────────────────────────────────

export interface LineItem {
  sku: string;
  desc: string;
  qty: number;
  unit_price: number;
  line_total: number;
}

export interface InventoryItem {
  sku: string;
  desc: string;
  on_hand: number;
  reorder_point: number;
  is_critical: boolean;
}

export interface ConsumptionRate {
  sku: string;
  avg_daily_use: number;
  updated_at: string;
}

export interface PurchaseOrder {
  id: string;
  supplier: string;
  line_items: LineItem[];
  total: number;
  status: string;
}

export interface GoodsReceipt {
  id: string;
  po_ref: string;
  received_items: { sku: string; qty: number }[];
  received_at: string;
}

export interface Trip {
  id: string;
  driver_id: string;
  driver_name: string;
  outlet: string;
  eta: string;
  status: 'en_route' | 'delayed' | 'delivered';
  last_checkin: string | null;
}

// ─── Document repository / audit models (P7) ─────────────────────────────────

/** One indexed document in the repository (DocIndex in the SPEC data model). */
export interface DocIndexEntry {
  id: string;
  doc_type: string;
  title: string;
  location: string;
  /** Expiry date (YYYY-MM-DD); null = does not expire (e.g. SOPs, lists). */
  valid_until: string | null;
}

/** One scheduled audit from the compliance calendar. */
export interface ScheduledAudit {
  id: string;
  audit_type: string;
  auditor: string;
  /** Audit date (YYYY-MM-DD). */
  scheduled_for: string;
}

// ─── Recall models (P8) ──────────────────────────────────────────────────────

/** An inbound recall notice from the recall-notice source (SFDA/supplier). */
export interface RecallNotice {
  id: string;
  product: string;
  batch: string;
  severity: 'critical' | 'routine';
  /** Acknowledgement deadline (ISO timestamp; SFDA windows are 24–72h). */
  deadline: string;
  /** Handling instructions carried by the notice itself (bilingual content). */
  instructions: { en: string; ar: string };
  /** Outlets that received the affected batch, per the notice source. */
  affected_outlet_ids: string[];
}
