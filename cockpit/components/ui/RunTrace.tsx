'use client';

// Honesty furniture for every simulator: the measured latency of the real agent
// call, how many messages it actually sent, and the agent's own console trace.
import clsx from 'clsx';
import { ChevronDown, Terminal, Timer } from 'lucide-react';
import { useState, type ReactNode } from 'react';
import { t } from '../../lib/i18n';
import { useCockpit } from '../../lib/state';
import type { RunEnvelope } from '../../lib/types';
import { Chip } from './primitives';

export function RunMeta({ envelope }: { envelope: RunEnvelope<unknown> | null }): ReactNode {
  const { lang } = useCockpit();
  if (envelope === null) return null;
  return (
    <div className="flex flex-wrap items-center gap-2 text-[11px] text-muted">
      <Chip tone="info">{t(lang, 'realCall')}</Chip>
      {/* dir="ltr" on each measurement: the values carry Latin units, which the
          Arabic layout would otherwise reorder mid-sentence. */}
      <span className="inline-flex items-center gap-1">
        <Timer className="size-3" />
        <span className="num" dir="ltr">
          {envelope.latencyMs} ms
        </span>{' '}
        {t(lang, 'agentLatency')}
      </span>
      <span>
        ·{' '}
        <span className="num" dir="ltr">
          {envelope.kpiEvents.length}
        </span>{' '}
        {t(lang, 'kpiEventsLogged')}
      </span>
      <span>
        ·{' '}
        <span className="num" dir="ltr">
          {envelope.outbound.length}
        </span>{' '}
        {t(lang, 'messagesSent')}
      </span>
    </div>
  );
}

export function TraceDrawer({ envelope }: { envelope: RunEnvelope<unknown> | null }): ReactNode {
  const { lang } = useCockpit();
  const [open, setOpen] = useState(false);
  if (envelope === null || envelope.logs.length === 0) return null;

  return (
    <div className="rounded-xl border border-line bg-white/[0.02]">
      <button
        type="button"
        onClick={() => setOpen((value) => !value)}
        className="flex w-full items-center gap-2 px-3 py-2 text-[11px] text-muted hover:text-ink-dim"
      >
        <Terminal className="size-3.5" />
        {t(lang, 'agentTrace')}
        <span className="num opacity-70">({envelope.logs.length})</span>
        <ChevronDown className={clsx('ms-auto size-3.5 transition-transform', open && 'rotate-180')} />
      </button>
      {open && (
        <div className="scroll-slim max-h-56 overflow-y-auto border-t border-line px-3 py-2 font-mono text-[10.5px] leading-relaxed" dir="ltr">
          {envelope.logs.map((line, index) => (
            <div
              key={`${index}-${line.text.slice(0, 24)}`}
              className={clsx(
                'flex gap-2 py-px',
                line.level === 'error' ? 'text-crit' : line.level === 'warn' ? 'text-warn' : 'text-ink-dim/80'
              )}
            >
              {line.tag !== '' && <span className="shrink-0 text-accent/70">[{line.tag}]</span>}
              <span className="whitespace-pre-wrap break-all">{line.text}</span>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
