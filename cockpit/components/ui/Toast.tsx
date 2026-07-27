'use client';

// A short-lived confirmation, used when an agent actually delivered something
// (report sent, recall dispatched). It reports a completed side effect — never
// a decoration: callers only raise it from a real run's result.
import clsx from 'clsx';
import { AnimatePresence, motion } from 'framer-motion';
import { CheckCircle2, Info, TriangleAlert } from 'lucide-react';
import { useCallback, useEffect, useState, type ReactNode } from 'react';
import type { Tone } from './primitives';

const TONE_STYLE: Partial<Record<Tone, string>> = {
  ok: 'border-ok/35 bg-ok/12 text-ok',
  warn: 'border-warn/35 bg-warn/12 text-warn',
  info: 'border-accent/35 bg-accent/12 text-accent',
};

export interface ToastState {
  message: string;
  tone?: Tone;
  /** Second line, e.g. the file that was attached. */
  detail?: string;
}

export function useToast(ms = 4200): {
  toast: ToastState | null;
  showToast: (toast: ToastState) => void;
} {
  const [toast, setToast] = useState<ToastState | null>(null);

  useEffect(() => {
    if (toast === null) return;
    const timer = setTimeout(() => setToast(null), ms);
    return () => clearTimeout(timer);
  }, [toast, ms]);

  return { toast, showToast: useCallback((next: ToastState) => setToast(next), []) };
}

export function Toast({ toast }: { toast: ToastState | null }): ReactNode {
  const tone = toast?.tone ?? 'ok';
  const Icon = tone === 'warn' ? TriangleAlert : tone === 'info' ? Info : CheckCircle2;

  return (
    <AnimatePresence>
      {toast !== null && (
        <motion.div
          initial={{ opacity: 0, y: 16, scale: 0.97 }}
          animate={{ opacity: 1, y: 0, scale: 1 }}
          exit={{ opacity: 0, y: 10, scale: 0.98 }}
          transition={{ duration: 0.2, ease: 'easeOut' }}
          className="pointer-events-none fixed bottom-6 left-1/2 z-50 -translate-x-1/2"
          role="status"
        >
          <div
            className={clsx(
              'flex items-center gap-2.5 rounded-2xl border px-4 py-2.5 shadow-2xl backdrop-blur-xl',
              TONE_STYLE[tone] ?? TONE_STYLE['ok']
            )}
          >
            <Icon className="size-4 shrink-0" />
            <div className="min-w-0">
              <p className="truncate text-[13px] font-medium">{toast.message}</p>
              {toast.detail !== undefined && (
                <p className="truncate font-mono text-[10px] opacity-75" dir="ltr">
                  {toast.detail}
                </p>
              )}
            </div>
          </div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
