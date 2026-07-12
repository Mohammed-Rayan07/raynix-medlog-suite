// Agent 04 — Driver Check-in & Delay: entry point. One cycle: sync the board
// from dispatch → check in with every active driver → parse replies and
// update the board → auto-flag overdue trips → alerts + outlet notices.
// A single bad reply or channel never crashes the cycle.
import * as llm from '../../shared/adapters/llm';
import { MODE } from '../../shared/config/env';
import { withFallback } from '../../shared/lib/retry';
import { syncBoardFromDispatch, syncDrivers } from './board';
import { parseDriverReply, receiveDriverReplies, sendCheckIns } from './checkin';
import { loadAgentFixture } from './config';
import { applyReply, detectOverdueTrips } from './delays';
import type { CycleReport } from './types';

export { syncBoardFromDispatch, syncDrivers, getBoardTrips } from './board';
export { checkinConfig } from './config';

/** MODE=mock: register this agent's canned Claude outputs for its fixtures. */
export function registerCheckinMockLlm(): void {
  if (MODE === 'mock') {
    llm.registerMockResponses(loadAgentFixture<Record<string, string>>('llm_responses.json'));
  }
}

export async function runCheckInCycle(now = new Date()): Promise<CycleReport> {
  const tripsOnBoard = await syncBoardFromDispatch();
  await syncDrivers();

  const checkInsSent = await sendCheckIns();

  const replies = await withFallback('checkin.receive', () => receiveDriverReplies(), []);
  let repliesProcessed = 0;
  let unparsedReplies = 0;
  let delaysFlagged = 0;
  for (const reply of replies) {
    const handled = await withFallback(
      `checkin.reply.${reply.id}`,
      async () => {
        const parsed = await parseDriverReply(reply);
        await applyReply(reply, parsed);
        if (parsed.status === 'unknown') unparsedReplies++;
        if (parsed.status === 'delayed') delaysFlagged++;
        return true;
      },
      false
    );
    if (handled) repliesProcessed++;
  }

  const overdueFlagged = await detectOverdueTrips(now);

  return {
    tripsOnBoard,
    checkInsSent,
    repliesProcessed,
    unparsedReplies,
    delaysFlagged: delaysFlagged + overdueFlagged,
    overdueFlagged,
    outletNoticesSent: delaysFlagged + overdueFlagged, // one notice per delay (when outlet contact exists)
  };
}

// Operational entry: `tsx agents/04-driver-checkin/index.ts` (scheduled)
if (require.main === module) {
  registerCheckinMockLlm();
  runCheckInCycle()
    .then((r) => {
      console.log(
        `Check-in cycle done: ${r.checkInsSent} check-in(s), ${r.repliesProcessed} reply(ies), ${r.delaysFlagged} delay(s) flagged.`
      );
    })
    .catch((err) => {
      console.error('Check-in cycle failed:', err);
      process.exit(1);
    });
}
