// Bilingual labels for the outcomes the agents return, so a business reader can
// see what happened without knowing the action codes.
import type { Tone } from '../components/ui/primitives';
import type { Language } from './types';

export interface OutcomeLabel {
  text: { en: string; ar: string };
  tone: Tone;
}

/** Desk actions (P1 ProcessOutcome.action, also used by P6). */
export const DESK_ACTIONS: Record<string, OutcomeLabel> = {
  faq_answered: {
    text: { en: 'answered from knowledge base', ar: 'أُجيب من قاعدة المعرفة' },
    tone: 'ok',
  },
  status_answered: {
    text: { en: 'answered from live data', ar: 'أُجيب من البيانات المباشرة' },
    tone: 'ok',
  },
  ticket_opened: { text: { en: 'ticket opened', ar: 'تم فتح تذكرة' }, tone: 'info' },
  ticket_escalated: {
    text: { en: 'escalated to a manager', ar: 'تم التصعيد إلى المدير' },
    tone: 'crit',
  },
  routed_to_team: { text: { en: 'routed to a human', ar: 'حُوّلت إلى موظف بشري' }, tone: 'warn' },
  skipped_duplicate: {
    text: { en: 'duplicate — already handled', ar: 'مكرّرة — سبق معالجتها' },
    tone: 'neutral',
  },
  failed: { text: { en: 'failed — kept for a human', ar: 'فشلت — محفوظة لموظف بشري' }, tone: 'crit' },
};

export function actionLabel(lang: Language, action: string): OutcomeLabel {
  return (
    DESK_ACTIONS[action] ?? {
      text: { en: action, ar: action },
      tone: 'neutral' as Tone,
    }
  );
}

/** Ticket / alert / ack status vocabulary shared across tabs. */
export const STATUS_TONE: Record<string, Tone> = {
  open: 'warn',
  escalated: 'crit',
  resolved: 'ok',
  critical: 'crit',
  routine: 'neutral',
  clean: 'ok',
  price_var: 'warn',
  qty_var: 'warn',
  missing_grn: 'crit',
  missing_po: 'crit',
  parse_failed: 'crit',
  red: 'crit',
  amber: 'warn',
  ok: 'ok',
  unknown: 'warn',
  sent: 'warn',
  ack: 'ok',
  overdue: 'crit',
  en_route: 'info',
  delayed: 'warn',
  delivered: 'ok',
  complete: 'ok',
  gaps_flagged: 'crit',
};

export const statusTone = (status: string): Tone => STATUS_TONE[status] ?? 'neutral';

/** Seconds → compact duration, matching the existing dashboard's formatting. */
export function formatDuration(seconds: number | null | undefined): string {
  if (seconds === null || seconds === undefined) return '—';
  if (seconds < 90) return `${Math.round(seconds)}s`;
  if (seconds < 7200) return `${Math.round(seconds / 60)} min`;
  return `${(seconds / 3600).toFixed(1)} h`;
}

export const shortId = (id: string): string => (id.length > 12 ? `…${id.slice(-8)}` : id);

export const money = (amount: number): string =>
  amount.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
