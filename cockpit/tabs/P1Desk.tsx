'use client';

// P1 — Complaint & Delivery Desk.
//
// Send a message (preset or your own) and the desk's real processMessage runs:
// language detection, intent classification, KB grounding, ticketing, severity
// grading, escalation. What you see in the chat pane is the reply it actually
// produced; what you see in the tables is the store it actually wrote.
import { AlertTriangle, ListChecks, PlayCircle, RotateCcw, Timer } from 'lucide-react';
import { useCallback, useEffect, useState, type ReactNode } from 'react';
import { Donut, HBar, VBar } from '../components/charts/Charts';
import { EmailThread, type EmailMessage } from '../components/chrome/EmailCard';
import { WhatsAppPane, type ChatMessage } from '../components/chrome/WhatsAppPane';
import { Composer } from '../components/ui/Composer';
import { DataTable, type Column } from '../components/ui/DataTable';
import { EventFeed } from '../components/ui/EventFeed';
import { KpiStrip, type Kpi } from '../components/ui/KpiStrip';
import { RunMeta, TraceDrawer } from '../components/ui/RunTrace';
import { TabHeader } from '../components/ui/TabHeader';
import { Button, Chip, EmptyState, GlassCard, SectionLabel } from '../components/ui/primitives';
import { api } from '../lib/api';
import { t } from '../lib/i18n';
import { actionLabel, formatDuration, shortId, statusTone } from '../lib/labels';
import { useCockpit } from '../lib/state';
import type { TabMeta } from '../lib/tabs';
import type { InboundMessage, OutboundMessage, Preset, RunEnvelope, StoreRecord } from '../lib/types';
import { useAgentRun } from '../lib/useAgentRun';
import type {
  ContactFields,
  EscalationFields,
  ProcessOutcome,
  TicketFields,
} from '../../agents/01-complaint-delivery-desk/types';

interface Board {
  presets: Preset[];
  inbound: { whatsapp: InboundMessage[]; email: InboundMessage[] };
  tickets: StoreRecord[];
  escalations: StoreRecord[];
  contacts: StoreRecord[];
  followUpIntervalHours: number;
}

interface MessageResult {
  message: InboundMessage;
  outcome: ProcessOutcome;
  tickets: StoreRecord[];
  escalations: StoreRecord[];
}

interface CycleResult {
  report: { outcomes: ProcessOutcome[]; followUpsSent: number };
  tickets: StoreRecord[];
  escalations: StoreRecord[];
}

const ticketFields = (record: StoreRecord): TicketFields => record.fields as TicketFields;
const escalationFields = (record: StoreRecord): EscalationFields => record.fields as EscalationFields;

