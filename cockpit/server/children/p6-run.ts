// Child entry for P6 "after": a fresh process with the live-status tool
// plugged into the desk.
//
// Started by cockpit/server/child.ts with one JSON argument. It registers the
// desk's and P6's canned model output, plugs the tool in exactly as
// registerLiveStatus() does, runs one desk message, and prints the capture
// envelope on a marked line. Nothing here re-implements agent behaviour — the
// process boundary exists only because registerStatusTool() cannot be undone.
import * as llm from '../../../shared/adapters/llm';
import * as store from '../../../shared/adapters/store';
import type { InboundMessage } from '../../../shared/types/index';
import { deskConfig } from '../../../agents/01-complaint-delivery-desk/config';
import { processMessage, registerDeskMockLlm } from '../../../agents/01-complaint-delivery-desk/index';
import { registerLiveStatus } from '../../../agents/06-live-status/index';
import { ENVELOPE_MARKER } from '../child';
import { p6MockLlm } from '../presets/p6';
import { capture } from '../runtime';

interface Payload {
  message: InboundMessage;
  now: string;
  subjectHints?: string[];
}

async function main(): Promise<void> {
  const raw = process.argv[2];
  if (raw === undefined) throw new Error('Missing payload argument.');
  const payload = JSON.parse(raw) as Payload;
  const now = new Date(payload.now);

  registerDeskMockLlm();
  registerLiveStatus(); // the one-way plug-in, in a process that can afford it
  // This is a fresh process, so the bridge's registrations do not carry over:
  // the cockpit's own P6 presets must register their canned output here too.
  llm.registerMockResponses(p6MockLlm);

  const T = deskConfig.tables;
  const envelope = await capture(
    async () => ({
      message: payload.message,
      outcome: await processMessage(payload.message, now),
      tickets: await store.listRecords(T.tickets),
      escalations: await store.listRecords(T.escalations),
    }),
    { at: payload.now, ...(payload.subjectHints !== undefined ? { subjectHints: payload.subjectHints } : {}) }
  );

  process.stdout.write(`\n${ENVELOPE_MARKER}${JSON.stringify(envelope)}\n`);
}

main().catch((err: unknown) => {
  console.error(`[p6-child] ${String(err)}`);
  process.exit(1);
});
