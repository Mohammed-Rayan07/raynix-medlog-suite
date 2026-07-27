// The cockpit's capture runtime.
//
// Every simulator action in the UI is one real agent call. This module wraps
// that call and returns everything the agent actually did, so the UI never has
// to invent anything:
//
//   result     — the agent function's own return value, untouched
//   outbound   — the WhatsApp/email messages the mock adapters emitted
//   kpiEvents  — the exact delta appended to data/kpi_events.jsonl by this call
//   logs       — the agent's own console trace (shown in the trace drawer)
//   latencyMs  — measured wall time of the agent call
//
// Outbound messages are captured by tapping console during the call: the mock
// branches of shared/adapters/{whatsapp,email}.ts log every send in a fixed
// format. Tapping is used rather than wrapping the adapter exports because the
// TypeScript runtime (esbuild) emits getter-only, non-configurable module
// exports, so they cannot be intercepted — and nothing in shared/ may change.
import { MODE } from '../../shared/config/env';
import { readKpiEvents } from '../../shared/lib/logger';
import type { Channel, KpiEvent } from '../../shared/types/index';

export interface OutboundMessage {
  id: string;
  channel: Channel;
  to: string;
  subject?: string;
  body: string;
  at: string;
}

export type LogLevel = 'log' | 'warn' | 'error';

export interface LogLine {
  level: LogLevel;
  /** Adapter/agent tag when the line is tagged, e.g. "desk" in "[desk] …". */
  tag: string;
  text: string;
}

export interface RunEnvelope<T> {
  result: T;
  outbound: OutboundMessage[];
  kpiEvents: KpiEvent[];
  logs: LogLine[];
  latencyMs: number;
  mode: string;
}

export interface CaptureOptions {
  /**
   * Email subjects the caller already knows (e.g. "Re: <inbound subject>").
   * Used to split the adapter's "-> to | subject: body" line exactly, since
   * both subjects and bodies may contain ": ".
   */
  subjectHints?: string[];
  /**
   * The simulated timestamp this run represents. Captured messages are stamped
   * with it so a conversation reads on one timeline (the agents themselves are
   * given the same instant as "now"); defaults to the real clock.
   */
  at?: string;
}

// ─── Serialization ───────────────────────────────────────────────────────────
// Agent runs share three pieces of global state: the console (tapped here), the
// JSON mock store under data/mock-store/, and data/kpi_events.jsonl. Runs are
// therefore queued, never interleaved — the same way the demos run them.

let chain: Promise<unknown> = Promise.resolve();

export function serialize<T>(fn: () => Promise<T>): Promise<T> {
  const next = chain.then(fn, fn);
  chain = next.then(
    () => undefined,
    () => undefined
  );
  return next;
}

// ─── Console tap ─────────────────────────────────────────────────────────────

const WHATSAPP_LINE = /^\[mock:whatsapp\] -> ([^:]+): ([\s\S]*)$/;
const EMAIL_LINE = /^\[mock:email\] -> ([^|]+) \| ([\s\S]*)$/;
const TAGGED_LINE = /^\[([^\]]+)\]\s?([\s\S]*)$/;

let outboundSeq = 0;

/**
 * Split "subject: body" out of the email adapter's log line. Known subjects win;
 * otherwise a "Re: …" subject is taken up to the last ": " on the first line
 * (the reply case), and anything else splits at the first ": ".
 */
export function splitEmailRest(rest: string, hints: string[] = []): { subject: string; body: string } {
  for (const hint of [...hints].sort((a, b) => b.length - a.length)) {
    if (hint.length > 0 && rest.startsWith(`${hint}: `)) {
      return { subject: hint, body: rest.slice(hint.length + 2) };
    }
  }
  const firstLine = rest.split('\n')[0] ?? rest;
  if (/^re:\s/i.test(rest)) {
    const cut = firstLine.lastIndexOf(': ');
    if (cut > 0) return { subject: rest.slice(0, cut), body: rest.slice(cut + 2) };
  }
  const cut = rest.indexOf(': ');
  if (cut > 0) return { subject: rest.slice(0, cut), body: rest.slice(cut + 2) };
  return { subject: '', body: rest };
}

function toOutbound(text: string, hints: string[], at: string): OutboundMessage | null {
  const wa = WHATSAPP_LINE.exec(text);
  if (wa) {
    const [, to, body] = wa;
    return {
      id: `out-${++outboundSeq}`,
      channel: 'whatsapp',
      to: (to ?? '').trim(),
      body: body ?? '',
      at,
    };
  }
  const em = EMAIL_LINE.exec(text);
  if (em) {
    const [, to, rest] = em;
    const { subject, body } = splitEmailRest(rest ?? '', hints);
    return {
      id: `out-${++outboundSeq}`,
      channel: 'email',
      to: (to ?? '').trim(),
      ...(subject !== '' ? { subject } : {}),
      body,
      at,
    };
  }
  return null;
}

function tapConsole(
  onLine: (level: LogLevel, text: string) => void
): () => void {
  const original = { log: console.log, warn: console.warn, error: console.error };
  const wrap =
    (level: LogLevel, pass: (...args: unknown[]) => void) =>
    (...args: unknown[]): void => {
      const text = args
        .map((a) => (typeof a === 'string' ? a : String(a)))
        .join(' ');
      onLine(level, text);
      // Still echo to the bridge terminal — the agents stay observable there.
      pass(...args);
    };
  console.log = wrap('log', original.log);
  console.warn = wrap('warn', original.warn);
  console.error = wrap('error', original.error);
  return () => {
    console.log = original.log;
    console.warn = original.warn;
    console.error = original.error;
  };
}

// ─── The wrapper ─────────────────────────────────────────────────────────────

/** Run one real agent call and return everything it actually did. */
export function capture<T>(fn: () => Promise<T>, options: CaptureOptions = {}): Promise<RunEnvelope<T>> {
  const hints = options.subjectHints ?? [];
  return serialize(async () => {
    const stamp = options.at ?? new Date().toISOString();
    const eventsBefore = readKpiEvents().length;
    const outbound: OutboundMessage[] = [];
    const logs: LogLine[] = [];

    const restore = tapConsole((level, text) => {
      const message = toOutbound(text, hints, stamp);
      if (message) outbound.push(message);
      const tagged = TAGGED_LINE.exec(text);
      logs.push({
        level,
        tag: tagged?.[1] ?? '',
        text: tagged ? (tagged[2] ?? '') : text,
      });
    });

    const started = Date.now();
    let result: T;
    try {
      result = await fn();
    } finally {
      restore();
    }
    const latencyMs = Date.now() - started;

    const after = readKpiEvents();
    const kpiEvents = after.slice(Math.min(eventsBefore, after.length));

    return { result, outbound, kpiEvents, logs, latencyMs, mode: MODE };
  });
}
