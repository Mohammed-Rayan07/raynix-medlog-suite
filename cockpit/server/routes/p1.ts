// P1 — Complaint & Delivery Desk. Every route calls the desk's own exported
// functions; nothing about triage, ticketing or escalation is reimplemented.
import * as email from '../../../shared/adapters/email';
import * as store from '../../../shared/adapters/store';
import * as whatsapp from '../../../shared/adapters/whatsapp';
import type { InboundMessage } from '../../../shared/types/index';
import { deskConfig, loadAgentFixture } from '../../../agents/01-complaint-delivery-desk/config';
import {
  ackEscalation,
  followUpOpenTickets,
  processMessage,
  resolveTicket,
  runDeskCycle,
} from '../../../agents/01-complaint-delivery-desk/index';
import type { ContactFields } from '../../../agents/01-complaint-delivery-desk/types';
import { get, post, HttpError, type Route } from '../http';
import { p1Presets } from '../presets/p1';
import { capture } from '../runtime';

const T = deskConfig.tables;

/** Email subjects the desk can generate, so the console tap splits them exactly. */
function subjectHints(inboundSubject?: string): string[] {
  const hints = ['Ticket update'];
  if (inboundSubject !== undefined && inboundSubject !== '') hints.push(`Re: ${inboundSubject}`);
  else hints.push('Re: Your message');
  return hints;
}

function clockFrom(value: unknown): Date {
  const iso = typeof value === 'string' && value !== '' ? value : new Date().toISOString();
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) throw new HttpError(400, `Invalid timestamp: ${String(value)}`);
  return date;
}

let customSeq = 0;

export const p1Routes: Route[] = [
  get('/p1/board', async () => ({
    presets: p1Presets,
    // The desk's real inbound sources (mock branch of each adapter).
    inbound: {
      whatsapp: await whatsapp.receiveMessages(),
      email: await email.receiveEmails(),
    },
    tickets: await store.listRecords(T.tickets),
    escalations: await store.listRecords(T.escalations),
    contacts: await store.listRecords(T.contacts),
    followUpIntervalHours: deskConfig.followUpIntervalHours,
  })),

  // Deterministic restart, mirroring the demo's setup: wipe the desk's own
  // tables and re-seed the contact list. The shared KPI log is left alone so
  // the cockpit's cross-tab event feed keeps its history.
  post('/p1/seed', async () =>
    capture(async () => {
      for (const table of [T.tickets, T.escalations, T.contacts, T.processedMessages]) {
        await store.resetTable(table);
      }
      const contacts = loadAgentFixture<ContactFields[]>('contacts.json');
      for (const contact of contacts) await store.createRecord(T.contacts, contact);
      return { seededContacts: contacts.length };
    })
  ),

  /**
   * One inbound message through the real desk pipeline.
   *
   * Preset messages keep their fixture id, because that id is the key their
   * canned model output is registered under — and it is also what makes the
   * desk's idempotency guard visible when the same message is sent twice.
   * Free text gets a fresh id, so it always runs, and always through the
   * cautious path (no canned model output exists for it).
   */
  post('/p1/message', async (ctx) => {
    const input = await ctx.body<{
      id?: string;
      body?: string;
      channel?: 'whatsapp' | 'email';
      from?: string;
      name?: string;
      subject?: string;
      receivedAt?: string;
      now?: string;
    }>();

    const body = (input.body ?? '').trim();
    if (body === '') throw new HttpError(400, 'A message body is required.');
    const channel = input.channel === 'email' ? 'email' : 'whatsapp';
    const now = clockFrom(input.now);

    const message: InboundMessage = {
      id: input.id !== undefined && input.id !== '' ? input.id : `ck-custom-${++customSeq}`,
      channel,
      from: input.from ?? (channel === 'email' ? 'walk-in@raynix-mock.example' : '+966500999000'),
      name: input.name ?? 'Walk-in contact',
      body,
      ...(channel === 'email' ? { subject: input.subject ?? 'Message from the cockpit' } : {}),
      received_at: input.receivedAt ?? now.toISOString(),
    };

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

  // The demo's headline move: pull every channel and process the whole batch.
  post('/p1/cycle', async (ctx) => {
    const { now } = await ctx.body<{ now?: string }>();
    const at = clockFrom(now);
    return capture(
      async () => ({
        report: await runDeskCycle(at),
        tickets: await store.listRecords(T.tickets),
        escalations: await store.listRecords(T.escalations),
      }),
      { subjectHints: subjectHints(), at: at.toISOString() }
    );
  }),

  post('/p1/followups', async (ctx) => {
    const { now } = await ctx.body<{ now?: string }>();
    const at = clockFrom(now);
    return capture(
      async () => ({
        followUpsSent: await followUpOpenTickets(at),
        tickets: await store.listRecords(T.tickets),
      }),
      { subjectHints: subjectHints(), at: at.toISOString() }
    );
  }),

  post('/p1/resolve', async (ctx) => {
    const { ticketId, now } = await ctx.body<{ ticketId?: string; now?: string }>();
    if (ticketId === undefined || ticketId === '') throw new HttpError(400, 'ticketId is required.');
    const at = clockFrom(now);
    return capture(async () => ({
      ticket: await resolveTicket(ticketId, at),
      tickets: await store.listRecords(T.tickets),
    }));
  }),

  post('/p1/ack', async (ctx) => {
    const { escalationId, now } = await ctx.body<{ escalationId?: string; now?: string }>();
    if (escalationId === undefined || escalationId === '') {
      throw new HttpError(400, 'escalationId is required.');
    }
    const at = clockFrom(now);
    return capture(async () => {
      await ackEscalation(escalationId, at);
      return { escalations: await store.listRecords(T.escalations) };
    });
  }),
];
