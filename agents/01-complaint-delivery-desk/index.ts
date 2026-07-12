// Agent 01 — Complaint & Delivery Desk: entry point. One desk cycle pulls
// inbound from every channel, processes each message (a single failure never
// crashes the loop), then runs due follow-ups.
import * as email from '../../shared/adapters/email';
import * as whatsapp from '../../shared/adapters/whatsapp';
import { withFallback } from '../../shared/lib/retry';
import type { InboundMessage } from '../../shared/types/index';
import { processMessage, registerDeskMockLlm } from './desk';
import { followUpOpenTickets } from './tickets';
import type { CycleReport, ProcessOutcome } from './types';

export { processMessage, registerDeskMockLlm, registerStatusTool } from './desk';
export { ackEscalation, followUpOpenTickets, resolveTicket } from './tickets';
export { deskConfig } from './config';

export async function runDeskCycle(now = new Date()): Promise<CycleReport> {
  const fromWhatsApp = await withFallback<InboundMessage[]>(
    'desk.receive.whatsapp',
    () => whatsapp.receiveMessages(),
    []
  );
  const fromEmail = await withFallback<InboundMessage[]>('desk.receive.email', () => email.receiveEmails(), []);

  const outcomes: ProcessOutcome[] = [];
  for (const msg of [...fromWhatsApp, ...fromEmail]) {
    const outcome = await withFallback<ProcessOutcome>(
      `desk.process.${msg.id}`,
      () => processMessage(msg, now),
      { messageId: msg.id, intent: 'OTHER', action: 'failed' }
    );
    outcomes.push(outcome);
  }

  const followUpsSent = await followUpOpenTickets(now);
  return { outcomes, followUpsSent };
}

// Operational entry: `tsx agents/01-complaint-delivery-desk/index.ts`
if (require.main === module) {
  registerDeskMockLlm();
  runDeskCycle()
    .then((report) => {
      console.log(`Desk cycle done: ${report.outcomes.length} message(s), ${report.followUpsSent} follow-up(s).`);
    })
    .catch((err) => {
      console.error('Desk cycle failed:', err);
      process.exit(1);
    });
}
