// Answer formatting: deterministic code turns resolved records into facts and
// a safe bilingual fallback; the desk's LLM layer (P1) only phrases the final
// reply and is instructed to use ONLY these facts.
import * as llm from '../../shared/adapters/llm';
import { warn } from '../../shared/lib/logger';
import { liveStatusResponderPrompt } from '../../shared/prompts/live-status';
import type { InventoryItem, Language, Trip } from '../../shared/types/index';
import { liveStatusConfig, loadAgentFixture } from './config';

interface Templates {
  delivery: {
    status: Record<Trip['status'], Record<Language, string>>;
    line: Record<Language, string>;
    eta: Record<Language, string>;
  };
  stock: {
    in_stock: Record<Language, string>;
    low_stock: Record<Language, string>;
  };
  greeting: Record<Language, string>;
  closing: Record<Language, string>;
}

const fmtTime = (iso: string): string => `${iso.slice(0, 16).replace('T', ' ')} UTC`;

/** English fact lines the LLM answer is grounded in (also kept for audit). */
export function buildFacts(trips: Trip[], items: InventoryItem[]): string[] {
  const facts: string[] = [];
  for (const t of trips.slice(0, liveStatusConfig.maxTripsPerAnswer)) {
    facts.push(
      `Delivery ${t.id} to ${t.outlet}: status=${t.status}, ETA ${fmtTime(t.eta)}, driver ${t.driver_name}` +
        (t.last_checkin ? `, last check-in ${fmtTime(t.last_checkin)}.` : ', no check-in yet.')
    );
  }
  for (const i of items.slice(0, liveStatusConfig.maxItemsPerAnswer)) {
    // Availability wording only — reorder points and criticality are internal.
    const level = i.on_hand < i.reorder_point ? 'LOW STOCK (below reorder level)' : 'in stock';
    facts.push(`Item ${i.sku} (${i.desc}): ${i.on_hand} units on hand — ${level}.`);
  }
  return facts;
}

/**
 * Deterministic bilingual answer built purely from templates + records. Used
 * as the reply when the LLM is unavailable — facts are safe to state as-is.
 */
export function formatDeterministicAnswer(trips: Trip[], items: InventoryItem[], language: Language): string {
  const t = loadAgentFixture<Templates>('templates.json');
  const lines: string[] = [t.greeting[language]];
  for (const trip of trips.slice(0, liveStatusConfig.maxTripsPerAnswer)) {
    const status = t.delivery.status[trip.status][language];
    let line = t.delivery.line[language].replace('{trip}', trip.id).replace('{outlet}', trip.outlet).replace('{status}', status);
    if (trip.status !== 'delivered') line += t.delivery.eta[language].replace('{eta}', fmtTime(trip.eta));
    lines.push(`${line}.`);
  }
  for (const item of items.slice(0, liveStatusConfig.maxItemsPerAnswer)) {
    const template = item.on_hand < item.reorder_point ? t.stock.low_stock : t.stock.in_stock;
    lines.push(template[language].replace('{desc}', item.desc).replace('{on_hand}', String(item.on_hand)));
  }
  lines.push(t.closing[language]);
  return lines.join(' ');
}

/** Phrase the reply via the desk's LLM layer, falling back to the template answer. */
export async function draftStatusReply(
  messageId: string,
  body: string,
  language: Language,
  facts: string[],
  trips: Trip[],
  items: InventoryItem[]
): Promise<string> {
  try {
    return await llm.complete({
      prompt: liveStatusResponderPrompt({ language, facts: facts.join('\n'), message: body }),
      maxTokens: 600,
      mockKey: `status:${messageId}`,
    });
  } catch (err) {
    warn('livestatus', `LLM unavailable for ${messageId}, using deterministic answer: ${String(err)}`);
    return formatDeterministicAnswer(trips, items, language);
  }
}
