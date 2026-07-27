// Wire types for the bridge API.
//
// The domain models are imported (type-only, so nothing is bundled) straight
// from the suite's own definitions — the cockpit must never drift from the
// agents' data model.
import type {
  Channel,
  GoodsReceipt,
  InboundMessage,
  KpiEvent,
  Language,
  LineItem,
  PurchaseOrder,
  StoreRecord,
} from '../../shared/types/index';

export type {
  Channel,
  GoodsReceipt,
  InboundMessage,
  KpiEvent,
  Language,
  LineItem,
  PurchaseOrder,
  StoreRecord,
};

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
  tag: string;
  text: string;
}

/** What every simulator action returns: the agent's real result plus its trace. */
export interface RunEnvelope<T> {
  result: T;
  outbound: OutboundMessage[];
  kpiEvents: KpiEvent[];
  logs: LogLine[];
  latencyMs: number;
  mode: string;
}

export interface Health {
  ok: boolean;
  mode: string;
  defaultClock: string;
  kpiEvents: number;
  startedAt: string;
}

/**
 * A composer preset. `llmFixture` says whether this exact message has canned
 * Claude output registered for it in MODE=mock: with it, the agent runs its
 * full classify/draft path; without it, the LLM call yields no usable output
 * and the agent takes its real cautious path (human handoff / template reply).
 * The UI always shows which of the two is happening.
 */
export interface Preset {
  id: string;
  label: { en: string; ar: string };
  language: Language;
  channel: Channel;
  body: string;
  subject?: string;
  from?: string;
  name?: string;
  outlet?: string;
  /** ISO timestamp the message claims to have arrived at (drives response-time KPIs). */
  receivedAt?: string;
  llmFixture: boolean;
  /** Short note on what this preset demonstrates. */
  note?: { en: string; ar: string };
}
