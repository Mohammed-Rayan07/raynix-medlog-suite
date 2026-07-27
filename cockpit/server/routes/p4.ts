// P4 — Driver Check-in & Delay. Every route calls the agent's own functions:
// the board sync, the check-in round, the reply parser, the delay handler and
// the overdue sweep are all its code, driven at the simulated clock.
import * as store from '../../../shared/adapters/store';
import { getBoardTrips, syncBoardFromDispatch, syncDrivers } from '../../../agents/04-driver-checkin/board';
import { parseDriverReply, receiveDriverReplies, sendCheckIns } from '../../../agents/04-driver-checkin/checkin';
import { checkinConfig, loadAgentFixture, loadTemplates } from '../../../agents/04-driver-checkin/config';
import { applyReply, detectOverdueTrips } from '../../../agents/04-driver-checkin/delays';
import { runCheckInCycle } from '../../../agents/04-driver-checkin/index';
import type { DriverReply, OutletContact, TripFields } from '../../../agents/04-driver-checkin/types';
import { get, post, HttpError, type Route } from '../http';
import { p4Presets } from '../presets/p4';
import { capture } from '../runtime';
import { clockFrom } from './common';

const T = checkinConfig.tables;

/**
 * The two synthetic trips the P4 demo injects beyond the dispatch feed: one
 * that will receive an unparseable reply, one already past its ETA with no
 * reply at all. This is scenario setup (the same rows demo.ts creates), not
 * agent behaviour — everything that happens to them afterwards is the agent's.
 */
const SEED_TRIPS: TripFields[] = [
  {
    trip_id: 'TRIP-998',
    driver_id: 'DRV-17',
    driver_name: 'Saad Al-Dossari',
    outlet: 'مستوصف الشفاء — الدمام',
    eta: '2026-07-12T07:00:00Z',
    status: 'en_route',
    last_checkin: null,
    delay_min: null,
    note: '',
  },
  {
    trip_id: 'TRIP-999',
    driver_id: 'DRV-16',
    driver_name: 'Khalid Al-Otaibi',
    outlet: 'City Care Clinic — Khobar',
    eta: '2026-07-12T10:00:00Z',
    status: 'en_route',
    last_checkin: null,
    delay_min: null,
    note: '',
  },
];

/** Trip ids with a canned outlet notice, so the UI can label the template fallback. */
function cannedNoticeTripIds(): string[] {
  const responses = loadAgentFixture<Record<string, string>>('llm_responses.json');
  return Object.keys(responses)
    .filter((key) => key.startsWith('outlet_notice:'))
    .map((key) => key.slice('outlet_notice:'.length));
}

let customSeq = 0;

export const p4Routes: Route[] = [
  get('/p4/board', async () => ({
    presets: p4Presets,
    trips: await getBoardTrips(),
    drivers: await store.listRecords(T.drivers),
    checkIns: await store.listRecords(T.checkIns),
    // Contact list and roster are content (fixtures in mock).
    outlets: loadAgentFixture<OutletContact[]>('outlets.json'),
    replies: await receiveDriverReplies(),
    cannedNoticeTripIds: cannedNoticeTripIds(),
    templates: loadTemplates(),
    config: {
      delayGraceMin: checkinConfig.delayGraceMin,
      coordinator: checkinConfig.coordinator,
    },
  })),

  // Deterministic restart: wipe the board, re-inject the two scenario trips,
  // then let the agent sync dispatch and the driver roster.
  post('/p4/seed', async () =>
    capture(async () => {
      for (const table of [T.trips, T.drivers, T.checkIns]) await store.resetTable(table);
      for (const trip of SEED_TRIPS) await store.createRecord(T.trips, trip);
      const tripsFromDispatch = await syncBoardFromDispatch();
      const drivers = await syncDrivers();
      return { tripsFromDispatch, drivers, trips: await getBoardTrips() };
    })
  ),

  // The scheduled round: WhatsApp every driver with an active trip.
  post('/p4/checkins', async (ctx) => {
    const { now } = await ctx.body<{ now?: string }>();
    const at = clockFrom(now);
    return capture(
      async () => ({
        checkInsSent: await sendCheckIns(),
        trips: await getBoardTrips(),
      }),
      { at: at.toISOString() }
    );
  }),

  /**
   * One driver reply through the real pipeline: Claude parses it, then the
   * agent applies it to the board and (for a delay) alerts the coordinator and
   * notifies the outlet in its own language.
   *
   * A preset keeps its id, because canned parser output is keyed by reply id.
   * Edited text gets a fresh id, so no canned output exists and the agent takes
   * its real "could not be understood" path.
   */
  post('/p4/reply', async (ctx) => {
    const input = await ctx.body<{
      id?: string;
      tripId?: string;
      driverId?: string;
      body?: string;
      at?: string;
      now?: string;
    }>();
    const body = (input.body ?? '').trim();
    if (body === '') throw new HttpError(400, 'A reply body is required.');
    if (input.tripId === undefined || input.tripId === '') throw new HttpError(400, 'tripId is required.');
    const at = clockFrom(input.at ?? input.now);

    const reply: DriverReply = {
      id: input.id !== undefined && input.id !== '' ? input.id : `ck-reply-${++customSeq}`,
      trip_id: input.tripId,
      driver_id: input.driverId ?? '',
      body,
      at: at.toISOString(),
    };

    return capture(
      async () => {
        const parsed = await parseDriverReply(reply);
        await applyReply(reply, parsed);
        return {
          reply,
          parsed,
          trips: await getBoardTrips(),
          checkIns: await store.listRecords(T.checkIns),
        };
      },
      { at: at.toISOString() }
    );
  }),

  // ETA + grace exceeded with no delivery confirmation → auto-flag + notify.
  post('/p4/overdue', async (ctx) => {
    const { now } = await ctx.body<{ now?: string }>();
    const at = clockFrom(now);
    return capture(
      async () => ({
        overdueFlagged: await detectOverdueTrips(at),
        trips: await getBoardTrips(),
      }),
      { at: at.toISOString() }
    );
  }),

  // The whole cycle: sync, check in, read every reply, sweep for overdue trips.
  post('/p4/cycle', async (ctx) => {
    const { now } = await ctx.body<{ now?: string }>();
    const at = clockFrom(now);
    return capture(
      async () => ({
        report: await runCheckInCycle(at),
        trips: await getBoardTrips(),
        checkIns: await store.listRecords(T.checkIns),
        drivers: await store.listRecords(T.drivers),
      }),
      { at: at.toISOString() }
    );
  }),
];
