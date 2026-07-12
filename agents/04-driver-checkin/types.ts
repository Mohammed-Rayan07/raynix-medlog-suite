// Data shapes for the Driver Check-in & Delay Agent, matching the P4 data
// model in docs/SPEC.md (Drivers, Trips, CheckIns).
import type { Language } from '../../shared/types/index';

export type TripStatus = 'en_route' | 'delayed' | 'delivered';
export type ParsedStatus = TripStatus | 'unknown';

export interface DriverFields extends Record<string, unknown> {
  driver_id: string;
  name: string;
  phone: string;
  active_trips: string[];
}

/** A row on the delivery board (the Trips table). */
export interface TripFields extends Record<string, unknown> {
  trip_id: string;
  driver_id: string;
  driver_name: string;
  outlet: string;
  eta: string;
  status: TripStatus;
  last_checkin: string | null;
  delay_min: number | null;
  note: string;
}

export interface CheckInFields extends Record<string, unknown> {
  trip_id: string;
  raw_reply: string;
  parsed_status: ParsedStatus;
  at: string;
}

/** An inbound driver reply (WhatsApp webhook live; fixture in mock). */
export interface DriverReply {
  id: string;
  trip_id: string;
  driver_id: string;
  body: string;
  at: string;
}

export interface ParsedReply {
  status: ParsedStatus;
  delay_min: number;
  note: string;
}

export interface OutletContact {
  outlet: string;
  phone: string;
  language_pref: Language;
}

export interface CycleReport {
  tripsOnBoard: number;
  checkInsSent: number;
  repliesProcessed: number;
  unparsedReplies: number;
  delaysFlagged: number;
  overdueFlagged: number;
  outletNoticesSent: number;
}
