// Ticket/contact/escalation operations against the data store, plus KPI
// logging. Every desk KPI goes to BOTH the JSONL event log (dashboard) and
// the KPI_Events table (SPEC data model).
import * as store from '../../shared/adapters/store';
import * as notifier from '../../shared/adapters/notifier';
import * as email from '../../shared/adapters/email';
import * as whatsapp from '../../shared/adapters/whatsapp';
import { logKpiEvent } from '../../shared/lib/logger';
import { withFallback } from '../../shared/lib/retry';
import type { InboundMessage, Language, StoreRecord } from '../../shared/types/index';
import { deskConfig, loadTemplates } from './config';
import type { ContactFields, EscalationFields, SeverityResult, TicketFields } from './types';

const T = deskConfig.tables;

export interface KpiInput {
  ticket_id?: string;
  value?: number;
  meta?: Record<string, unknown>;
}

/** Log a KPI event to the JSONL log and mirror it into the KPI_Events table. */
export async function logKpi(event_type: string, data: KpiInput = {}): Promise<void> {
  const event = logKpiEvent(event_type, data);
  await store.createRecord(T.kpiEvents, {
    event_type,
    ticket_id: data.ticket_id ?? null,
    value: data.value ?? null,
    timestamp: event.timestamp,
  });
}

/** Find the contact matching a message's phone/email, creating it if new. */
export async function upsertContact(msg: InboundMessage, language: Language): Promise<StoreRecord> {
  const existing = await store.listRecords(T.contacts, (r) => {
    const fields = r.fields as ContactFields;
    return fields.phone === msg.from || fields.email === msg.from;
  });
  const first = existing[0];
  if (first) return first;
  const fields: ContactFields = {
    name: msg.name,
    outlet: msg.name,
    phone: msg.channel === 'whatsapp' ? msg.from : '',
    email: msg.channel === 'email' ? msg.from : '',
    language_pref: language,
  };
  return store.createRecord(T.contacts, fields);
}

export async function openTicket(fields: TicketFields): Promise<StoreRecord> {
  const ticket = await store.createRecord(T.tickets, fields);
  await logKpi('ticket_opened', {
    ticket_id: ticket.id,
    meta: { category: fields.category, channel: fields.channel, language: fields.language },
  });
  return ticket;
}

/** Record the received→first-reply time on the ticket (response_time_sec). */
export async function markFirstResponse(ticketId: string, receivedAt: string, sentAt: Date): Promise<number> {
  const seconds = Math.max(0, Math.round((sentAt.getTime() - new Date(receivedAt).getTime()) / 1000));
  await store.updateRecord(T.tickets, ticketId, { response_time_sec: seconds });
  await logKpi('first_response_sent', { ticket_id: ticketId, value: seconds });
  return seconds;
}

/** Escalate a critical ticket: record it, notify the manager, mark the ticket. */
export async function escalateTicket(
  ticket: StoreRecord,
  severity: SeverityResult,
  outlet: string,
  now: Date
): Promise<StoreRecord> {
  const fields = ticket.fields as TicketFields;
  const summary = `${outlet} — ${fields.category} (${fields.channel}): ${fields.message.slice(0, 140)}`;
  const escalationFields: EscalationFields = {
    ticket_id: ticket.id,
    reason: severity.reason,
    summary,
    notified_at: now.toISOString(),
    ack_at: null,
  };
  const escalation = await store.createRecord(T.escalations, escalationFields);
  await notifier.notifyManager({
    reason: severity.reason,
    summary,
    severity: 'critical',
    ticket_id: ticket.id,
  });
  await store.updateRecord(T.tickets, ticket.id, { status: 'escalated', severity: 'critical' });
  await logKpi('ticket_escalated', { ticket_id: ticket.id, meta: { reason: severity.reason } });
  return escalation;
}

/** Record the manager's acknowledgment of an escalation. */
export async function ackEscalation(escalationId: string, at: Date): Promise<void> {
  await store.updateRecord(T.escalations, escalationId, { ack_at: at.toISOString() });
  const escalation = await store.getRecord(T.escalations, escalationId);
  const ticketId = (escalation?.fields as EscalationFields | undefined)?.ticket_id;
  await logKpi('escalation_acked', ticketId !== undefined ? { ticket_id: ticketId } : {});
}

/**
 * Auto follow-up until resolved: nudge the customer on every open routine
 * ticket whose last activity is older than the configured interval.
 */
export async function followUpOpenTickets(now: Date): Promise<number> {
  const intervalMs = deskConfig.followUpIntervalHours * 3600 * 1000;
  const due = await store.listRecords(T.tickets, (r) => {
    const f = r.fields as TicketFields;
    if (f.status !== 'open' || f.severity !== 'routine') return false;
    const lastActivity = new Date(f.last_followup_at ?? f.created_at).getTime();
    return now.getTime() - lastActivity >= intervalMs;
  });

  const templates = loadTemplates();
  let sent = 0;
  for (const ticket of due) {
    const f = ticket.fields as TicketFields;
    const text = templates.followup[f.language].replace('{ticket_id}', ticket.id);
    const delivered = await withFallback(
      `desk.followup.${ticket.id}`,
      async () => {
        if (f.channel === 'whatsapp') await whatsapp.sendMessage(f.contact, text);
        else await email.sendEmail({ to: f.contact, subject: `Ticket update ${ticket.id}`, body: text });
        return true;
      },
      false
    );
    if (!delivered) continue; // channel failure must never crash the loop
    await store.updateRecord(T.tickets, ticket.id, { last_followup_at: now.toISOString() });
    await logKpi('followup_sent', { ticket_id: ticket.id });
    sent++;
  }
  return sent;
}

/** Close a ticket and log the total resolution time as a KPI. */
export async function resolveTicket(ticketId: string, now: Date): Promise<StoreRecord> {
  const ticket = await store.getRecord(T.tickets, ticketId);
  if (!ticket) throw new Error(`Ticket ${ticketId} not found`);
  const f = ticket.fields as TicketFields;
  const resolutionSec = Math.max(0, Math.round((now.getTime() - new Date(f.created_at).getTime()) / 1000));
  const updated = await store.updateRecord(T.tickets, ticketId, {
    status: 'resolved',
    resolved_at: now.toISOString(),
  });
  await logKpi('ticket_resolved', { ticket_id: ticketId, value: resolutionSec });
  return updated;
}

// ─── Idempotency: never process the same inbound message twice ───────────────

export async function wasProcessed(messageId: string): Promise<boolean> {
  const hits = await store.listRecords(T.processedMessages, (r) => r.fields['message_id'] === messageId);
  return hits.length > 0;
}

export async function markProcessed(messageId: string): Promise<void> {
  await store.createRecord(T.processedMessages, { message_id: messageId, processed_at: new Date().toISOString() });
}
