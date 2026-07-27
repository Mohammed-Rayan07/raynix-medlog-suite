'use client';

// Chart wrappers with one shared dark theme. Every series is passed in from
// data the agents produced — the charts never compute business numbers.
import type { ReactNode } from 'react';
import {
  Bar,
  BarChart,
  Cell,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { EmptyState } from '../ui/primitives';

export const CHART_COLORS = {
  accent: '#2dd4bf',
  accent2: '#22d3ee',
  ok: '#34d399',
  warn: '#fbbf24',
  crit: '#f87171',
  muted: '#64748b',
  violet: '#a78bfa',
} as const;

export type ChartTone = keyof typeof CHART_COLORS;

export interface Datum {
  label: string;
  value: number;
  tone?: ChartTone;
}

const TOOLTIP_STYLE = {
  contentStyle: {
    background: 'rgba(10,15,22,0.96)',
    border: '1px solid rgba(255,255,255,0.1)',
    borderRadius: '0.75rem',
    fontSize: '11px',
    color: '#e9eef5',
    padding: '6px 10px',
  },
  labelStyle: { color: '#aab6c6', fontSize: '11px' },
  itemStyle: { color: '#e9eef5' },
} as const;

const PALETTE: ChartTone[] = ['accent', 'accent2', 'violet', 'ok', 'warn', 'crit'];

/** Horizontal bars — the default for categorical counts with long labels. */
export function HBar({
  data,
  height = 168,
  unit,
  emptyHint = 'No data yet.',
}: {
  data: Datum[];
  height?: number;
  unit?: string;
  emptyHint?: string;
}): ReactNode {
  if (data.length === 0) return <EmptyState>{emptyHint}</EmptyState>;
  return (
    <div style={{ height }} dir="ltr">
      <ResponsiveContainer width="100%" height="100%">
        <BarChart data={data} layout="vertical" margin={{ top: 4, right: 12, bottom: 0, left: 4 }}>
          <XAxis type="number" hide />
          <YAxis
            type="category"
            dataKey="label"
            width={104}
            tickLine={false}
            axisLine={false}
            interval={0}
          />
          <Tooltip
            {...TOOLTIP_STYLE}
            cursor={{ fill: 'rgba(255,255,255,0.04)' }}
            formatter={(value) => [`${String(value ?? '')}${unit !== undefined ? ` ${unit}` : ''}`, '']}
          />
          <Bar dataKey="value" radius={[0, 6, 6, 0]} barSize={14} isAnimationActive>
            {data.map((datum, index) => (
              <Cell
                // Index-suffixed: two rows may legitimately carry the same label
                // (e.g. two report runs on one date).
                key={`${datum.label}-${index}`}
                fill={CHART_COLORS[datum.tone ?? PALETTE[index % PALETTE.length] ?? 'accent']}
              />
            ))}
          </Bar>
        </BarChart>
      </ResponsiveContainer>
    </div>
  );
}

/** Vertical bars — for short labels or ordered rankings. */
export function VBar({
  data,
  height = 168,
  unit,
  emptyHint = 'No data yet.',
}: {
  data: Datum[];
  height?: number;
  unit?: string;
  emptyHint?: string;
}): ReactNode {
  if (data.length === 0) return <EmptyState>{emptyHint}</EmptyState>;
  return (
    <div style={{ height }} dir="ltr">
      <ResponsiveContainer width="100%" height="100%">
        <BarChart data={data} margin={{ top: 6, right: 6, bottom: 0, left: -18 }}>
          <XAxis dataKey="label" tickLine={false} axisLine={false} interval={0} />
          <YAxis tickLine={false} axisLine={false} width={44} />
          <Tooltip
            {...TOOLTIP_STYLE}
            cursor={{ fill: 'rgba(255,255,255,0.04)' }}
            formatter={(value) => [`${String(value ?? '')}${unit !== undefined ? ` ${unit}` : ''}`, '']}
          />
          <Bar dataKey="value" radius={[6, 6, 0, 0]} maxBarSize={38} isAnimationActive>
            {data.map((datum, index) => (
              <Cell
                // Index-suffixed: two rows may legitimately carry the same label
                // (e.g. two report runs on one date).
                key={`${datum.label}-${index}`}
                fill={CHART_COLORS[datum.tone ?? PALETTE[index % PALETTE.length] ?? 'accent']}
              />
            ))}
          </Bar>
        </BarChart>
      </ResponsiveContainer>
    </div>
  );
}

/** Donut — splits such as AR/EN or channel mix. */
export function Donut({
  data,
  height = 168,
  centerLabel,
  centerValue,
  emptyHint = 'No data yet.',
}: {
  data: Datum[];
  height?: number;
  centerLabel?: string;
  centerValue?: string;
  emptyHint?: string;
}): ReactNode {
  if (data.length === 0 || data.every((d) => d.value === 0)) return <EmptyState>{emptyHint}</EmptyState>;
  return (
    <div className="relative" style={{ height }} dir="ltr">
      <ResponsiveContainer width="100%" height="100%">
        <PieChart>
          <Pie
            data={data}
            dataKey="value"
            nameKey="label"
            innerRadius="58%"
            outerRadius="82%"
            paddingAngle={3}
            stroke="none"
          >
            {data.map((datum, index) => (
              <Cell
                // Index-suffixed: two rows may legitimately carry the same label
                // (e.g. two report runs on one date).
                key={`${datum.label}-${index}`}
                fill={CHART_COLORS[datum.tone ?? PALETTE[index % PALETTE.length] ?? 'accent']}
              />
            ))}
          </Pie>
          <Tooltip {...TOOLTIP_STYLE} />
        </PieChart>
      </ResponsiveContainer>
      {(centerValue !== undefined || centerLabel !== undefined) && (
        <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center">
          {centerValue !== undefined && <span className="num text-xl font-semibold text-ink">{centerValue}</span>}
          {centerLabel !== undefined && <span className="text-[10px] text-muted">{centerLabel}</span>}
        </div>
      )}
      <div className="mt-1 flex flex-wrap justify-center gap-x-3 gap-y-1">
        {data.map((datum, index) => (
          <span
            key={`${datum.label}-${index}`}
            className="inline-flex items-center gap-1.5 text-[10px] text-muted"
          >
            <span
              className="size-2 rounded-full"
              style={{
                background: CHART_COLORS[datum.tone ?? PALETTE[index % PALETTE.length] ?? 'accent'],
              }}
            />
            {datum.label}
          </span>
        ))}
      </div>
    </div>
  );
}

/** Days-of-cover / progress style bar, rendered without a chart library. */
export function MeterRow({
  label,
  sub,
  value,
  max,
  tone = 'accent',
  valueLabel,
}: {
  label: string;
  sub?: string;
  value: number;
  max: number;
  tone?: ChartTone;
  valueLabel?: string;
}): ReactNode {
  const pct = max <= 0 ? 0 : Math.max(2, Math.min(100, (value / max) * 100));
  return (
    <div className="py-1.5">
      <div className="flex items-baseline justify-between gap-2">
        <span className="truncate text-xs text-ink-dim" dir="auto" title={label}>
          {label}
        </span>
        <span className="num shrink-0 text-xs font-medium" style={{ color: CHART_COLORS[tone] }}>
          {valueLabel ?? value}
        </span>
      </div>
      <div className="mt-1 h-2 overflow-hidden rounded-full bg-white/6">
        <div
          className="h-full rounded-full transition-[width] duration-500"
          style={{ width: `${pct}%`, background: CHART_COLORS[tone] }}
        />
      </div>
      {sub !== undefined && <div className="mt-1 text-[10px] text-muted">{sub}</div>}
    </div>
  );
}
