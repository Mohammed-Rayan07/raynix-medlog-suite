'use client';

// Compact dark table used for tickets, exceptions, alerts, acknowledgements…
// Rows animate in as the agents create them.
import clsx from 'clsx';
import { AnimatePresence, motion } from 'framer-motion';
import type { ReactNode } from 'react';
import { EmptyState } from './primitives';

export interface Column<Row> {
  key: string;
  header: string;
  align?: 'start' | 'end';
  width?: string;
  mono?: boolean;
  render: (row: Row) => ReactNode;
}

export function DataTable<Row>({
  rows,
  columns,
  rowKey,
  emptyHint,
  maxHeight = 'max-h-80',
  highlight,
}: {
  rows: Row[];
  columns: Column<Row>[];
  rowKey: (row: Row) => string;
  emptyHint: string;
  maxHeight?: string;
  highlight?: (row: Row) => boolean;
}): ReactNode {
  if (rows.length === 0) return <EmptyState>{emptyHint}</EmptyState>;

  return (
    <div className={clsx('scroll-slim overflow-auto rounded-xl border border-line', maxHeight)}>
      <table className="w-full border-collapse text-xs">
        <thead className="sticky top-0 z-10 bg-panel/95 backdrop-blur">
          <tr>
            {columns.map((column) => (
              <th
                key={column.key}
                style={column.width !== undefined ? { width: column.width } : undefined}
                className={clsx(
                  'border-b border-line px-2.5 py-2 text-[10px] font-semibold tracking-[0.07em] text-muted uppercase',
                  column.align === 'end' ? 'text-end' : 'text-start'
                )}
              >
                {column.header}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          <AnimatePresence initial={false}>
            {rows.map((row) => (
              <motion.tr
                key={rowKey(row)}
                initial={{ opacity: 0, backgroundColor: 'rgba(45,212,191,0.16)' }}
                animate={{ opacity: 1, backgroundColor: 'rgba(0,0,0,0)' }}
                transition={{ duration: 0.7, ease: 'easeOut' }}
                className={clsx(
                  'border-b border-line/60 last:border-0 hover:bg-white/[0.03]',
                  highlight?.(row) === true && 'bg-crit/[0.07]'
                )}
              >
                {columns.map((column) => (
                  <td
                    key={column.key}
                    className={clsx(
                      'px-2.5 py-2 align-top text-ink-dim',
                      column.align === 'end' ? 'text-end' : 'text-start',
                      column.mono === true && 'num font-mono text-[11px]'
                    )}
                    dir={column.mono === true ? 'ltr' : 'auto'}
                  >
                    {column.render(row)}
                  </td>
                ))}
              </motion.tr>
            ))}
          </AnimatePresence>
        </tbody>
      </table>
    </div>
  );
}
