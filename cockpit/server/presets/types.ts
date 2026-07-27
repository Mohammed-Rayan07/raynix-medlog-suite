// Wire shape for composer presets. Mirrors Preset in cockpit/lib/types.ts.
import type { Channel, Language } from '../../../shared/types/index';

export interface PresetWire {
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
  /**
   * True when this exact message id has canned Claude output registered in
   * MODE=mock, so the agent runs its full classify/draft path. False means the
   * agent will take its real cautious path instead.
   */
  llmFixture: boolean;
  note?: { en: string; ar: string };
}
