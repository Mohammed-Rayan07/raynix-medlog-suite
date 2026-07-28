'use client';

// The cockpit shell: top bar, tab bar, and the active tab's panel. Tabs are
// swapped with a short cross-fade; each tab owns its own simulator.
import { AnimatePresence, motion } from 'framer-motion';
import { useState, type ReactNode } from 'react';
import { TabBar } from '../components/ui/TabBar';
import { TopBar } from '../components/ui/TopBar';
import { tabById, type TabId, type TabMeta } from '../lib/tabs';
import { P1Desk } from '../tabs/P1Desk';
import { P2Invoices } from '../tabs/P2Invoices';
import { P3Reports } from '../tabs/P3Reports';
import { P4Checkin } from '../tabs/P4Checkin';
import { P5Stockout } from '../tabs/P5Stockout';
import { P6LiveStatus } from '../tabs/P6LiveStatus';
import { P7PreAudit } from '../tabs/P7PreAudit';
import { Placeholder } from '../tabs/Placeholder';

const TAB_VIEWS: Partial<Record<TabId, (props: { tab: TabMeta }) => ReactNode>> = {
  p1: P1Desk,
  p2: P2Invoices,
  p3: P3Reports,
  p4: P4Checkin,
  p5: P5Stockout,
  p6: P6LiveStatus,
  p7: P7PreAudit,
};

export default function CockpitPage(): ReactNode {
  const [active, setActive] = useState<TabId>('p1');
  const tab = tabById(active);
  const View = TAB_VIEWS[active] ?? Placeholder;

  return (
    <div className="flex min-h-screen flex-col">
      <TopBar />
      <TabBar active={active} onSelect={setActive} />
      <main className="mx-auto w-full max-w-[1800px] flex-1 px-5 py-5">
        <AnimatePresence mode="wait">
          <motion.div
            key={active}
            initial={{ opacity: 0, y: 8 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -6 }}
            transition={{ duration: 0.18, ease: 'easeOut' }}
          >
            <View tab={tab} />
          </motion.div>
        </AnimatePresence>
      </main>
      <footer className="mx-auto w-full max-w-[1800px] px-5 pb-6 text-[11px] leading-relaxed text-muted">
        Every panel is produced by the suite&apos;s real agent code running in{' '}
        <code className="text-ink-dim">MODE=mock</code> against synthetic fixtures — no patient or client data,
        no live credentials, no outbound network calls.
      </footer>
    </div>
  );
}
