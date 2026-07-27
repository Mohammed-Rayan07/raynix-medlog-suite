'use client';

// Small shared primitives: glass panels, buttons, chips, tooltips, segmented
// controls. Everything is dark-theme first with the teal accent.
import clsx from 'clsx';
import type { ReactNode } from 'react';

export function GlassCard({
  title,
  subtitle,
  actions,
  className,
  bodyClassName,
  children,
}: {
  title?: ReactNode;
  subtitle?: ReactNode;
  actions?: ReactNode;
  className?: string;
  bodyClassName?: string;
  children?: ReactNode;
}): ReactNode {
  return (
    <section className={clsx('glass flex min-w-0 flex-col', className)}>
      {(title !== undefined || actions !== undefined) && (
        <header className="flex items-start justify-between gap-3 border-b border-line px-4 py-3">
          <div className="min-w-0">
            {title !== undefined && (
              <h2 className="truncate text-[11px] font-semibold tracking-[0.09em] text-ink-dim uppercase">
                {title}
              </h2>
            )}
            {subtitle !== undefined && <p className="mt-1 text-xs text-muted">{subtitle}</p>}
          </div>
          {actions !== undefined && <div className="flex shrink-0 items-center gap-2">{actions}</div>}
        </header>
      )}
      <div className={clsx('min-w-0 flex-1 p-4', bodyClassName)}>{children}</div>
    </section>
  );
}

export function Tooltip({
  label,
  children,
  side = 'bottom',
}: {
  label: string;
  children: ReactNode;
  side?: 'bottom' | 'top';
}): ReactNode {
  return (
    <span className="group/tip relative inline-flex">
      {children}
      <span
        role="tooltip"
        className={clsx(
          'pointer-events-none absolute start-1/2 z-50 w-64 -translate-x-1/2 rounded-xl border border-line bg-panel/95 px-3 py-2 text-xs leading-relaxed text-ink-dim opacity-0 shadow-2xl backdrop-blur transition-opacity duration-150 group-hover/tip:opacity-100 rtl:translate-x-1/2',
          side === 'bottom' ? 'top-[calc(100%+0.5rem)]' : 'bottom-[calc(100%+0.5rem)]'
        )}
      >
        {label}
      </span>
    </span>
  );
}

export function Button({
  children,
  onClick,
  variant = 'primary',
  disabled = false,
  busy = false,
  size = 'md',
  title,
  className,
}: {
  children: ReactNode;
  onClick?: () => void;
  variant?: 'primary' | 'ghost' | 'danger';
  disabled?: boolean;
  busy?: boolean;
  size?: 'sm' | 'md';
  title?: string;
  className?: string;
}): ReactNode {
  return (
    <button
      type="button"
      title={title}
      onClick={onClick}
      disabled={disabled || busy}
      className={clsx(
        'inline-flex items-center justify-center gap-2 rounded-xl font-medium transition-all duration-150 disabled:cursor-not-allowed disabled:opacity-45',
        size === 'sm' ? 'px-2.5 py-1.5 text-xs' : 'px-3.5 py-2 text-sm',
        variant === 'primary' &&
          'bg-accent/15 text-accent ring-1 ring-accent/35 hover:bg-accent/25 hover:ring-accent/60 enabled:hover:shadow-[0_0_24px_-8px_rgba(45,212,191,0.7)]',
        variant === 'ghost' && 'text-ink-dim ring-1 ring-line hover:bg-white/5 hover:text-ink',
        variant === 'danger' && 'bg-crit/12 text-crit ring-1 ring-crit/35 hover:bg-crit/20',
        className
      )}
    >
      {busy && <Spinner />}
      {children}
    </button>
  );
}

export function Spinner({ className }: { className?: string }): ReactNode {
  return (
    <span
      className={clsx(
        'inline-block size-3.5 animate-spin rounded-full border-2 border-current border-t-transparent',
        className
      )}
    />
  );
}

export type Tone = 'ok' | 'warn' | 'crit' | 'info' | 'neutral';

const TONE_CLASS: Record<Tone, string> = {
  ok: 'bg-ok/12 text-ok ring-ok/30',
  warn: 'bg-warn/12 text-warn ring-warn/30',
  crit: 'bg-crit/12 text-crit ring-crit/30',
  info: 'bg-accent/12 text-accent ring-accent/30',
  neutral: 'bg-white/5 text-ink-dim ring-line',
};

export function Chip({
  children,
  tone = 'neutral',
  className,
}: {
  children: ReactNode;
  tone?: Tone;
  className?: string;
}): ReactNode {
  return (
    <span
      className={clsx(
        'inline-flex items-center gap-1.5 rounded-full px-2 py-0.5 text-[11px] font-medium whitespace-nowrap ring-1 ring-inset',
        TONE_CLASS[tone],
        className
      )}
    >
      {children}
    </span>
  );
}

export function Dot({ tone = 'ok', pulse = false }: { tone?: Tone; pulse?: boolean }): ReactNode {
  const color =
    tone === 'ok'
      ? 'bg-ok'
      : tone === 'warn'
        ? 'bg-warn'
        : tone === 'crit'
          ? 'bg-crit'
          : tone === 'info'
            ? 'bg-accent'
            : 'bg-muted';
  return (
    <span className="relative inline-flex size-2">
      {pulse && <span className={clsx('absolute inset-0 animate-ping rounded-full opacity-60', color)} />}
      <span className={clsx('relative inline-flex size-2 rounded-full', color)} />
    </span>
  );
}

export function Segmented<T extends string | number>({
  options,
  value,
  onChange,
  disabledValues,
  size = 'md',
}: {
  options: { value: T; label: string; title?: string }[];
  value: T;
  onChange: (value: T) => void;
  disabledValues?: T[];
  size?: 'sm' | 'md';
}): ReactNode {
  return (
    <div className="inline-flex items-center gap-0.5 rounded-xl border border-line bg-white/[0.03] p-0.5">
      {options.map((option) => {
        const active = option.value === value;
        const disabled = disabledValues?.includes(option.value) ?? false;
        return (
          <button
            key={String(option.value)}
            type="button"
            title={option.title}
            disabled={disabled}
            onClick={() => onChange(option.value)}
            className={clsx(
              'rounded-[10px] font-medium transition-all duration-150',
              size === 'sm' ? 'px-2 py-1 text-[11px]' : 'px-2.5 py-1 text-xs',
              active
                ? 'bg-accent/20 text-accent shadow-[0_0_18px_-8px_rgba(45,212,191,0.8)]'
                : 'text-muted hover:text-ink-dim',
              disabled && 'cursor-not-allowed opacity-40 hover:text-muted'
            )}
          >
            {option.label}
          </button>
        );
      })}
    </div>
  );
}

export function EmptyState({ children }: { children: ReactNode }): ReactNode {
  return (
    <div className="flex min-h-24 items-center justify-center rounded-xl border border-dashed border-line px-4 py-6 text-center text-xs text-muted">
      {children}
    </div>
  );
}

export function SectionLabel({ children }: { children: ReactNode }): ReactNode {
  return (
    <h3 className="mb-2 text-[11px] font-semibold tracking-[0.09em] text-muted uppercase">{children}</h3>
  );
}
