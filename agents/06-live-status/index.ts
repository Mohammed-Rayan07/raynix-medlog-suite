// Agent 06 — Live Stock & Delivery Status: extends Agent 1 with real lookups.
// A status query arrives via the desk (P1) → deterministic lookup against the
// live stock + delivery API (shared erp adapter) → answer grounded in those
// records → returned through the desk's own comms + LLM layer. Registered
// into the desk as a plug-in tool; the desk runs fully without it.
import { MODE } from '../../shared/config/env';
import * as llm from '../../shared/adapters/llm';
import { logKpi } from '../../shared/lib/kpi';
import { info } from '../../shared/lib/logger';
import type { InboundMessage, Language } from '../../shared/types/index';
import { registerStatusTool } from '../01-complaint-delivery-desk/index';
import { buildFacts, draftStatusReply, formatDeterministicAnswer } from './answer';
import { loadAgentFixture } from './config';
import { lookupStatus } from './lookup';
import type { StatusTool, StatusToolResult } from './types';

export { buildFacts, draftStatusReply, formatDeterministicAnswer } from './answer';
export { liveStatusConfig } from './config';
export { lookupStatus } from './lookup';

export const liveStatusTool: StatusTool = {
  name: 'live-status (P6)',
  async answer(msg: InboundMessage, outlet: string, language: Language): Promise<StatusToolResult | null> {
    // TODO(LIVE): trips + inventory come from the ERP/WMS delivery-tracking
    // and stock APIs via the shared erp adapter (ERP_BASE_URL, ERP_API_KEY).
    const lookup = await lookupStatus(msg.body, outlet);

    // Decline rather than guess: ERP down, nothing resolved, or the customer
    // quoted a reference we cannot verify — the desk's safe paths take over.
    if (lookup.erpUnavailable || lookup.kinds.length === 0 || lookup.unresolvedRefs.length > 0) {
      const reason = lookup.erpUnavailable
        ? 'erp_unavailable'
        : lookup.unresolvedRefs.length > 0
          ? `unresolved_refs:${lookup.unresolvedRefs.join(',')}`
          : 'nothing_resolved';
      info('livestatus', `${msg.id}: declining live answer (${reason}).`);
      await logKpi('status_lookup_declined', { meta: { message_id: msg.id, reason } });
      return null;
    }

    const facts = buildFacts(lookup.trips, lookup.items);
    const reply = await draftStatusReply(msg.id, msg.body, language, facts, lookup.trips, lookup.items);
    return { reply, facts, kinds: lookup.kinds };
  },
};

/** Plug this agent into the desk (P1). MODE=mock also registers canned LLM output. */
export function registerLiveStatus(): void {
  if (MODE === 'mock') {
    llm.registerMockResponses(loadAgentFixture<Record<string, string>>('llm_responses.json'));
  }
  registerStatusTool(liveStatusTool);
}

// Operational sanity check: answer one query from the command line, e.g.
//   tsx agents/06-live-status/index.ts "Any update on TRIP-302?" "Sunrise Pharmacy — Jeddah"
if (require.main === module) {
  const body = process.argv[2] ?? 'Any update on TRIP-302?';
  const outlet = process.argv[3] ?? '';
  lookupStatus(body, outlet)
    .then((lookup) => {
      if (lookup.kinds.length === 0 || lookup.unresolvedRefs.length > 0 || lookup.erpUnavailable) {
        console.log('No live answer (would fall back to the desk KB / a human):', JSON.stringify(lookup, null, 2));
        return;
      }
      console.log('Facts:');
      for (const f of buildFacts(lookup.trips, lookup.items)) console.log(`  - ${f}`);
      console.log('\nDeterministic answer (en):', formatDeterministicAnswer(lookup.trips, lookup.items, 'en'));
      console.log('Deterministic answer (ar):', formatDeterministicAnswer(lookup.trips, lookup.items, 'ar'));
    })
    .catch((err) => {
      console.error('Lookup failed:', err);
      process.exit(1);
    });
}
