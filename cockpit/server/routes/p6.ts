// P6 — Live Stock & Delivery Status. This agent is a plug-in for the desk
// (P1), so a query is always a real desk message; the only difference between
// "before" and "after" is whether the live-status tool is registered in the
// process handling it.
//
//   /p6/ask with withTool=false  → runs here, in a bridge that never registers
//                                  P6, so the desk's own safe path is genuine.
//   /p6/ask with withTool=true   → runs in a fresh child process that plugs the
//                                  tool in first (registerStatusTool is one-way).
import * as erp from '../../../shared/adapters/erp';
import * as store from '../../../shared/adapters/store';
import type { InboundMessage } from '../../../shared/types/index';
import { deskConfig, loadAgentFixture as loadDeskFixture } from '../../../agents/01-complaint-delivery-desk/config';
import { processMessage } from '../../../agents/01-complaint-delivery-desk/index';
import type { ContactFields } from '../../../agents/01-complaint-delivery-desk/types';
import { lookupStatus } from '../../../agents/06-live-status/lookup';
import { runInChild } from '../child';
import { get, post, HttpError, type Route } from '../http';
import { p6Presets } from '../presets/p6';
import { capture } from '../runtime';
import { clockFrom } from './common';

const T = deskConfig.tables;

function subjectHints(inboundSubject?: string): string[] {
  const hints = ['Ticket update'];
  hints.push(inboundSubject !== undefined && inboundSubject !== '' ? `Re: ${inboundSubject}` : 'Re: Your message');
  return hints;
}

let customSeq = 0;

export const p6Routes: Route[] = [
  get('/p6/board', async () => ({
    presets: p6Presets,
    // What the lookup layer can actually see, so the UI can show the records
    // an answer was grounded in.
    trips: await erp.getTrips(),
    inventory: await erp.getInventory(),
    tickets: await store.listRecords(T.tickets),
    contacts: await store.listRecords(T.contacts),
  })),

  // Same deterministic restart as the P1 tab: this agent rides on the desk.
  post('/p6/seed', async () =>
    capture(async () => {
      for (const table of [T.tickets, T.escalations, T.contacts, T.processedMessages]) {
        await store.resetTable(table);
      }
      const contacts = loadDeskFixture<ContactFields[]>('contacts.json');
      for (const contact of contacts) await store.createRecord(T.contacts, contact);
      return { seededContacts: contacts.length };
    })
  ),

  /**
   * The deterministic half on its own: which references and bilingual terms the
   * lookup extracted, and what they resolved to in the live records. No LLM,
   * no store writes — this is the layer that decides whether P6 may answer.
   */
  post('/p6/lookup', async (ctx) => {
    const { body, outlet } = await ctx.body<{ body?: string; outlet?: string }>();
    if (body === undefined || body.trim() === '') throw new HttpError(400, 'A message body is required.');
    return capture(async () => ({
      body,
      outlet: outlet ?? '',
      lookup: await lookupStatus(body, outlet ?? ''),
    }));
  }),

  /** One status query through the desk, with or without the plug-in. */
  post('/p6/ask', async (ctx) => {
    const input = await ctx.body<{
      id?: string;
      body?: string;
      channel?: 'whatsapp' | 'email';
      from?: string;
      name?: string;
      subject?: string;
      receivedAt?: string;
      now?: string;
      withTool?: boolean;
    }>();

    const body = (input.body ?? '').trim();
    if (body === '') throw new HttpError(400, 'A message body is required.');
    const channel = input.channel === 'email' ? 'email' : 'whatsapp';
    const now = clockFrom(input.now);

    const message: InboundMessage = {
      id: input.id !== undefined && input.id !== '' ? input.id : `ck-status-${++customSeq}`,
      channel,
      from: input.from ?? (channel === 'email' ? 'walk-in@raynix-mock.example' : '+966500999000'),
      name: input.name ?? 'Walk-in contact',
      body,
      ...(channel === 'email' ? { subject: input.subject ?? 'Status question from the cockpit' } : {}),
      received_at: input.receivedAt ?? now.toISOString(),
    };

    if (input.withTool === true) {
      return runInChild('cockpit/server/children/p6-run.ts', {
        message,
        now: now.toISOString(),
        subjectHints: subjectHints(message.subject),
      });
    }

    return capture(
      async () => ({
        message,
        outcome: await processMessage(message, now),
        tickets: await store.listRecords(T.tickets),
        escalations: await store.listRecords(T.escalations),
      }),
      { subjectHints: subjectHints(message.subject), at: now.toISOString() }
    );
  }),
];
