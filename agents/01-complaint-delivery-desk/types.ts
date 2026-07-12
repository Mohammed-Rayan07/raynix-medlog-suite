// Data shapes for the Complaint & Delivery Desk, matching the P1 data model
// in docs/SPEC.md (Tickets, Contacts, KB_Articles, Escalations, KPI_Events).
import type { Channel, InboundMessage, Language } from '../../shared/types/index';

export type Intent = 'FAQ_STATUS' | 'COMPLAINT' | 'OTHER';
export type TicketCategory = 'late_delivery' | 'wrong_item' | 'short_excess' | 'other';
export type TicketSeverity = 'critical' | 'routine';
export type TicketStatus = 'open' | 'escalated' | 'resolved';

export interface TicketFields extends Record<string, unknown> {
  channel: Channel;
  contact: string; // phone or email the customer wrote from
  contact_id: string;
  language: Language;
  category: TicketCategory;
  severity: TicketSeverity;
  status: TicketStatus;
  message: string;
  source_message_id: string;
  created_at: string;
  resolved_at: string | null;
  response_time_sec: number | null; // received -> first acknowledgment sent
  last_followup_at: string | null;
}

export interface ContactFields extends Record<string, unknown> {
  name: string;
  outlet: string;
  phone: string;
  email: string;
  language_pref: Language;
}

export interface KbArticle {
  id: string;
  question: string;
  answer_en: string;
  answer_ar: string;
  tags: string[];
}

export interface EscalationFields extends Record<string, unknown> {
  ticket_id: string;
  reason: string;
  summary: string;
  notified_at: string;
  ack_at: string | null;
}

export interface IntentResult {
  intent: Intent;
  category: TicketCategory | null;
  language: Language;
}

export interface SeverityResult {
  severity: TicketSeverity;
  reason: string;
}

export type DeskAction =
  | 'faq_answered'
  | 'status_answered'
  | 'ticket_opened'
  | 'ticket_escalated'
  | 'routed_to_team'
  | 'skipped_duplicate'
  | 'failed';

// ─── Status-tool plug-in point (SPEC P6 drops into the desk here) ────────────
// The desk must run fully without a tool registered (P1 standalone rule);
// enterprise data sources are optional plug-in enhancements.

export type StatusKind = 'delivery' | 'stock';

export interface StatusToolResult {
  /** Final customer-facing reply, in the customer's language. */
  reply: string;
  /** The live system records the reply is grounded in (for logs/audit). */
  facts: string[];
  kinds: StatusKind[];
}

export interface StatusTool {
  name: string;
  /** Return null when the query cannot be fully resolved from live data. */
  answer(msg: InboundMessage, outlet: string, language: Language): Promise<StatusToolResult | null>;
}

export interface ProcessOutcome {
  messageId: string;
  intent: Intent;
  action: DeskAction;
  ticketId?: string;
  replyPreview?: string;
}

export interface CycleReport {
  outcomes: ProcessOutcome[];
  followUpsSent: number;
}
