'use client';

// Email chrome: an inbox/thread card. Inbound mail is shown as received;
// outbound mail carries the "Sent ✓" state once the adapter accepted it.
import clsx from 'clsx';
import { motion } from 'framer-motion';
import { CheckCircle2, Mail, MailOpen, Paperclip } from 'lucide-react';
import type { ReactNode } from 'react';
import { t } from '../../lib/i18n';
import { useCockpit } from '../../lib/state';

export interface EmailMessage {
  id: string;
  direction: 'in' | 'out';
  from: string;
  to: string;
  subject: string;
  body: string;
  at: string;
  /** Rendered as a file chip under the body (report packs, audit packs…). */
  attachment?: { name: string; note?: string };
  sent?: boolean;
}

const stamp = (iso: string): string => (iso.length >= 16 ? `${iso.slice(0, 10)} ${iso.slice(11, 16)} UTC` : iso);

export function EmailCard({ message }: { message: EmailMessage }): ReactNode {
  const { lang } = useCockpit();
  const outgoing = message.direction === 'out';
  const Icon = outgoing ? MailOpen : Mail;

  return (
    <motion.article
      initial={{ opacity: 0, y: 10 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.22, ease: 'easeOut' }}
      className={clsx(
        'overflow-hidden rounded-2xl border bg-white/[0.02]',
        outgoing ? 'border-accent/25' : 'border-line'
      )}
    >
      <header className="flex items-start gap-3 border-b border-line px-3.5 py-2.5">
        <span
          className={clsx(
            'mt-0.5 grid size-8 shrink-0 place-items-center rounded-lg ring-1',
            outgoing ? 'bg-accent/10 text-accent ring-accent/25' : 'bg-white/5 text-ink-dim ring-line'
          )}
        >
          <Icon className="size-4" />
        </span>
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-baseline gap-x-2">
            <span className="truncate text-[13px] font-medium text-ink" dir="ltr">
              {message.from}
            </span>
            <span className="text-[11px] text-muted" dir="ltr">
              → {message.to}
            </span>
          </div>
          <div className="mt-0.5 truncate text-[13px] font-semibold text-ink-dim" dir="auto">
            {message.subject}
          </div>
        </div>
        <div className="flex shrink-0 flex-col items-end gap-1">
          <span className="num text-[10px] text-muted" dir="ltr">
            {stamp(message.at)}
          </span>
          {outgoing && (message.sent ?? true) && (
            <span className="inline-flex items-center gap-1 text-[10px] font-medium text-ok">
              <CheckCircle2 className="size-3" />
              {t(lang, 'sent')}
            </span>
          )}
        </div>
      </header>

      <div className="px-3.5 py-3">
        <p className="whitespace-pre-wrap text-[13px] leading-relaxed text-ink-dim" dir="auto">
          {message.body}
        </p>
        {message.attachment !== undefined && (
          <span className="mt-3 inline-flex max-w-full items-center gap-2 rounded-xl border border-line bg-white/[0.03] px-2.5 py-1.5">
            <Paperclip className="size-3.5 shrink-0 text-muted" />
            <span className="truncate font-mono text-[11px] text-ink-dim" dir="ltr">
              {message.attachment.name}
            </span>
            {message.attachment.note !== undefined && (
              <span className="shrink-0 text-[10px] text-muted">{message.attachment.note}</span>
            )}
          </span>
        )}
      </div>
    </motion.article>
  );
}

export function EmailThread({
  messages,
  height = 'h-[26rem]',
  emptyHint,
}: {
  messages: EmailMessage[];
  height?: string;
  emptyHint?: string;
}): ReactNode {
  return (
    <div className={clsx('scroll-slim space-y-3 overflow-y-auto pe-1', height)}>
      {messages.length === 0 && emptyHint !== undefined && (
        <p className="py-10 text-center text-xs text-muted">{emptyHint}</p>
      )}
      {messages.map((message) => (
        <EmailCard key={message.id} message={message} />
      ))}
    </div>
  );
}
