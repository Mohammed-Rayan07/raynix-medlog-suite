'use client';

// The per-tab KPI strip. Values are always derived from what the agents really
// logged or stored — the strip only animates the transition between them.
import clsx from 'clsx';
import { useEffect, useRef, useState, type ReactNode } from 'react';
import type { Tone } from './primitives';

export interface Kpi {
  label: string;
  value: number | string;
  sub?: string;
  tone?: Tone;
  /** Suffix appended to numeric values, e.g. "SAR" or "%". */
  unit?: string;
}

const TONE_TEXT: Record<Tone, string> = {
  ok: 'text-ok',
  warn: 'text-warn',
  crit: 'text-crit',
  info: 'text-accent',
  neutral: 'text-ink',
};

/** Tween a number so counters visibly move when an agent run lands. */
function useCountUp(target: number, ms = 420): number {
  const [display, setDisplay] = useState(target);
  const from = useRef(target);

  useEffect(() => {
    const start = performance.now();
    const origin = from.current;
    const delta = target - origin;
    if (delta === 0) {
      setDisplay(target);
      return;
    }
    let raf = 0;
    const step = (now: number): void => {
      const progress = Math.min(1, (now - start) / ms);
      const eased = 1 - (1 - progress) ** 3;
      setDisplay(origin + delta * eased);
      if (progress < 1) raf = requestAnimationFrame(step);
      else from.current = target;
    };
    raf = requestAnimationFrame(step);
    return () => cancelAnimationFrame(raf);
  }, [target, ms]);

  return display;
}

function KpiValue({ value, unit }: { value: number | string; unit?: string }): ReactNode {
  const numeric = typeof value === 'number';
  const animated = useCountUp(numeric ? value : 0);
  if (!numeric) return <>{value}</>;
  const decimals = Number.isInteger(value) ? 0 : 1;
  return (
    <>
      {animated.toLocaleString('en-US', { minimumFractionDigits: decimals, maximumFractionDigits: decimals })}
      {unit !== undefined && <span className="ms-1 text-sm font-medium text-muted">{unit}</span>}
    </>
  );
}

export function KpiStrip({ items }: { items: Kpi[] }): ReactNode {
  return (
    <div className="grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-6">
      {items.map((item) => (
        <div key={item.label} className="glass glass-hover px-3.5 py-3">
          <div className="truncate text-[11px] text-muted" title={item.label}>
            {item.label}
          </div>
          {/* dir="ltr": values carry Latin units ("5 min", "1 200 SAR") that
              bidi would otherwise reorder in the Arabic layout. */}
          <div
            dir="ltr"
            className={clsx(
              'num mt-1 text-2xl leading-none font-semibold',
              'text-start',
              TONE_TEXT[item.tone ?? 'neutral']
            )}
          >
            <KpiValue value={item.value} {...(item.unit !== undefined ? { unit: item.unit } : {})} />
          </div>
          {item.sub !== undefined && <div className="mt-1 truncate text-[11px] text-muted">{item.sub}</div>}
        </div>
      ))}
    </div>
  );
}
