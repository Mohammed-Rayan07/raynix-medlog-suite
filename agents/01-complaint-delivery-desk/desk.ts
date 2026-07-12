// The desk pipeline — SPEC P1 flow: inbound → detect language → classify
// intent → (FAQ: answer from KB | complaint: ticket + ack + severity →
// escalate or follow up) → KPI events. LLM only classifies and drafts;
// routing, matching, and math are deterministic code.
import { MODE } from '../../shared/config/env';
import * as llm from '../../shared/adapters/llm';
import { info } from '../../shared/lib/logger';
import { withFallback } from '../../shared/lib/retry';
import type { InboundMessage } from '../../shared/types/index';
import { classifyIntent, classifySeverity } from './classify';
import { loadAgentFixture, loadTemplates } from './config';
import { findKbSnippets, loadKb } from './kb';
import { draftReply, sendReply } from './respond';
import {
  escalateTicket,
  logKpi,
  markFirstResponse,
  markProcessed,
  openTicket,
  upsertContact,
  wasProcessed,
} from './tickets';
import type { ContactFields, ProcessOutcome, StatusTool, TicketFields } from './types';

/** MODE=mock: register this agent's canned Claude outputs for its fixtures. */
export function registerDeskMockLlm(): void {
  if (MODE === 'mock') {
    llm.registerMockResponses(loadAgentFixture<Record<string, string>>('llm_responses.json'));
  }
}

// Optional live-status tool (P6 plugs in here). When none is registered the
// desk answers status queries from the KB exactly as before — the enterprise
// data source is a plug-in enhancement, never a dependency.
let statusTool: StatusTool | null = null;

export function registerStatusTool(tool: StatusTool): void {
  statusTool = tool;
  info('desk', `Live-status tool registered: ${tool.name}.`);
}

export async function processMessage(msg: InboundMessage, now: Date): Promise<ProcessOutcome> {
  if (await wasProcessed(msg.id)) {
    info('desk', `Skipping ${msg.id} — already processed.`);
    return { messageId: msg.id, intent: 'OTHER', action: 'skipped_duplicate' };
  }
  await logKpi('message_received', { meta: { message_id: msg.id, channel: msg.channel } });

  const { intent, category, language } = await classifyIntent(msg);
  const contact = await upsertContact(msg, language);
  const outlet = (contact.fields as ContactFields).outlet;
  info('desk', `${msg.id} [${msg.channel}/${language}] intent=${intent}${category ? ` category=${category}` : ''} (${outlet})`);

  let outcome: ProcessOutcome;

  if (intent === 'COMPLAINT') {
    const ticketFields: TicketFields = {
      channel: msg.channel,
      contact: msg.from,
      contact_id: contact.id,
      language,
      category: category ?? 'other',
      severity: 'routine',
      status: 'open',
      message: msg.body,
      source_message_id: msg.id,
      created_at: msg.received_at,
      resolved_at: null,
      response_time_sec: null,
      last_followup_at: null,
    };
    const ticket = await openTicket(ticketFields);

    // Empathetic acknowledgment, grounded in KB policy facts.
    const kb = await loadKb();
    const snippets = findKbSnippets(kb, msg.body, language);
    const reply = await draftReply(msg, language, snippets);
    await sendReply(msg, reply);
    await markFirstResponse(ticket.id, msg.received_at, now);

    const severity = await classifySeverity(ticketFields, outlet);
    if (severity.severity === 'critical') {
      await escalateTicket(ticket, severity, outlet, now);
      outcome = { messageId: msg.id, intent, action: 'ticket_escalated', ticketId: ticket.id, replyPreview: reply };
    } else {
      outcome = { messageId: msg.id, intent, action: 'ticket_opened', ticketId: ticket.id, replyPreview: reply };
    }
  } else if (intent === 'FAQ_STATUS') {
    // Live lookup first when a status tool is plugged in (P6); a tool failure
    // or an unresolvable query falls back to the KB path below.
    const live = statusTool
      ? await withFallback(`desk.status.${msg.id}`, () => statusTool!.answer(msg, outlet, language), null)
      : null;
    if (live) {
      await sendReply(msg, live.reply);
      await logKpi('status_answered_live', {
        meta: { message_id: msg.id, language, tool: statusTool!.name, kinds: live.kinds },
      });
      info('desk', `${msg.id} answered from live ${live.kinds.join('+')} data (${live.facts.length} record(s)).`);
      await markProcessed(msg.id);
      return { messageId: msg.id, intent, action: 'status_answered', replyPreview: live.reply };
    }

    const kb = await loadKb();
    const snippets = findKbSnippets(kb, msg.body, language);
    if (snippets.length > 0) {
      const reply = await draftReply(msg, language, snippets);
      await sendReply(msg, reply);
      await logKpi('faq_answered', { meta: { message_id: msg.id, language } });
      outcome = { messageId: msg.id, intent, action: 'faq_answered', replyPreview: reply };
    } else {
      // No KB coverage — never invent policy: safe ack + tracked ticket for a human.
      outcome = await routeToTeam(msg, language, contact.id, now, 'kb_miss');
    }
  } else {
    outcome = await routeToTeam(msg, language, contact.id, now, 'other_intent');
  }

  await markProcessed(msg.id);
  return outcome;
}

/**
 * Cautious path for OTHER intents and KB misses: acknowledge with a safe
 * bilingual template and open a routine ticket so nothing is lost.
 */
async function routeToTeam(
  msg: InboundMessage,
  language: 'ar' | 'en',
  contactId: string,
  now: Date,
  why: string
): Promise<ProcessOutcome> {
  const ack = loadTemplates().other_ack[language];
  await sendReply(msg, ack);
  const ticket = await openTicket({
    channel: msg.channel,
    contact: msg.from,
    contact_id: contactId,
    language,
    category: 'other',
    severity: 'routine',
    status: 'open',
    message: msg.body,
    source_message_id: msg.id,
    created_at: msg.received_at,
    resolved_at: null,
    response_time_sec: null,
    last_followup_at: null,
  });
  await markFirstResponse(ticket.id, msg.received_at, now);
  await logKpi('routed_to_team', { ticket_id: ticket.id, meta: { message_id: msg.id, why } });
  return { messageId: msg.id, intent: 'OTHER', action: 'routed_to_team', ticketId: ticket.id, replyPreview: ack };
}
