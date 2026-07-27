'use client';

// The live event feed: literally the rows the agents appended to
// data/kpi_events.jsonl, streamed in as they land. Nothing here is synthesised
// by the UI — if an agent logged nothing, the feed stays empty.
import clsx from 'clsx';
import { AnimatePresence, motion } from 'framer-motion';
import { useEffect, useRef, type ReactNode } from 'react';
import { t } from '../../lib/i18n';
import { useCockpit } from '../../lib/state';
import type { KpiEvent } from '../../lib/types';
import { EmptyState } from './primitives';

const CRIT = /(escalat|overdue|failed|abort|unknown|gap|declin|missing)/i;
const WARN = /(delay|exception|unparsed|routed|followup|warn|risk|alert)/i;
const GOOD = /(resolved|cleared|ack|answered|sent|dispatched|complete|parsed)/i;

function toneFor(eventType: string): string {
  if (CRIT.test(eventType)) return 'text-crit';
  if (WARN.test(eventType)) return 'text-warn';
  if (GOOD.test(eventType)) return 'text-ok';
  return 'text-accent';
}

function metaSummary(event: KpiEvent): string {
  const bits: string[] = [];
  if (event.ticket_id !== undefined) bits.push(event.ticket_id);
  if (event.value !== undefined && event.value !== null) bits.push(`value=${event.value}`);
  const meta = event.meta ?? {};
  for (const [key, value] of Object.entries(meta)) {
    if (value === null || value === undefined || value === '') continue;
    bits.push(`${key}=${Array.isArray(value) ? value.join('+') : String(value)}`);
    if (bits.length >= 4) break;
  }
  return bits.join(' · ');
}

export function EventFeed({
  events,
  className,
  height = 'h-64',
}: {
  events?: KpiEvent[];
  className?: string;
  height?: string;
}): ReactNode {
  const { lang, events: globalEvents } = useCockpit();
  const rows = events ?? globalEvents;
  const scroller = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    const node = scroller.current;
    if (node !== null) node.scrollTop = node.scrollHeight;
  }, [rows.length]);

  if (rows.length === 0) {
    return <EmptyState>{t(lang, 'noEvents')}</EmptyState>;
  }

  return (
    <div ref={scroller} className={clsx('scroll-slim overflow-y-auto pe-1 font-mono text-[11px]', height, className)}>
      <AnimatePresence initial={false}>
        {rows.slice(-120).map((event) => (
          <motion.div
            key={event.id}
            initial={{ opacity: 0, x: -8 }}
            animate={{ opacity: 1, x: 0 }}
            transition={{ duration: 0.18 }}
            className="flex items-baseline gap-2 border-b border-line/60 py-1 last:border-0"
            dir="ltr"
          >
            <span className="shrink-0 text-muted">{event.timestamp.slice(11, 19)}</span>
            <span className={clsx('shrink-0 font-semibold', toneFor(event.event_type))}>{event.event_type}</span>
            <span className="truncate text-muted" title={metaSummary(event)}>
              {metaSummary(event)}
            </span>
          </motion.div>
        ))}
      </AnimatePresence>
    </div>
  );
}
