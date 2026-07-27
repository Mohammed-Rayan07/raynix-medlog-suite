'use client';

import type { ReactNode } from 'react';
import { useCockpit } from '../../lib/state';
import type { TabMeta } from '../../lib/tabs';
import { Chip } from './primitives';

export function TabHeader({ tab, actions }: { tab: TabMeta; actions?: ReactNode }): ReactNode {
  const { lang } = useCockpit();
  const Icon = tab.icon;

  return (
    <div className="flex flex-wrap items-start justify-between gap-3">
      <div className="flex min-w-0 items-start gap-3">
        <span className="mt-0.5 grid size-10 shrink-0 place-items-center rounded-xl bg-accent/10 ring-1 ring-accent/25">
          <Icon className="size-5 text-accent" strokeWidth={2.1} />
        </span>
        <div className="min-w-0">
          <div className="flex items-center gap-2">
            <Chip tone="info">{tab.code}</Chip>
            <h2 className="truncate text-base font-semibold text-ink">{tab.name[lang]}</h2>
          </div>
          <p className="mt-1 max-w-3xl text-xs leading-relaxed text-muted">{tab.description[lang]}</p>
        </div>
      </div>
      {actions !== undefined && <div className="flex flex-wrap items-center gap-2">{actions}</div>}
    </div>
  );
}
