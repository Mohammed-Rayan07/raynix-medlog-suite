'use client';

// P6 — Live Stock & Delivery Status.
//
// This agent is a plug-in for the desk, so every query here is a real P1
// message. The Before/After switch is not a UI trick: "desk alone" runs in the
// bridge process, which never registers the status tool, and "plug-in on" runs
// in a fresh child process that registers it — because registerStatusTool() is
// one-way and cannot be undone inside a live process.
import clsx from 'clsx';
import {
  Boxes,
  PackageSearch,
  Radio,
  RotateCcw,
  Search,
  ShieldQuestion,
  Truck,
} from 'lucide-react';
import { useCallback, useEffect, useState, type ReactNode } from 'react';
import { EmailThread, type EmailMessage } from '../components/chrome/EmailCard';
import { WhatsAppPane, type ChatMessage } from '../components/chrome/WhatsAppPane';
import { LlmChip } from '../components/ui/Composer';
import { EventFeed } from '../components/ui/EventFeed';
import { KpiStrip, type Kpi } from '../components/ui/KpiStrip';
import { RunMeta, TraceDrawer } from '../components/ui/RunTrace';
import { TabHeader } from '../components/ui/TabHeader';
import {
  Button,
  Chip,
  EmptyState,
  GlassCard,
  SectionLabel,
  Segmented,
  Tooltip,
} from '../components/ui/primitives';
import { api } from '../lib/api';
import { t } from '../lib/i18n';
import { actionLabel, statusTone } from '../lib/labels';
import { useCockpit } from '../lib/state';
import type { TabMeta } from '../lib/tabs';
import type { InboundMessage, Preset, RunEnvelope, StoreRecord } from '../lib/types';
import { useAgentRun } from '../lib/useAgentRun';
import type { ProcessOutcome } from '../../agents/01-complaint-delivery-desk/types';
import type { LookupResult } from '../../agents/06-live-status/types';

interface StatusPreset extends Preset {
  outletName: string;
  withoutTool?: boolean;
}

interface Trip {
  id: string;
  driver_name: string;
  outlet: string;
  eta: string;
  status: string;
  last_checkin: string | null;
}

interface InventoryItem {
  sku: string;
  desc: string;
  on_hand: number;
  reorder_point: number;
  is_critical: boolean;
}

interface Board {
  presets: StatusPreset[];
  trips: Trip[];
  inventory: InventoryItem[];
  tickets: StoreRecord[];
  contacts: StoreRecord[];
}

interface AskResult {
  message: InboundMessage;
  outcome: ProcessOutcome;
  tickets: StoreRecord[];
  escalations: StoreRecord[];
}

interface LookupPayload {
  body: string;
  outlet: string;
  lookup: LookupResult;
}

const stamp = (iso: string): string => `${iso.slice(0, 10)} ${iso.slice(11, 16)} UTC`;

