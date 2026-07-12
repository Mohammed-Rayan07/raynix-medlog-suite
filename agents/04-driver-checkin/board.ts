// The delivery board: Trips + Drivers tables, synced from the dispatch
// source (the ERP read adapter). Dispatch owns trip/ETA/outlet facts;
// check-ins own status + last_checkin.
import * as erp from '../../shared/adapters/erp';
import * as store from '../../shared/adapters/store';
import { MODE } from '../../shared/config/env';
import type { StoreRecord } from '../../shared/types/index';
import { checkinConfig, loadAgentFixture } from './config';
import type { DriverFields, TripFields, TripStatus } from './types';

const T = checkinConfig.tables;

/** Pull trips from dispatch and upsert the board (never clobbers check-in state). */
export async function syncBoardFromDispatch(): Promise<number> {
  const dispatchTrips = await erp.getTrips();
  const existing = await store.listRecords(T.trips);
  const byTripId = new Map(existing.map((r) => [(r.fields as TripFields).trip_id, r]));

  for (const trip of dispatchTrips) {
    const current = byTripId.get(trip.id);
    if (current) {
      // Dispatch facts may move (revised ETA, reassigned driver); keep the
      // board's own status/last_checkin/delay state.
      await store.updateRecord(T.trips, current.id, {
        driver_id: trip.driver_id,
        driver_name: trip.driver_name,
        outlet: trip.outlet,
        eta: trip.eta,
      });
    } else {
      const fields: TripFields = {
        trip_id: trip.id,
        driver_id: trip.driver_id,
        driver_name: trip.driver_name,
        outlet: trip.outlet,
        eta: trip.eta,
        status: trip.status as TripStatus,
        last_checkin: trip.last_checkin,
        delay_min: null,
        note: '',
      };
      await store.createRecord(T.trips, fields);
    }
  }
  return dispatchTrips.length;
}

/** Load driver roster and recompute each driver's active trips. */
export async function syncDrivers(): Promise<number> {
  // Roster is content: fixture in mock. TODO(LIVE): pull the roster from the
  // dispatch system (ERP_BASE_URL, ERP_API_KEY) or maintain it in the Drivers
  // table of the Airtable base.
  const roster = MODE === 'mock'
    ? loadAgentFixture<{ driver_id: string; name: string; phone: string }[]>('drivers.json')
    : (await store.listRecords(T.drivers)).map((r) => r.fields as DriverFields);

  const trips = await store.listRecords(T.trips);
  const activeByDriver = new Map<string, string[]>();
  for (const record of trips) {
    const f = record.fields as TripFields;
    if (f.status === 'delivered') continue;
    activeByDriver.set(f.driver_id, [...(activeByDriver.get(f.driver_id) ?? []), f.trip_id]);
  }

  const existing = await store.listRecords(T.drivers);
  const byDriverId = new Map(existing.map((r) => [(r.fields as DriverFields).driver_id, r]));
  for (const driver of roster) {
    const fields: DriverFields = {
      driver_id: driver.driver_id,
      name: driver.name,
      phone: driver.phone,
      active_trips: activeByDriver.get(driver.driver_id) ?? [],
    };
    const current = byDriverId.get(driver.driver_id);
    if (current) await store.updateRecord(T.drivers, current.id, fields);
    else await store.createRecord(T.drivers, fields);
  }
  return roster.length;
}

export async function getBoardTrips(): Promise<StoreRecord[]> {
  return store.listRecords(T.trips);
}

export async function getActiveTrips(): Promise<StoreRecord[]> {
  return store.listRecords(T.trips, (r) => (r.fields as TripFields).status !== 'delivered');
}

export async function findTripByTripId(tripId: string): Promise<StoreRecord | null> {
  const hits = await store.listRecords(T.trips, (r) => (r.fields as TripFields).trip_id === tripId);
  return hits[0] ?? null;
}

export async function getDriverByDriverId(driverId: string): Promise<DriverFields | null> {
  const hits = await store.listRecords(T.drivers, (r) => (r.fields as DriverFields).driver_id === driverId);
  const first = hits[0];
  return first ? (first.fields as DriverFields) : null;
}
