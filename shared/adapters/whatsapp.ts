// WhatsApp adapter — mock + live. All WhatsApp traffic in the suite goes
// through this file; no agent calls a WhatsApp API directly.
import { MODE, optionalEnv, requireEnv } from '../config/env';
import { loadFixture } from '../lib/fixtures';
import { info, warn } from '../lib/logger';
import { withRetry } from '../lib/retry';
import type { InboundMessage, SendResult } from '../types/index';

/** Send a WhatsApp text message. */
export async function sendMessage(to: string, body: string): Promise<SendResult> {
  if (MODE === 'mock') {
    info('mock:whatsapp', `-> ${to}: ${body}`);
    return { id: `mock-wa-${Date.now()}`, status: 'sent', channel: 'whatsapp', to };
  }
  return liveWhatsAppSend(to, body);
}

/** Receive pending inbound WhatsApp messages. */
export async function receiveMessages(): Promise<InboundMessage[]> {
  if (MODE === 'mock') {
    return loadFixture<InboundMessage[]>('whatsapp_inbound.json');
  }
  // TODO(LIVE): live inbound WhatsApp is webhook-driven, not polled. Point your
  // provider's webhook (360dialog/Twilio) at a small HTTP receiver that maps
  // payloads to InboundMessage and feeds the agent loop. Needs WHATSAPP_API_KEY,
  // WHATSAPP_PHONE_ID, WHATSAPP_PROVIDER in .env.
  warn('whatsapp', 'Live inbound WhatsApp requires a webhook receiver (see TODO(LIVE) in shared/adapters/whatsapp.ts). Returning no messages.');
  return [];
}

// TODO(LIVE): outbound send via 360dialog (default) — needs WHATSAPP_API_KEY in
// .env. For Twilio or Meta Cloud API set WHATSAPP_PROVIDER and use
// WHATSAPP_PHONE_ID, adding a branch below.
async function liveWhatsAppSend(to: string, body: string): Promise<SendResult> {
  const provider = optionalEnv('WHATSAPP_PROVIDER', '360dialog');
  if (provider !== '360dialog') {
    throw new Error(
      `WHATSAPP_PROVIDER "${provider}" is not wired yet — add its send branch in shared/adapters/whatsapp.ts (TODO(LIVE)).`
    );
  }
  const apiKey = requireEnv('WHATSAPP_API_KEY');
  return withRetry('whatsapp.sendMessage', async () => {
    const res = await fetch('https://waba-v2.360dialog.io/messages', {
      method: 'POST',
      headers: { 'D360-API-KEY': apiKey, 'Content-Type': 'application/json' },
      body: JSON.stringify({
        messaging_product: 'whatsapp',
        recipient_type: 'individual',
        to,
        type: 'text',
        text: { body },
      }),
    });
    if (!res.ok) {
      throw new Error(`WhatsApp send failed: HTTP ${res.status} ${await res.text()}`);
    }
    const json = (await res.json()) as { messages?: { id?: string }[] };
    return {
      id: json.messages?.[0]?.id ?? `wa-${Date.now()}`,
      status: 'sent' as const,
      channel: 'whatsapp' as const,
      to,
    };
  });
}
