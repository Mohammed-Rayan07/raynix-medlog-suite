// Board updates + delay handling. Delay detection is deterministic: a reply
// saying "delayed", or an ETA more than the grace window in the past without
// a delivered confirmation. Every delay alerts the coordinator and drafts a
// bilingual notice to the affected outlet.
import * as store from '../../shared/adapters/store';
import * as llm from '../../shared/adapters/llm';
import * as whatsapp from '../../shared/adapters/whatsapp';
import { detectLanguage } from '../../shared/lib/language';
import { logKpi } from '../../shared/lib/kpi';
import { info, warn } from '../../shared/lib/logger';
import { withFallback } from '../../shared/lib/retry';
import { outletNoticePrompt } from '../../shared/prompts/driver-checkin';
import type { Language, StoreRecord } from '../../shared/types/index';
import { findTripByTripId } from './board';
import { checkinConfig, loadAgentFixture, loadTemplates } from './config';
import type { CheckInFields, DriverReply, OutletContact, ParsedReply, TripFields } from './types';

const T = checkinConfig.tables;

/** Apply a parsed driver reply to the board and record the check-in. */
export async function applyReply(reply: DriverReply, parsed: ParsedReply): Promise<void> {
  const record = await findTripByTripId(reply.trip_id);
  if (!record) {
    warn('checkin', `Reply ${reply.id} references unknown trip ${reply.trip_id} — flagging coordinator.`);
    await alertCoordinator(`Reply about unknown trip ${reply.trip_id}: "${reply.body}"`);
    return;
  }
  const trip = record.fields as TripFields;

  const checkIn: CheckInFields = {
    trip_id: reply.trip_id,
    raw_reply: reply.body,
    parsed_status: parsed.status,
    at: reply.at,
  };
  await store.createRecord(T.checkIns, checkIn);
  await logKpi(parsed.status === 'unknown' ? 'checkin_unparsed' : 'checkin_parsed', {
    meta: { trip_id: reply.trip_id, parsed_status: parsed.status },
  });

  if (parsed.status === 'unknown') {
    // Never guess a trip status — keep the board as-is and hand to a human.
    await store.updateRecord(T.trips, record.id, { last_checkin: reply.at, note: parsed.note });
    await alertCoordinator(
      `Trip ${trip.trip_id} to ${trip.outlet}: driver reply could not be understood ("${reply.body}"). Please call ${trip.driver_name}.`
    );
    return;
  }

  await store.updateRecord(T.trips, record.id, {
    status: parsed.status,
    last_checkin: reply.at,
    delay_min: parsed.status === 'delayed' ? parsed.delay_min : trip.delay_min,
    note: parsed.note,
  });
  info('checkin', `${trip.trip_id} -> ${parsed.status}${parsed.delay_min ? ` (+${parsed.delay_min} min)` : ''}`);

  if (parsed.status === 'delayed') {
    await handleDelay(record, `Driver reports a delay${parsed.delay_min ? ` of ~${parsed.delay_min} minutes` : ''}: ${parsed.note}`, parsed.delay_min);
  }
}

/** Auto-flag en-route trips past ETA + grace with no delivered confirmation. */
export async function detectOverdueTrips(now: Date): Promise<number> {
  const graceMs = checkinConfig.delayGraceMin * 60 * 1000;
  const overdue = await store.listRecords(T.trips, (r) => {
    const f = r.fields as TripFields;
    return f.status === 'en_route' && now.getTime() - new Date(f.eta).getTime() > graceMs;
  });
  for (const record of overdue) {
    const trip = record.fields as TripFields;
    const minutesLate = Math.round((now.getTime() - new Date(trip.eta).getTime()) / 60000);
    await store.updateRecord(T.trips, record.id, {
      status: 'delayed',
      delay_min: minutesLate,
      note: 'Overdue — no delivery confirmation received.',
    });
    info('checkin', `${trip.trip_id} auto-flagged delayed (${minutesLate} min past ETA, no confirmation).`);
    await handleDelay(record, `Trip is ${minutesLate} minutes past its ETA with no delivery confirmation from the driver.`, minutesLate);
  }
  return overdue.length;
}

/** Coordinator alert + Claude-drafted outlet notice (template fallback). */
async function handleDelay(record: StoreRecord, reason: string, delayMin: number): Promise<void> {
  const trip = record.fields as TripFields;
  await logKpi('trip_delayed', { value: delayMin, meta: { trip_id: trip.trip_id, outlet: trip.outlet } });

  await alertCoordinator(
    `⚠ Trip ${trip.trip_id} to ${trip.outlet} (driver ${trip.driver_name}, ETA ${trip.eta}): ${reason}`
  );

  const outlet = findOutletContact(trip.outlet);
  if (!outlet) {
    warn('checkin', `No contact on file for outlet "${trip.outlet}" — notice drafted to log only.`);
    return;
  }
  const notice = await draftOutletNotice(trip, outlet, reason);
  const delivered = await withFallback(
    `checkin.notify.${trip.trip_id}`,
    async () => {
      await whatsapp.sendMessage(outlet.phone, notice);
      return true;
    },
    false
  );
  if (delivered) {
    await logKpi('outlet_notified', { meta: { trip_id: trip.trip_id, outlet: trip.outlet, language: outlet.language_pref } });
  }
}

async function alertCoordinator(text: string): Promise<void> {
  await withFallback(
    'checkin.coordinator',
    async () => {
      await whatsapp.sendMessage(checkinConfig.coordinator.whatsapp, text);
      return true;
    },
    false
  );
  await logKpi('coordinator_alerted', { meta: { summary: text.slice(0, 120) } });
}

async function draftOutletNotice(trip: TripFields, outlet: OutletContact, delayInfo: string): Promise<string> {
  const language: Language = outlet.language_pref;
  const fallback = loadTemplates()
    .outlet_notice_fallback[language].replace(/\{trip_id\}/g, trip.trip_id)
    .replace(/\{outlet\}/g, trip.outlet);
  return withFallback(
    `checkin.notice.${trip.trip_id}`,
    async () => {
      const text = await llm.complete({
        prompt: outletNoticePrompt({ outlet: trip.outlet, language, tripId: trip.trip_id, delayInfo }),
        maxTokens: 300,
        mockKey: `outlet_notice:${trip.trip_id}`,
      });
      if (text.startsWith('[MOCK LLM]')) return fallback;
      // Guard: the notice must be in the outlet's language; otherwise use the template.
      return detectLanguage(text) === language ? text : fallback;
    },
    fallback
  );
}

function findOutletContact(outletName: string): OutletContact | null {
  // Outlet contact list is content: fixture in mock. TODO(LIVE): maintain it
  // in the Contacts table of the Airtable base (AIRTABLE_API_KEY/BASE_ID).
  const outlets = loadAgentFixture<OutletContact[]>('outlets.json');
  return outlets.find((o) => o.outlet === outletName) ?? null;
}
