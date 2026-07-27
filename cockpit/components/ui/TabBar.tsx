'use client';

import clsx from 'clsx';
import { motion } from 'framer-motion';
import type { ReactNode } from 'react';
import { useCockpit } from '../../lib/state';
import { TABS, type TabId } from '../../lib/tabs';

export function TabBar({
  active,
  onSelect,
}: {
  active: TabId;
  onSelect: (id: TabId) => void;
}): ReactNode {
  const { lang } = useCockpit();

  return (
    <nav className="sticky top-[57px] z-30 border-b border-line bg-page/70 backdrop-blur-xl">
      <div className="scroll-slim mx-auto flex max-w-[1800px] gap-1 overflow-x-auto px-5 py-2">
        {TABS.map((tab) => {
          const Icon = tab.icon;
          const isActive = tab.id === active;
          return (
            <button
              key={tab.id}
              type="button"
              onClick={() => onSelect(tab.id)}
              title={tab.name[lang]}
              className={clsx(
                'relative flex shrink-0 items-center gap-2 rounded-xl px-3 py-2 text-xs font-medium transition-colors duration-150',
                isActive ? 'text-accent' : 'text-muted hover:text-ink-dim'
              )}
            >
              {isActive && (
                <motion.span
                  layoutId="tab-pill"
                  transition={{ type: 'spring', stiffness: 480, damping: 34 }}
                  className="absolute inset-0 rounded-xl bg-accent/12 ring-1 ring-accent/35"
                />
              )}
              <Icon className="relative size-4" strokeWidth={2.1} />
              <span className="relative tabular-nums opacity-70">{tab.code}</span>
              <span className="relative">{tab.label[lang]}</span>
            </button>
          );
        })}
      </div>
    </nav>
  );
}