export function P1Desk({ tab }: { tab: TabMeta }): ReactNode {
  const { lang, clock, pause, events } = useCockpit();
  const { run, busy, error, last } = useAgentRun();

  const [board, setBoard] = useState<Board | null>(null);
  const [chat, setChat] = useState<ChatMessage[]>([]);
  const [mails, setMails] = useState<EmailMessage[]>([]);
  const [typing, setTyping] = useState(false);
  const [internal, setInternal] = useState<OutboundMessage[]>([]);
  const [batch, setBatch] = useState<ProcessOutcome[] | null>(null);

  const [presetId, setPresetId] = useState<string | null>(null);
  const [text, setText] = useState('');
  const [channel, setChannel] = useState<'whatsapp' | 'email'>('whatsapp');

  const loadBoard = useCallback(async () => {
    const next = await api.get<Board>('/p1/board');
    setBoard(next);
    if (next.presets.length > 0 && presetId === null && text === '') {
      const first = next.presets[0];
      if (first !== undefined) {
        setPresetId(first.id);
        setText(first.body);
        setChannel(first.channel);
      }
    }
  }, [presetId, text]);

  useEffect(() => {
    void loadBoard();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const selectPreset = (preset: Preset | null): void => {
    if (preset === null) {
      setPresetId(null);
      setText('');
      return;
    }
    setPresetId(preset.id);
    setText(preset.body);
    setChannel(preset.channel);
  };

  const sendMessage = async (): Promise<void> => {
    const preset = board?.presets.find((item) => item.id === presetId) ?? null;
    const usingPreset = preset !== null && preset.body === text;
    const at = usingPreset ? (preset.receivedAt ?? clock) : clock;
    const from = usingPreset
      ? (preset.from ?? '')
      : channel === 'email'
        ? 'walk-in@raynix-mock.example'
        : '+966500999000';
    const name = usingPreset ? (preset.name ?? 'Walk-in contact') : 'Walk-in contact';
    const subject = usingPreset ? preset.subject : 'Message from the cockpit';
    const localId = `local-${Date.now()}`;

    // 1. show the inbound message in the right channel chrome
    if (channel === 'whatsapp') {
      setChat((current) => [...current, { id: localId, direction: 'in', body: text, at }]);
    } else {
      setMails((current) => [
        ...current,
        {
          id: localId,
          direction: 'in',
          from,
          to: 'desk@raynix-mock.example',
          subject: subject ?? 'Message from the cockpit',
          body: text,
          at,
        },
      ]);
    }

    // 2. the agent is thinking (animation only — real latency is reported below)
    setTyping(true);
    await pause(650);

    const envelope = await run(() =>
      api.post<RunEnvelope<MessageResult>>('/p1/message', {
        ...(usingPreset ? { id: preset.id } : {}),
        body: text,
        channel,
        from,
        name,
        ...(subject !== undefined ? { subject } : {}),
        receivedAt: at,
        now: clock,
      })
    );
    setTyping(false);
    if (envelope === null) return;

    // 3. render exactly what the desk sent back, on the channel it used
    const { outcome } = envelope.result;
    const label = actionLabel(lang, outcome.action);
    const toCustomer = envelope.outbound.filter((message) => message.to === from);
    const toOthers = envelope.outbound.filter((message) => message.to !== from);

    if (channel === 'whatsapp') {
      setChat((current) => [
        ...current,
        ...toCustomer.map((message, index) => ({
          id: `${envelope.result.message.id}-out-${index}`,
          direction: 'out' as const,
          body: message.body,
          at: message.at,
          status: 'read' as const,
          label: label.text[lang],
          labelTone: label.tone,
        })),
      ]);
      if (toCustomer.length === 0) {
        setChat((current) => [
          ...current,
          {
            id: `${envelope.result.message.id}-note`,
            direction: 'out',
            body:
              lang === 'en'
                ? 'No reply sent — the desk recognised this message as already handled.'
                : 'لم يُرسل رد — تعرّف المكتب على الرسالة كمعالجة مسبقاً.',
            at: clock,
            status: 'sent',
            label: label.text[lang],
            labelTone: label.tone,
          },
        ]);
      }
    } else {
      setMails((current) => [
        ...current,
        ...toCustomer.map((message, index) => ({
          id: `${envelope.result.message.id}-out-${index}`,
          direction: 'out' as const,
          from: 'desk@raynix-mock.example',
          to: message.to,
          subject: message.subject ?? '(no subject)',
          body: message.body,
          at: message.at,
          sent: true,
        })),
      ]);
    }

    setInternal((current) => [...toOthers, ...current].slice(0, 8));
    setBoard((current) =>
      current === null
        ? current
        : { ...current, tickets: envelope.result.tickets, escalations: envelope.result.escalations }
    );
  };

  const runCycle = async (): Promise<void> => {
    const envelope = await run(() => api.post<RunEnvelope<CycleResult>>('/p1/cycle', { now: clock }));
    if (envelope === null) return;
    setBatch(envelope.result.report.outcomes);
    setInternal((current) =>
      [...envelope.outbound.filter((message) => message.to.includes('000001') || message.to.includes('manager')), ...current].slice(0, 8)
    );
    setBoard((current) =>
      current === null
        ? current
        : { ...current, tickets: envelope.result.tickets, escalations: envelope.result.escalations }
    );
  };

  const runFollowUps = async (): Promise<void> => {
    const envelope = await run(() =>
      api.post<RunEnvelope<{ followUpsSent: number; tickets: StoreRecord[] }>>('/p1/followups', { now: clock })
    );
    if (envelope === null) return;
    setBoard((current) => (current === null ? current : { ...current, tickets: envelope.result.tickets }));
  };

  const reset = async (): Promise<void> => {
    const envelope = await run(() => api.post<RunEnvelope<{ seededContacts: number }>>('/p1/seed', {}));
    if (envelope === null) return;
    setChat([]);
    setMails([]);
    setInternal([]);
    setBatch(null);
    await loadBoard();
  };

  // ── Derived views (straight from the agent's own records) ──────────────────
  const tickets = board?.tickets ?? [];
  const escalations = board?.escalations ?? [];
  const outletByContact = new Map(
    (board?.contacts ?? []).map((record) => [record.id, (record.fields as ContactFields).outlet])
  );
  const byStatus = (status: string): number =>
    tickets.filter((record) => ticketFields(record).status === status).length;
  const responseTimes = tickets
    .map((record) => ticketFields(record).response_time_sec)
    .filter((value): value is number => typeof value === 'number');
  const avgResponse =
    responseTimes.length === 0
      ? null
      : responseTimes.reduce((sum, value) => sum + value, 0) / responseTimes.length;
  const sessionCount = (type: string): number => events.filter((event) => event.event_type === type).length;

  const kpis: Kpi[] = [
    { label: lang === 'en' ? 'Tickets' : 'التذاكر', value: tickets.length },
    { label: lang === 'en' ? 'Open' : 'مفتوحة', value: byStatus('open'), tone: 'warn' },
    { label: lang === 'en' ? 'Escalated' : 'مُصعّدة', value: byStatus('escalated'), tone: 'crit' },
    { label: lang === 'en' ? 'Resolved' : 'مُغلقة', value: byStatus('resolved'), tone: 'ok' },
    {
      label: lang === 'en' ? 'Avg first response' : 'متوسط أول رد',
      value: formatDuration(avgResponse),
      tone: 'info',
    },
    {
      label: lang === 'en' ? 'Answered, no ticket' : 'أُجيب دون تذكرة',
      value: sessionCount('faq_answered') + sessionCount('status_answered_live'),
      sub: lang === 'en' ? 'this session' : 'هذه الجلسة',
      tone: 'ok',
    },
  ];

  const groupCount = (key: keyof TicketFields): { label: string; value: number }[] => {
    const counts = new Map<string, number>();
    for (const record of tickets) {
      const value = String(ticketFields(record)[key] ?? 'unknown');
      counts.set(value, (counts.get(value) ?? 0) + 1);
    }
    return [...counts.entries()]
      .sort((a, b) => b[1] - a[1])
      .map(([label, value]) => ({ label, value }));
  };

  const ticketColumns: Column<StoreRecord>[] = [
    {
      key: 'outlet',
      header: lang === 'en' ? 'Outlet' : 'المنشأة',
      render: (row) => (
        <span dir="auto">{outletByContact.get(ticketFields(row).contact_id) ?? ticketFields(row).contact}</span>
      ),
    },
    {
      key: 'category',
      header: lang === 'en' ? 'Category' : 'التصنيف',
      render: (row) => <span className="font-mono text-[11px]">{ticketFields(row).category}</span>,
    },
    {
      key: 'channel',
      header: lang === 'en' ? 'Channel' : 'القناة',
      render: (row) => (
        <span className="text-[11px]">
          {ticketFields(row).channel === 'whatsapp' ? t(lang, 'whatsapp') : t(lang, 'email')}
          <span className="ms-1 opacity-60">· {ticketFields(row).language.toUpperCase()}</span>
        </span>
      ),
    },
    {
      key: 'severity',
      header: lang === 'en' ? 'Severity' : 'الأهمية',
      render: (row) => (
        <Chip tone={statusTone(ticketFields(row).severity)}>
          {t(lang, ticketFields(row).severity === 'critical' ? 'critical' : 'routine')}
        </Chip>
      ),
    },
    {
      key: 'status',
      header: lang === 'en' ? 'Status' : 'الحالة',
      render: (row) => (
        <Chip tone={statusTone(ticketFields(row).status)}>{t(lang, ticketFields(row).status)}</Chip>
      ),
    },
    {
      key: 'response',
      header: lang === 'en' ? '1st response' : 'أول رد',
      align: 'end',
      mono: true,
      render: (row) => formatDuration(ticketFields(row).response_time_sec),
    },
    {
      key: 'actions',
      header: '',
      align: 'end',
      render: (row) =>
        ticketFields(row).status === 'resolved' ? null : (
          <Button
            size="sm"
            variant="ghost"
            busy={busy}
            onClick={() => {
              void run(() =>
                api.post<RunEnvelope<{ tickets: StoreRecord[] }>>('/p1/resolve', {
                  ticketId: row.id,
                  now: clock,
                })
              ).then((envelope) => {
                if (envelope !== null) {
                  setBoard((current) =>
                    current === null ? current : { ...current, tickets: envelope.result.tickets }
                  );
                }
              });
            }}
          >
            {lang === 'en' ? 'Resolve' : 'إغلاق'}
          </Button>
        ),
    },
  ];

  return (
    <div className="space-y-4">
      <TabHeader
        tab={tab}
        actions={
          <>
            <Button variant="ghost" size="sm" onClick={() => void reset()} busy={busy}>
              <RotateCcw className="size-3.5" />
              {t(lang, 'reset')}
            </Button>
            <Button variant="ghost" size="sm" onClick={() => void runFollowUps()} busy={busy}>
              <Timer className="size-3.5" />
              {lang === 'en'
                ? `Follow-ups (${board?.followUpIntervalHours ?? 24}h rule)`
                : `المتابعات (قاعدة ${board?.followUpIntervalHours ?? 24} ساعة)`}
            </Button>
            <Button size="sm" onClick={() => void runCycle()} busy={busy}>
              <PlayCircle className="size-3.5" />
              {lang === 'en' ? 'Run cycle (all channels)' : 'تشغيل الدورة (كل القنوات)'}
            </Button>
          </>
        }
      />

      <KpiStrip items={kpis} />

      {error !== null && (
        <div className="glass border-crit/40 px-4 py-3 text-xs text-crit">{error}</div>
      )}

      <div className="grid gap-4 xl:grid-cols-12">
        {/* Simulator */}
        <GlassCard
          className="xl:col-span-7"
          title={lang === 'en' ? 'Live simulator' : 'المحاكي المباشر'}
          subtitle={
            lang === 'en'
              ? 'A real message through the real desk, on the channel it arrived on.'
              : 'رسالة حقيقية تمر بالمكتب الحقيقي، على القناة التي وصلت منها.'
          }
          actions={<RunMeta envelope={last} />}
        >
          <div className="space-y-3">
            {channel === 'whatsapp' ? (
              <WhatsAppPane
                contactName={
                  board?.presets.find((preset) => preset.id === presetId)?.name ?? 'Walk-in contact'
                }
                contactHandle={
                  board?.presets.find((preset) => preset.id === presetId)?.from ?? '+966500999000'
                }
                messages={chat}
                typing={typing}
                emptyHint={
                  lang === 'en' ? 'Send a message to start the conversation.' : 'أرسل رسالة لبدء المحادثة.'
                }
              />
            ) : (
              <EmailThread
                messages={mails}
                emptyHint={lang === 'en' ? 'The inbox is empty.' : 'صندوق البريد فارغ.'}
              />
            )}

            <Composer
              presets={board?.presets ?? []}
              selectedPresetId={presetId}
              onSelectPreset={selectPreset}
              text={text}
              onTextChange={setText}
              channel={channel}
              onChannelChange={setChannel}
              onSend={() => void sendMessage()}
              busy={busy}
            />

            <TraceDrawer envelope={last} />
          </div>
        </GlassCard>

        {/* Escalations + tickets */}
        <div className="space-y-4 xl:col-span-5">
          <GlassCard
            title={
              <span className="flex items-center gap-2">
                <AlertTriangle className="size-3.5 text-crit" />
                {lang === 'en' ? 'Critical escalations' : 'التصعيدات الحرجة'}
              </span>
            }
            subtitle={
              lang === 'en'
                ? 'Sent to a human manager over WhatsApp and email.'
                : 'تُرسل إلى مدير بشري عبر واتساب والبريد.'
            }
          >
            {escalations.length === 0 ? (
              <EmptyState>
                {lang === 'en' ? 'Nothing escalated yet.' : 'لا توجد تصعيدات بعد.'}
              </EmptyState>
            ) : (
              <div className="space-y-2">
                {escalations.map((record) => {
                  const fields = escalationFields(record);
                  const acked = fields.ack_at !== null;
                  return (
                    <div key={record.id} className="rounded-xl border border-crit/25 bg-crit/[0.06] p-3">
                      <div className="flex items-start justify-between gap-2">
                        <Chip tone="crit">{t(lang, 'critical')}</Chip>
                        {acked ? (
                          <Chip tone="ok">
                            {lang === 'en' ? 'manager acknowledged' : 'أقرّ المدير بالاستلام'}
                          </Chip>
                        ) : (
                          <Button
                            size="sm"
                            variant="ghost"
                            busy={busy}
                            onClick={() => {
                              void run(() =>
                                api.post<RunEnvelope<{ escalations: StoreRecord[] }>>('/p1/ack', {
                                  escalationId: record.id,
                                  now: clock,
                                })
                              ).then((envelope) => {
                                if (envelope !== null) {
                                  setBoard((current) =>
                                    current === null
                                      ? current
                                      : { ...current, escalations: envelope.result.escalations }
                                  );
                                }
                              });
                            }}
                          >
                            {lang === 'en' ? 'Acknowledge' : 'إقرار المدير'}
                          </Button>
                        )}
                      </div>
                      <p className="mt-2 text-xs leading-relaxed text-ink" dir="auto">
                        {fields.reason}
                      </p>
                      <p className="mt-1 text-[11px] leading-relaxed text-muted" dir="auto">
                        {fields.summary}
                      </p>
                      <p className="num mt-1 text-[10px] text-muted" dir="ltr">
                        {fields.notified_at.slice(0, 16).replace('T', ' ')} UTC · {shortId(fields.ticket_id)}
                      </p>
                    </div>
                  );
                })}
              </div>
            )}

            {internal.length > 0 && (
              <div className="mt-3">
                <SectionLabel>
                  {lang === 'en' ? 'Internal notifications sent' : 'الإشعارات الداخلية المرسلة'}
                </SectionLabel>
                <div className="space-y-1.5">
                  {internal.map((message) => (
                    <div
                      key={message.id}
                      className="rounded-lg border border-line bg-white/[0.02] px-2.5 py-1.5 text-[11px] text-muted"
                    >
                      <span className="font-mono text-accent/80" dir="ltr">
                        {message.channel} → {message.to}
                      </span>
                      <p className="mt-0.5 line-clamp-2 whitespace-pre-wrap text-ink-dim" dir="auto">
                        {message.body}
                      </p>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </GlassCard>

          {batch !== null && (
            <GlassCard
              title={
                <span className="flex items-center gap-2">
                  <ListChecks className="size-3.5 text-accent" />
                  {lang === 'en' ? 'Batch cycle result' : 'نتيجة الدورة'}
                </span>
              }
              subtitle={
                lang === 'en'
                  ? 'Every pending WhatsApp and email message, processed in one pass.'
                  : 'كل رسائل واتساب والبريد المعلّقة، معالجة في مرور واحد.'
              }
            >
              <div className="space-y-1.5">
                {batch.map((outcome) => {
                  const label = actionLabel(lang, outcome.action);
                  return (
                    <div
                      key={outcome.messageId}
                      className="flex items-center justify-between gap-2 rounded-lg border border-line bg-white/[0.02] px-2.5 py-1.5"
                    >
                      <span className="font-mono text-[11px] text-ink-dim" dir="ltr">
                        {outcome.messageId}
                      </span>
                      <Chip tone={label.tone}>{label.text[lang]}</Chip>
                    </div>
                  );
                })}
              </div>
            </GlassCard>
          )}
        </div>
      </div>

      {/* Tickets */}
      <GlassCard
        title={lang === 'en' ? 'Tickets' : 'التذاكر'}
        subtitle={
          lang === 'en'
            ? 'The Tickets table in the data store, exactly as the desk wrote it.'
            : 'جدول التذاكر في مخزن البيانات، كما كتبه المكتب تماماً.'
        }
      >
        <DataTable
          rows={tickets}
          columns={ticketColumns}
          rowKey={(row) => row.id}
          highlight={(row) => ticketFields(row).status === 'escalated'}
          emptyHint={
            lang === 'en'
              ? 'No tickets yet — send a complaint or run the cycle.'
              : 'لا توجد تذاكر — أرسل شكوى أو شغّل الدورة.'
          }
        />
      </GlassCard>

      {/* Charts + feed */}
      <div className="grid gap-4 lg:grid-cols-4">
        <GlassCard title={lang === 'en' ? 'Tickets by category' : 'التذاكر حسب التصنيف'}>
          <HBar data={groupCount('category')} />
        </GlassCard>
        <GlassCard title={lang === 'en' ? 'Arabic / English' : 'العربية / الإنجليزية'}>
          <Donut
            data={groupCount('language').map((datum) => ({
              ...datum,
              label: datum.label.toUpperCase(),
              tone: datum.label === 'ar' ? ('accent' as const) : ('accent2' as const),
            }))}
            centerValue={String(tickets.length)}
            centerLabel={lang === 'en' ? 'tickets' : 'تذاكر'}
          />
        </GlassCard>
        <GlassCard title={lang === 'en' ? 'Channel mix' : 'توزيع القنوات'}>
          <Donut data={groupCount('channel')} />
        </GlassCard>
        <GlassCard title={lang === 'en' ? 'First response per ticket (s)' : 'زمن أول رد لكل تذكرة (ث)'}>
          <VBar
            data={tickets.map((record) => ({
              label: shortId(record.id).replace('…', ''),
              value: ticketFields(record).response_time_sec ?? 0,
              tone: 'accent2' as const,
            }))}
            unit="s"
          />
        </GlassCard>
      </div>

      <GlassCard
        title={t(lang, 'liveFeed')}
        subtitle={
          lang === 'en'
            ? 'Rows appended to data/kpi_events.jsonl by the agents themselves.'
            : 'أسطر يضيفها الوكلاء أنفسهم إلى data/kpi_events.jsonl.'
        }
      >
        <EventFeed height="h-56" />
      </GlassCard>
    </div>
  );
}