export function P6LiveStatus({ tab }: { tab: TabMeta }): ReactNode {
  const { lang, clock, pause, events } = useCockpit();
  const { run, busy, error, last } = useAgentRun();

  const [board, setBoard] = useState<Board | null>(null);
  const [chat, setChat] = useState<ChatMessage[]>([]);
  const [mails, setMails] = useState<EmailMessage[]>([]);
  const [typing, setTyping] = useState(false);
  const [lookup, setLookup] = useState<LookupPayload | null>(null);
  const [lastAsk, setLastAsk] = useState<{ outcome: ProcessOutcome; withTool: boolean } | null>(null);

  const [presetId, setPresetId] = useState<string | null>(null);
  const [text, setText] = useState('');
  const [withTool, setWithTool] = useState(false);

  const loadBoard = useCallback(async () => {
    const next = await api.get<Board>('/p6/board');
    setBoard(next);
    return next;
  }, []);

  useEffect(() => {
    void loadBoard().then((next) => {
      const first = next.presets[0];
      if (first !== undefined) {
        setPresetId(first.id);
        setText(first.body);
        setWithTool(first.withoutTool !== true);
      }
    });
  }, [loadBoard]);

  const preset = board?.presets.find((item) => item.id === presetId) ?? null;
  const usingPreset = preset !== null && preset.body === text;
  const channel = preset?.channel ?? 'whatsapp';

  const ask = async (): Promise<void> => {
    const at = usingPreset ? (preset.receivedAt ?? clock) : clock;
    const from = usingPreset ? (preset.from ?? '') : '+966500999000';
    const localId = `local-${Date.now()}`;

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
          subject: preset?.subject ?? 'Status question from the cockpit',
          body: text,
          at,
        },
      ]);
    }

    setTyping(true);
    setLookup(null);
    await pause(650);

    // With the tool on, show what its deterministic layer resolved. This is a
    // separate read-only call to the agent's own lookupStatus(), never a guess.
    if (withTool) {
      const resolved = await run(() =>
        api.post<RunEnvelope<LookupPayload>>('/p6/lookup', {
          body: text,
          outlet: usingPreset ? preset.outletName : '',
        })
      );
      if (resolved !== null) setLookup(resolved.result);
    }

    const envelope = await run(() =>
      api.post<RunEnvelope<AskResult>>('/p6/ask', {
        ...(usingPreset ? { id: preset.id } : {}),
        body: text,
        channel,
        from,
        name: usingPreset ? (preset.name ?? '') : 'Walk-in contact',
        ...(preset?.subject !== undefined ? { subject: preset.subject } : {}),
        receivedAt: at,
        now: clock,
        withTool,
      })
    );
    setTyping(false);
    if (envelope === null) return;

    const { outcome } = envelope.result;
    setLastAsk({ outcome, withTool });
    const label = actionLabel(outcome.action);
    const toCustomer = envelope.outbound.filter((message) => message.to === from);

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

    setBoard((current) => (current === null ? current : { ...current, tickets: envelope.result.tickets }));
  };

  const resolveOnly = async (): Promise<void> => {
    const envelope = await run(() =>
      api.post<RunEnvelope<LookupPayload>>('/p6/lookup', {
        body: text,
        outlet: usingPreset ? preset.outletName : '',
      })
    );
    if (envelope !== null) setLookup(envelope.result);
  };

  const reset = async (): Promise<void> => {
    const envelope = await run(() => api.post<RunEnvelope<{ seededContacts: number }>>('/p6/seed', {}));
    if (envelope === null) return;
    setChat([]);
    setMails([]);
    setLookup(null);
    setLastAsk(null);
    await loadBoard();
  };

  // ── Derived views ──────────────────────────────────────────────────────────
  const sessionCount = (type: string): number => events.filter((event) => event.event_type === type).length;
  const resolvedTripIds = new Set((lookup?.lookup.trips ?? []).map((trip) => trip.id));
  const resolvedSkus = new Set((lookup?.lookup.items ?? []).map((item) => item.sku));

  const kpis: Kpi[] = [
    {
      label: lang === 'en' ? 'Answered from live data' : 'أُجيب من بيانات حقيقية',
      value: sessionCount('status_answered_live'),
      sub: lang === 'en' ? 'this session' : 'هذه الجلسة',
      tone: 'ok',
    },
    {
      label: lang === 'en' ? 'Declined to guess' : 'رفض التخمين',
      value: sessionCount('status_lookup_declined'),
      sub: lang === 'en' ? 'handed back to the desk' : 'أُعيدت للمكتب',
      tone: 'warn',
    },
    {
      label: lang === 'en' ? 'Answered from the KB' : 'أُجيب من قاعدة المعرفة',
      value: sessionCount('faq_answered'),
      tone: 'info',
    },
    {
      label: lang === 'en' ? 'Routed to a human' : 'حُوّلت لموظف',
      value: sessionCount('routed_to_team'),
      tone: 'warn',
    },
    { label: lang === 'en' ? 'Trips visible' : 'رحلات مرئية', value: board?.trips.length ?? 0 },
    { label: lang === 'en' ? 'SKUs visible' : 'أصناف مرئية', value: board?.inventory.length ?? 0 },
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
            <Tooltip label={t(lang, 'toolProcessTip')} side="bottom">
              <span className="inline-flex items-center gap-2 rounded-xl border border-line bg-white/[0.03] px-2 py-1.5">
                <Radio className="size-3.5 text-muted" />
                <Segmented
                  size="sm"
                  value={withTool ? 'on' : 'off'}
                  onChange={(value) => setWithTool(value === 'on')}
                  options={[
                    { value: 'off', label: lang === 'en' ? 'Desk alone' : 'المكتب وحده' },
                    { value: 'on', label: lang === 'en' ? 'Plug-in on' : 'الأداة مفعّلة' },
                  ]}
                />
              </span>
            </Tooltip>
          </>
        }
      />

      <KpiStrip items={kpis} />

      {error !== null && <div className="glass border-crit/40 px-4 py-3 text-xs text-crit">{error}</div>}

      <div className="grid gap-4 xl:grid-cols-12">
        <GlassCard
          className="xl:col-span-7"
          title={
            <span className="flex items-center gap-2">
              <PackageSearch className="size-3.5 text-accent" />
              {lang === 'en' ? '“Where is my order?”' : '«وين طلبي؟»'}
            </span>
          }
          subtitle={
            withTool
              ? lang === 'en'
                ? 'Running in a fresh process with the plug-in registered — the desk can answer from live records.'
                : 'يعمل في عملية جديدة مع تفعيل الأداة — يستطيع المكتب الإجابة من السجلات الحقيقية.'
              : lang === 'en'
                ? 'Running in the bridge process, which never registers the plug-in — this is the desk on its own.'
                : 'يعمل في عملية الجسر التي لا تُفعّل الأداة أبداً — هذا هو المكتب وحده.'
          }
          actions={<RunMeta envelope={last} />}
        >
          <div className="space-y-3">
            {channel === 'whatsapp' ? (
              <WhatsAppPane
                contactName={preset?.name ?? 'Walk-in contact'}
                contactHandle={preset?.from ?? '+966500999000'}
                messages={chat}
                typing={typing}
                emptyHint={lang === 'en' ? 'Ask a status question.' : 'اسأل عن حالة الطلب.'}
              />
            ) : (
              <EmailThread
                messages={mails}
                emptyHint={lang === 'en' ? 'The inbox is empty.' : 'صندوق البريد فارغ.'}
              />
            )}

            <div>
              <SectionLabel>{t(lang, 'preset')}</SectionLabel>
              <div className="flex flex-wrap gap-1.5">
                {(board?.presets ?? []).map((item) => {
                  const active = item.id === presetId;
                  return (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() => {
                        setPresetId(item.id);
                        setText(item.body);
                        setWithTool(item.withoutTool !== true);
                        setLookup(null);
                      }}
                      className={clsx(
                        'flex items-center gap-1.5 rounded-xl border px-2.5 py-1.5 text-[11px] transition-all duration-150',
                        active
                          ? 'border-accent/50 bg-accent/12 text-accent'
                          : 'border-line bg-white/[0.02] text-ink-dim hover:border-accent/30 hover:text-ink'
                      )}
                    >
                      <span className="rounded bg-white/8 px-1 py-px font-mono text-[9px] uppercase">
                        {item.language}
                      </span>
                      {item.label[lang]}
                    </button>
                  );
                })}
                <button
                  type="button"
                  onClick={() => {
                    setPresetId(null);
                    setText('');
                    setLookup(null);
                  }}
                  className={clsx(
                    'rounded-xl border px-2.5 py-1.5 text-[11px] transition-all duration-150',
                    presetId === null
                      ? 'border-warn/50 bg-warn/10 text-warn'
                      : 'border-line bg-white/[0.02] text-ink-dim hover:border-warn/40'
                  )}
                >
                  {t(lang, 'custom')}
                </button>
              </div>
            </div>

            {preset?.note !== undefined && usingPreset && (
              <p className="text-[11px] leading-relaxed text-muted" dir="auto">
                {preset.note[lang]}
              </p>
            )}

            <div className="relative">
              <textarea
                value={text}
                onChange={(event) => setText(event.target.value)}
                rows={2}
                dir="auto"
                placeholder={
                  lang === 'en' ? 'Ask about a trip, an order or an item…' : 'اسأل عن رحلة أو طلب أو صنف…'
                }
                className="scroll-slim w-full resize-y rounded-xl border border-line bg-white/[0.03] px-3 py-2.5 text-[13px] leading-relaxed text-ink placeholder:text-muted/70 focus:border-accent/45 focus:outline-none"
              />
              <span className="absolute end-2.5 bottom-2.5">
                <LlmChip fixture={usingPreset && preset.llmFixture} />
              </span>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <Button variant="ghost" onClick={() => void resolveOnly()} busy={busy} disabled={text.trim() === ''}>
                <Search className="size-3.5" />
                {lang === 'en' ? 'Resolve only' : 'الحل فقط'}
              </Button>
              <Button className="ms-auto" onClick={() => void ask()} busy={busy} disabled={text.trim() === ''}>
                {busy ? t(lang, 'running') : t(lang, 'send')}
              </Button>
            </div>

            {lastAsk !== null && (
              <div className="flex flex-wrap items-center gap-2 rounded-xl border border-line bg-white/[0.02] px-3 py-2">
                <Chip tone={actionLabel(lastAsk.outcome.action).tone}>
                  {actionLabel(lastAsk.outcome.action).text[lang]}
                </Chip>
                <Chip tone={lastAsk.withTool ? 'info' : 'neutral'}>
                  {lastAsk.withTool
                    ? lang === 'en'
                      ? 'plug-in registered'
                      : 'الأداة مفعّلة'
                    : lang === 'en'
                      ? 'desk alone'
                      : 'المكتب وحده'}
                </Chip>
                {lastAsk.outcome.ticketId !== undefined && (
                  <span className="font-mono text-[10px] text-muted" dir="ltr">
                    ticket {lastAsk.outcome.ticketId.slice(-8)}
                  </span>
                )}
              </div>
            )}

            <TraceDrawer envelope={last} />
          </div>
        </GlassCard>

        <div className="space-y-4 xl:col-span-5">
          <GlassCard
            title={
              <span className="flex items-center gap-2">
                <Search className="size-3.5 text-accent" />
                {lang === 'en' ? 'What the lookup resolved' : 'ما حلّه البحث'}
              </span>
            }
            subtitle={
              lang === 'en'
                ? 'The deterministic layer: references and bilingual terms matched against live records. No LLM here — it decides whether the agent may answer at all.'
                : 'الطبقة المحددة: مطابقة المراجع والمصطلحات ثنائية اللغة مع السجلات الحقيقية. لا نموذج لغوي هنا — وهي التي تقرر هل يحق للوكيل الإجابة.'
            }
            actions={
              <Tooltip label={t(lang, 'noWriteTip')}>
                <Chip tone="neutral" className="cursor-help">
                  {t(lang, 'noWrite')}
                </Chip>
              </Tooltip>
            }
          >
            {lookup === null ? (
              <EmptyState>
                {withTool
                  ? lang === 'en'
                    ? 'Press “Resolve only” or send a query.'
                    : 'اضغط «الحل فقط» أو أرسل استعلاماً.'
                  : lang === 'en'
                    ? 'The desk alone has no live lookup — switch the plug-in on.'
                    : 'لا بحث مباشر لدى المكتب وحده — فعّل الأداة.'}
              </EmptyState>
            ) : (
              <div className="space-y-3">
                <div className="flex flex-wrap gap-1.5">
                  {lookup.lookup.kinds.length === 0 ? (
                    <Chip tone="warn">
                      {lang === 'en' ? 'nothing resolved' : 'لم يُحل أي شيء'}
                    </Chip>
                  ) : (
                    lookup.lookup.kinds.map((kind) => (
                      <Chip key={kind} tone="ok">
                        {kind === 'delivery'
                          ? lang === 'en'
                            ? 'delivery question'
                            : 'سؤال تسليم'
                          : lang === 'en'
                            ? 'stock question'
                            : 'سؤال مخزون'}
                      </Chip>
                    ))
                  )}
                  {lookup.lookup.erpUnavailable && (
                    <Chip tone="crit">{lang === 'en' ? 'ERP unavailable' : 'النظام غير متاح'}</Chip>
                  )}
                </div>

                {lookup.lookup.unresolvedRefs.length > 0 && (
                  <div className="rounded-xl border border-crit/30 bg-crit/[0.07] p-3">
                    <div className="flex items-center gap-2">
                      <ShieldQuestion className="size-3.5 text-crit" />
                      <span className="text-[11px] font-medium text-crit">
                        {lang === 'en' ? 'cannot verify — handed to a human' : 'لا يمكن التحقق — حُوّلت لموظف'}
                      </span>
                    </div>
                    <div className="mt-1.5 flex flex-wrap gap-1">
                      {lookup.lookup.unresolvedRefs.map((ref) => (
                        <span key={ref} className="rounded-lg bg-crit/10 px-1.5 py-0.5 font-mono text-[10px] text-crit" dir="ltr">
                          {ref}
                        </span>
                      ))}
                    </div>
                    <p className="mt-1.5 text-[10.5px] leading-relaxed text-muted" dir="auto">
                      {lang === 'en'
                        ? 'One unresolvable reference makes the whole query unanswerable: the tool declines and the desk’s own safe path takes over, rather than answering half the question.'
                        : 'مرجع واحد غير قابل للحل يجعل الاستعلام كله غير قابل للإجابة: ترفض الأداة ويتولى مسار المكتب الآمن، بدلاً من الإجابة عن نصف السؤال.'}
                    </p>
                  </div>
                )}

                {lookup.lookup.trips.length > 0 && (
                  <div>
                    <SectionLabel>{lang === 'en' ? 'Deliveries matched' : 'الرحلات المطابقة'}</SectionLabel>
                    <div className="space-y-1.5">
                      {lookup.lookup.trips.map((trip) => (
                        <div
                          key={trip.id}
                          className="rounded-lg border border-line bg-white/[0.02] px-2.5 py-1.5 text-[11px]"
                        >
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <span className="font-mono text-ink-dim" dir="ltr">
                              {trip.id}
                            </span>
                            <Chip tone={statusTone(trip.status)}>{trip.status}</Chip>
                          </div>
                          <p className="mt-0.5 text-muted" dir="auto">
                            {trip.outlet} · ETA <span className="num" dir="ltr">{stamp(trip.eta)}</span>
                          </p>
                        </div>
                      ))}
                    </div>
                  </div>
                )}

                {lookup.lookup.items.length > 0 && (
                  <div>
                    <SectionLabel>{lang === 'en' ? 'Items matched' : 'الأصناف المطابقة'}</SectionLabel>
                    <div className="space-y-1.5">
                      {lookup.lookup.items.map((item) => {
                        const low = item.on_hand < item.reorder_point;
                        return (
                          <div
                            key={item.sku}
                            className="rounded-lg border border-line bg-white/[0.02] px-2.5 py-1.5 text-[11px]"
                          >
                            <div className="flex flex-wrap items-center justify-between gap-2">
                              <span className="text-ink-dim" dir="auto">
                                {item.desc}
                              </span>
                              <Chip tone={low ? 'warn' : 'ok'}>
                                {low
                                  ? lang === 'en'
                                    ? 'limited stock'
                                    : 'كمية محدودة'
                                  : lang === 'en'
                                    ? 'in stock'
                                    : 'متوفر'}
                              </Chip>
                            </div>
                            <p className="num mt-0.5 text-muted" dir="ltr">
                              {item.on_hand} {lang === 'en' ? 'on hand' : 'في المخزن'} · {item.sku}
                            </p>
                          </div>
                        );
                      })}
                    </div>
                  </div>
                )}
              </div>
            )}
          </GlassCard>

          <GlassCard
            title={
              <span className="flex items-center gap-2">
                <Truck className="size-3.5 text-accent" />
                {lang === 'en' ? 'Live delivery records' : 'سجلات التسليم المباشرة'}
              </span>
            }
            subtitle={
              lang === 'en'
                ? 'The delivery board the answers are grounded in; matched rows are highlighted.'
                : 'لوحة التسليم التي تُبنى عليها الردود؛ الصفوف المطابقة مميزة.'
            }
          >
            <div className="space-y-1.5">
              {(board?.trips ?? []).map((trip) => (
                <div
                  key={trip.id}
                  className={clsx(
                    'rounded-lg border px-2.5 py-1.5 text-[11px]',
                    resolvedTripIds.has(trip.id)
                      ? 'border-accent/40 bg-accent/[0.07]'
                      : 'border-line bg-white/[0.02]'
                  )}
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="font-mono text-ink-dim" dir="ltr">
                      {trip.id}
                    </span>
                    <Chip tone={statusTone(trip.status)}>{trip.status}</Chip>
                  </div>
                  <p className="mt-0.5 text-muted" dir="auto">
                    {trip.outlet} · {trip.driver_name}
                  </p>
                </div>
              ))}
            </div>
          </GlassCard>

          <GlassCard
            title={
              <span className="flex items-center gap-2">
                <Boxes className="size-3.5 text-accent" />
                {lang === 'en' ? 'Live stock records' : 'سجلات المخزون المباشرة'}
              </span>
            }
            subtitle={
              lang === 'en'
                ? 'Availability wording only — reorder levels stay internal.'
                : 'صيغة التوفر فقط — حدود إعادة الطلب تبقى داخلية.'
            }
          >
            <div className="space-y-1.5">
              {(board?.inventory ?? []).map((item) => {
                const low = item.on_hand < item.reorder_point;
                return (
                  <div
                    key={item.sku}
                    className={clsx(
                      'flex flex-wrap items-center justify-between gap-2 rounded-lg border px-2.5 py-1.5 text-[11px]',
                      resolvedSkus.has(item.sku)
                        ? 'border-accent/40 bg-accent/[0.07]'
                        : 'border-line bg-white/[0.02]'
                    )}
                  >
                    <span className="text-ink-dim" dir="auto">
                      {item.desc}
                    </span>
                    <span className="flex items-center gap-1.5">
                      <span className="num text-muted" dir="ltr">
                        {item.on_hand}
                      </span>
                      <Chip tone={low ? 'warn' : 'ok'}>
                        {low
                          ? lang === 'en'
                            ? 'limited'
                            : 'محدود'
                          : lang === 'en'
                            ? 'in stock'
                            : 'متوفر'}
                      </Chip>
                    </span>
                  </div>
                );
              })}
            </div>
          </GlassCard>
        </div>
      </div>

      <GlassCard
        title={t(lang, 'liveFeed')}
        subtitle={
          lang === 'en'
            ? 'This agent logs onto the same KPI stream as the desk — that is how it rides on P1.'
            : 'يسجل هذا الوكيل في نفس تدفق المؤشرات كالمكتب — وهكذا يعمل فوق P1.'
        }
      >
        <EventFeed height="h-56" />
      </GlassCard>
    </div>
  );
}
