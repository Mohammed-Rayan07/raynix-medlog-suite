// Scheduled check-ins out, driver replies in. Sending goes through the
// WhatsApp adapter; a per-driver send failure never stops the round.
import * as whatsapp from '../../shared/adapters/whatsapp';
import * as llm from '../../shared/adapters/llm';
import { MODE } from '../../shared/config/env';
import { parseJsonBlock } from '../../shared/lib/json';
import { logKpi } from '../../shared/lib/kpi';
import { warn } from '../../shared/lib/logger';
import { withFallback } from '../../shared/lib/retry';
import { driverReplyParserPrompt } from '../../shared/prompts/driver-checkin';
import { getActiveTrips, getDriverByDriverId } from './board';
import { loadAgentFixture, loadTemplates } from './config';
import type { DriverReply, ParsedReply, TripFields } from './types';

/** WhatsApp every driver with an active, undelivered trip. */
export async function sendCheckIns(): Promise<number> {
  const template = loadTemplates().checkin_question;
  const active = await getActiveTrips();
  let sent = 0;
  for (const record of active) {
    const trip = record.fields as TripFields;
    const driver = await getDriverByDriverId(trip.driver_id);
    if (!driver) {
      warn('checkin', `No driver on roster for ${trip.trip_id} (${trip.driver_id}) — skipping check-in.`);
      continue;
    }
    const text = template.replace(/\{driver\}/g, driver.name).replace(/\{trip_id\}/g, trip.trip_id);
    const ok = await withFallback(
      `checkin.send.${trip.trip_id}`,
      async () => {
        await whatsapp.sendMessage(driver.phone, text);
        return true;
      },
      false
    );
    if (!ok) continue;
    await logKpi('checkin_sent', { meta: { trip_id: trip.trip_id, driver_id: trip.driver_id } });
    sent++;
  }
  return sent;
}

/** Inbound driver replies. Mock reads the fixture cycle. */
export async function receiveDriverReplies(): Promise<DriverReply[]> {
  if (MODE === 'mock') {
    return loadAgentFixture<DriverReply[]>('driver_replies.json');
  }
  // TODO(LIVE): driver replies arrive on the WhatsApp webhook (same receiver
  // as the desk — WHATSAPP_API_KEY, WHATSAPP_PHONE_ID); map inbound messages
  // from driver numbers to DriverReply and feed them into this cycle.
  warn('checkin', 'Live driver replies require the WhatsApp webhook receiver (see TODO(LIVE) in agents/04-driver-checkin/checkin.ts).');
  return [];
}

/** Claude parses the informal reply; anything unparseable degrades to unknown. */
export async function parseDriverReply(reply: DriverReply): Promise<ParsedReply> {
  try {
    const raw = await llm.complete({
      prompt: driverReplyParserPrompt(reply.trip_id, reply.body),
      maxTokens: 200,
      mockKey: `checkin_parse:${reply.id}`,
    });
    const parsed = parseJsonBlock(raw) as { status?: string; delay_min?: unknown; note?: unknown };
    if (parsed.status === 'en_route' || parsed.status === 'delayed' || parsed.status === 'delivered' || parsed.status === 'unknown') {
      const delayMin = Number(parsed.delay_min);
      return {
        status: parsed.status,
        delay_min: Number.isFinite(delayMin) && delayMin > 0 ? Math.round(delayMin) : 0,
        note: String(parsed.note ?? ''),
      };
    }
    throw new Error(`unexpected status "${String(parsed.status)}"`);
  } catch (err) {
    warn('checkin', `Could not parse reply ${reply.id} ("${reply.body.slice(0, 40)}"): ${String(err)}`);
    return { status: 'unknown', delay_min: 0, note: 'Reply could not be parsed — flagged for the coordinator.' };
  }
}
