// LLM classification steps (intent + severity) with strict-JSON parsing and
// safe fallbacks: unparseable intent degrades to OTHER (routed to a human),
// unavailable severity defaults to CRITICAL — healthcare-grade caution.
import * as llm from '../../shared/adapters/llm';
import { detectLanguage } from '../../shared/lib/language';
import { warn } from '../../shared/lib/logger';
import { intentClassifierPrompt, severityClassifierPrompt } from '../../shared/prompts/complaint-desk';
import type { InboundMessage } from '../../shared/types/index';
import type { IntentResult, SeverityResult, TicketCategory, TicketFields } from './types';

const CATEGORIES: TicketCategory[] = ['late_delivery', 'wrong_item', 'short_excess', 'other'];

export async function classifyIntent(msg: InboundMessage): Promise<IntentResult> {
  // Deterministic script detection is the source of truth for language; the
  // classifier's language field is informational only.
  const language = detectLanguage(msg.body);
  try {
    const raw = await llm.complete({
      prompt: intentClassifierPrompt(msg.body),
      maxTokens: 200,
      mockKey: `intent:${msg.id}`,
    });
    const parsed = parseJsonBlock(raw) as { intent?: string; category?: string };
    if (parsed.intent === 'FAQ_STATUS' || parsed.intent === 'OTHER') {
      return { intent: parsed.intent, category: null, language };
    }
    if (parsed.intent === 'COMPLAINT') {
      const category = CATEGORIES.includes(parsed.category as TicketCategory)
        ? (parsed.category as TicketCategory)
        : 'other';
      return { intent: 'COMPLAINT', category, language };
    }
    throw new Error(`unexpected intent "${String(parsed.intent)}"`);
  } catch (err) {
    warn('desk:classify', `Intent classification failed for ${msg.id}, routing to a human (OTHER): ${String(err)}`);
    return { intent: 'OTHER', category: null, language };
  }
}

export async function classifySeverity(ticket: TicketFields, outlet: string): Promise<SeverityResult> {
  const caseSummary = JSON.stringify({
    outlet,
    channel: ticket.channel,
    category: ticket.category,
    message: ticket.message,
  });
  try {
    const raw = await llm.complete({
      prompt: severityClassifierPrompt(caseSummary),
      maxTokens: 300,
      mockKey: `severity:${ticket.source_message_id}`,
    });
    const parsed = parseJsonBlock(raw) as { severity?: string; reason?: string };
    if (parsed.severity === 'critical' || parsed.severity === 'routine') {
      return { severity: parsed.severity, reason: parsed.reason ?? '' };
    }
    throw new Error(`unexpected severity "${String(parsed.severity)}"`);
  } catch (err) {
    warn('desk:classify', `Severity check failed for ticket on ${ticket.source_message_id}: ${String(err)}`);
    return {
      severity: 'critical',
      reason: 'Severity classifier unavailable — defaulting to critical so a human reviews it (healthcare-grade caution).',
    };
  }
}

/** Extract the first JSON object from an LLM reply (tolerates code fences). */
export function parseJsonBlock(text: string): unknown {
  const start = text.indexOf('{');
  const end = text.lastIndexOf('}');
  if (start === -1 || end <= start) throw new Error(`no JSON object in LLM reply: ${text.slice(0, 120)}`);
  return JSON.parse(text.slice(start, end + 1));
}
