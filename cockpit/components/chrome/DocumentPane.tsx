'use client';

// Document chrome for P2: a supplier invoice as it reaches the agent — the
// pre-extracted text an OCR/pdf-to-text step produces, on a paper-like sheet
// with the source file name in the header. Editable, because a document you
// typed yourself is the honest way to see the parser's guard rail fire.
import clsx from 'clsx';
import { FileWarning, ScanLine } from 'lucide-react';
import type { ReactNode } from 'react';
import { useCockpit } from '../../lib/state';

export function DocumentPane({
  source,
  text,
  onTextChange,
  corrupt = false,
  height = 'h-[22rem]',
}: {
  /** The document's origin, e.g. "fixtures/invoices/INV-7002.txt". */
  source: string;
  text: string;
  onTextChange?: (text: string) => void;
  /** Renders the "unreadable scan" treatment instead of clean paper. */
  corrupt?: boolean;
  height?: string;
}): ReactNode {
  const { lang } = useCockpit();
  const readOnly = onTextChange === undefined;

  return (
    <div className="overflow-hidden rounded-2xl border border-line bg-white/[0.02]">
      <header className="flex items-center gap-2 border-b border-line bg-white/[0.03] px-3.5 py-2">
        {corrupt ? (
          <FileWarning className="size-4 shrink-0 text-crit" />
        ) : (
          <ScanLine className="size-4 shrink-0 text-accent/80" />
        )}
        <span className="truncate font-mono text-[11px] text-ink-dim" dir="ltr" title={source}>
          {source}
        </span>
        <span className="ms-auto shrink-0 text-[10px] tracking-wide text-muted uppercase">
          {lang === 'en' ? 'extracted text' : 'النص المستخرج'}
        </span>
      </header>

      {/* A sheet of paper, not a form field: ruled lines, mono type, no chrome. */}
      <div
        className={clsx(
          'relative bg-[linear-gradient(180deg,rgba(255,255,255,0.035),rgba(255,255,255,0.01))]',
          corrupt && 'bg-crit/[0.05]'
        )}
      >
        <textarea
          value={text}
          readOnly={readOnly}
          onChange={(event) => onTextChange?.(event.target.value)}
          spellCheck={false}
          dir="ltr"
          className={clsx(
            'scroll-slim w-full resize-none bg-transparent px-4 py-3 font-mono text-[11.5px] leading-[1.65] whitespace-pre text-ink-dim focus:outline-none',
            corrupt && 'text-crit/80',
            readOnly ? 'cursor-default' : 'focus:bg-white/[0.02]',
            height
          )}
        />
      </div>
    </div>
  );
}
