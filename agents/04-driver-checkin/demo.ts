// P4 demo — a full check-in cycle on synthetic trips in MODE=mock: on-time
// Arabic reply, English delay reply, unparseable reply, and an overdue trip
// with no reply. Run with: npm run demo:checkin
import { MODE } from '../../shared/config/env';
import * as store from '../../shared/adapters/store';
import { detectLanguage } from '../../shared/lib/language';
import { clearKpiEvents, readKpiEvents } from '../../shared/lib/logger';
import { checkinConfig } from './config';
import { registerCheckinMockLlm, runCheckInCycle } from './index';
import type { CheckInFields, DriverFields, TripFields } from './types';

let passed = 0;
let failed = 0;

function check(name: string, condition: boolean, detail = ''): void {
  if (condition) {
    passed++;
    console.log(`  ✅ ${name}${detail ? ` — ${detail}` : ''}`);
  } else {
    failed++;
    console.error(`  ❌ ${name}${detail ? ` — ${detail}` : ''}`);
  }
}

function section(title: string): void {
  console.log(`\n── ${title} ${'─'.repeat(Math.max(0, 60 - title.length))}`);
}

async function main(): Promise<void> {
  console.log('Raynix MedLog Suite — P4 Driver Check-in & Delay demo');
  console.log(`MODE=${MODE}`);
  if (MODE !== 'mock') {
    console.error('This demo is meant to run in MODE=mock (set MODE=mock in .env).');
    process.exit(1);
  }

  const T = checkinConfig.tables;
  for (const table of Object.values(T)) await store.resetTable(table);
  await store.resetTable('KPI_Events');
  clearKpiEvents();
  registerCheckinMockLlm();

  // Two extra synthetic trips beyond the dispatch feed: one that will get an
  // unparseable reply, one already overdue with no reply at all.
  const inject = (fields: TripFields) => store.createRecord(T.trips, fields);
  await inject({
    trip_id: 'TRIP-998',
    driver_id: 'DRV-17',
    driver_name: 'Saad Al-Dossari',
    outlet: 'مستوصف الشفاء — الدمام',
    eta: '2026-07-12T07:00:00Z',
    status: 'en_route',
    last_checkin: null,
    delay_min: null,
    note: '',
  });
  await inject({
    trip_id: 'TRIP-999',
    driver_id: 'DRV-16',
    driver_name: 'Khalid Al-Otaibi',
    outlet: 'City Care Clinic — Khobar',
    eta: '2026-07-12T10:00:00Z',
    status: 'en_route',
    last_checkin: null,
    delay_min: null,
    note: '',
  });

  section('1. Check-in cycle (simulated now = 2026-07-12 08:00Z)');
  const now = new Date('2026-07-12T08:00:00Z');
  const report = await runCheckInCycle(now);
  check('3 dispatch trips synced onto the board', report.tripsOnBoard === 3);
  const boardTrips = await store.listRecords(T.trips);
  check('Board holds 5 trips (3 dispatch + 2 injected)', boardTrips.length === 5);
  check('4 check-ins sent (delivered TRIP-303 skipped)', report.checkInsSent === 4);
  check('3 replies processed', report.repliesProcessed === 3);

  section('2. Board updates from parsed replies');
  const byTripId = new Map(boardTrips.map((r) => [(r.fields as TripFields).trip_id, r.fields as TripFields]));
  const t301 = byTripId.get('TRIP-301');
  check('TRIP-301 (Arabic reply): still en_route, check-in recorded', t301?.status === 'en_route' && t301.last_checkin === '2026-07-12T07:55:00Z');
  const t302 = byTripId.get('TRIP-302');
  check('TRIP-302 (English reply): delayed +45 min', t302?.status === 'delayed' && t302.delay_min === 45);
  const t303 = byTripId.get('TRIP-303');
  check('Delivered TRIP-303 untouched', t303?.status === 'delivered');
  const t999 = byTripId.get('TRIP-999');
  check('TRIP-999 ("👍"): status NOT guessed, handed to coordinator', t999?.status === 'en_route' && report.unparsedReplies === 1);

  section('3. Overdue detection (no reply, ETA + grace exceeded)');
  const t998 = byTripId.get('TRIP-998');
  check('TRIP-998 auto-flagged delayed (60 min past 07:00 ETA)', t998?.status === 'delayed' && t998.delay_min === 60 && report.overdueFlagged === 1);

  section('4. CheckIns log + driver roster');
  const checkIns = await store.listRecords(T.checkIns);
  const checkInFields = checkIns.map((c) => c.fields as CheckInFields);
  check('3 CheckIns recorded with raw_reply + parsed_status', checkIns.length === 3 && checkInFields.every((f) => f.raw_reply.length > 0 && f.parsed_status.length > 0));
  const drivers = await store.listRecords(T.drivers);
  check('5 drivers on the roster', drivers.length === 5);
  const drv14 = drivers.map((d) => d.fields as DriverFields).find((d) => d.driver_id === 'DRV-14');
  check('Driver active_trips maintained', drv14 !== undefined && drv14.active_trips.includes('TRIP-302'));

  section('5. Alerts + bilingual outlet notices (KPI log)');
  const events = readKpiEvents();
  const count = (t: string) => events.filter((e) => e.event_type === t).length;
  check('checkin_sent x4', count('checkin_sent') === 4);
  check('checkin_parsed x2, checkin_unparsed x1', count('checkin_parsed') === 2 && count('checkin_unparsed') === 1);
  check('trip_delayed x2 (reply + overdue)', count('trip_delayed') === 2);
  check('coordinator_alerted x3 (delay, unparseable, overdue)', count('coordinator_alerted') === 3);
  check('outlet_notified x2 (Sunrise EN, الشفاء AR)', count('outlet_notified') === 2);
  const arNotice = events.find((e) => e.event_type === 'outlet_notified' && (e.meta as { trip_id?: string } | undefined)?.trip_id === 'TRIP-998');
  check('Arabic outlet notified in Arabic', (arNotice?.meta as { language?: string } | undefined)?.language === 'ar');
  check('Arabic-language detection sanity', detectLanguage('عزيزي فريق مستوصف الشفاء') === 'ar');

  console.log(`\n${'═'.repeat(64)}`);
  if (failed === 0) {
    console.log(`✅ ALL GREEN — ${passed} checks passed in MODE=${MODE}.`);
  } else {
    console.error(`❌ ${failed} check(s) failed, ${passed} passed.`);
  }
  process.exit(failed === 0 ? 0 : 1);
}

main().catch((err) => {
  console.error('Demo crashed:', err);
  process.exit(1);
});
