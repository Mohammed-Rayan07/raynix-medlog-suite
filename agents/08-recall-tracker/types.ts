// Data shapes for the Recall & Acknowledgement Tracker, matching the P8 data
// model in docs/SPEC.md (Recalls, Outlets, Acknowledgements).
import type { Channel, Language } from '../../shared/types/index';

export interface OutletContact {
  channel: Channel;
  address: string; // phone (whatsapp) or email address
  language: Language;
}

/** One outlet from the contact list (Outlets in the SPEC data model). */
export interface OutletRecord {
  id: string;
  name: string;
  contacts: OutletContact[];
}

export interface RecallFields extends Record<string, unknown> {
  recall_id: string;
  product: string;
  batch: string;
  severity: 'critical' | 'routine';
  deadline: string;
  affected_outlet_ids: string[];
  /** Escalation dedupe state — set once when each escalation fires. */
  pre_deadline_escalated_at: string | null;
  overdue_escalated_at: string | null;
}

export type AckStatus = 'sent' | 'ack' | 'overdue';

export interface AckFields extends Record<string, unknown> {
  recall_id: string;
  outlet_id: string;
  outlet_name: string;
  status: AckStatus;
  sent_at: string;
  ack_at: string | null;
  /** Channels the notice actually reached (redundant dispatch). */
  channels: string[];
}

export interface RecallCycleReport {
  recallsIngested: number;
  noticesDispatched: number;
  preDeadlineEscalations: number;
  markedOverdue: number;
  /** Outlet ids in a notice that are missing from the contact list (surfaced). */
  unknownOutletIds: string[];
  trackerPath: string;
}
