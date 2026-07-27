'use client';

import type { ReactNode } from 'react';
import { TabHeader } from '../components/ui/TabHeader';
import { EmptyState } from '../components/ui/primitives';
import { useCockpit } from '../lib/state';
import type { TabMeta } from '../lib/tabs';

/** Shown for tabs whose simulator has not been wired yet. */
export function Placeholder({ tab }: { tab: TabMeta }): ReactNode {
  const { lang } = useCockpit();
  return (
    <div className="space-y-4">
      <TabHeader tab={tab} />
      <EmptyState>
        {lang === 'en'
          ? `${tab.code} simulator is not wired yet.`
          : `محاكي ${tab.code} لم يُوصَل بعد.`}
      </EmptyState>
    </div>
  );
}
