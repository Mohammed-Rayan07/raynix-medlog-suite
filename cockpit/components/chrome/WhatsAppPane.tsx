'use client';

// WhatsApp chrome. The colours are WhatsApp's own so the pane reads like a real
// conversation; the message bodies are always exactly what the agent produced.
import clsx from 'clsx';
import { AnimatePresence, motion } from 'framer-motion';
import { Check, CheckCheck, Phone, Video } from 'lucide-react';
import { useEffect, useRef, type ReactNode } from 'react';
import { Chip, type Tone } from '../ui/primitives';

export interface ChatMessage {
  id: string;
  direction: 'in' | 'out';
  body: string;
  /** ISO timestamp; only HH:MM is shown, as WhatsApp does. */
  at: string;
  /** Delivery state for outgoing messages. */
  status?: 'sent' | 'read';
  /** Optional annotation above the bubble, e.g. "agent reply · ticket opened". */
  label?: string;
  labelTone?: Tone;
}

const clock = (iso: string): string => (iso.length >= 16 ? iso.slice(11, 16) : iso);

function Ticks({ status }: { status: 'sent' | 'read' }): ReactNode {
  if (status === 'sent') return <Check className="size-3.5 text-white/50" strokeWidth={2.6} />;
  return <CheckCheck className="size-3.5 text-wa-tick" strokeWidth={2.6} />;
}

export function TypingDots(): ReactNode {
  return (
    <span className="inline-flex items-center gap-1 px-1 py-0.5">
      {[0, 1, 2].map((index) => (
        <motion.span
          key={index}
          className="size-1.5 rounded-full bg-white/70"
          animate={{ opacity: [0.25, 1, 0.25], y: [0, -2, 0] }}
          transition={{ duration: 1, repeat: Infinity, delay: index * 0.16, ease: 'easeInOut' }}
        />
      ))}
    </span>
  );
}

export function WhatsAppPane({
  contactName,
  contactHandle,
  messages,
  typing = false,
  height = 'h-[26rem]',
  emptyHint,
}: {
  contactName: string;
  contactHandle: string;
  messages: ChatMessage[];
  typing?: boolean;
  height?: string;
  emptyHint?: string;
}): ReactNode {
  const scroller = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    const node = scroller.current;
    if (node !== null) node.scrollTo({ top: node.scrollHeight, behavior: 'smooth' });
  }, [messages.length, typing]);

  return (
    <div className="glass overflow-hidden">
      {/* Header — WhatsApp's dark-teal bar */}
      <div className="flex items-center gap-3 bg-wa-header px-3 py-2.5">
        <span className="grid size-9 shrink-0 place-items-center rounded-full bg-wa-teal text-sm font-semibold text-white/90">
          {contactName.trim().slice(0, 1).toUpperCase()}
        </span>
        <div className="min-w-0 flex-1">
          <div className="truncate text-sm font-medium text-white" dir="auto">
            {contactName}
          </div>
          <div className="truncate text-[11px] text-white/60" dir="ltr">
            {typing ? 'typing…' : contactHandle}
          </div>
        </div>
        <Video className="size-4 text-white/45" />
        <Phone className="size-4 text-white/45" />
      </div>

      {/* Conversation */}
      <div ref={scroller} className={clsx('wa-wallpaper scroll-slim space-y-2 overflow-y-auto p-3', height)}>
        {messages.length === 0 && emptyHint !== undefined && (
          <p className="py-10 text-center text-xs text-white/35">{emptyHint}</p>
        )}

        <AnimatePresence initial={false}>
          {messages.map((message) => {
            const outgoing = message.direction === 'out';
            return (
              <motion.div
                key={message.id}
                initial={{ opacity: 0, y: 10, scale: 0.98 }}
                animate={{ opacity: 1, y: 0, scale: 1 }}
                transition={{ duration: 0.22, ease: 'easeOut' }}
                className={clsx('flex flex-col gap-1', outgoing ? 'items-end' : 'items-start')}
              >
                {message.label !== undefined && (
                  <Chip tone={message.labelTone ?? 'info'} className="scale-90">
                    {message.label}
                  </Chip>
                )}
                <div
                  className={clsx(
                    'relative max-w-[84%] rounded-lg px-2.5 py-1.5 text-[13px] leading-relaxed text-white/92 shadow-md',
                    outgoing ? 'bg-wa-out bubble-tail-out' : 'bg-wa-in bubble-tail-in'
                  )}
                >
                  {/* dir="auto" so Arabic bodies lay out RTL whatever the UI language is */}
                  <p className="whitespace-pre-wrap break-words" dir="auto">
                    {message.body}
                  </p>
                  <span className="mt-0.5 flex items-center justify-end gap-1 text-[10px] text-white/45">
                    {clock(message.at)}
                    {outgoing && <Ticks status={message.status ?? 'read'} />}
                  </span>
                </div>
              </motion.div>
            );
          })}
        </AnimatePresence>

        {typing && (
          <motion.div
            initial={{ opacity: 0, y: 6 }}
            animate={{ opacity: 1, y: 0 }}
            className="flex items-start"
          >
            <div className="bubble-tail-in relative rounded-lg bg-wa-in px-2.5 py-2 shadow-md">
              <TypingDots />
            </div>
          </motion.div>
        )}
      </div>
    </div>
  );
}
