'use client';

// P4 — Driver Check-in & Delay.
//
// Send a reply as a driver and the agent's real pipeline runs: Claude parses
// the free-form text, the board is updated (or deliberately left alone), the
// coordinator is alerted and the affected outlet is notified in its own
// language. The overdue sweep and the full cycle are the same functions the
// scheduled job calls, at the simulated clock.
import clsx from 'clsx';
import { AlertTriangle, PlayCircle, RotateCcw, Send, Store, Timer, Truck } from 'lucide-react';
import { useCallback, useEffect, useState, type ReactNode } from 'react';
import { Donut, VBar } from '../components/charts/Charts';
import { WhatsAppPane, type ChatMessage } from '../components/chrome/WhatsAppPane';
import { LlmChip } from '../components/ui/Composer';
import { DataTable, type Column } from '../components/ui/DataTable';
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
  Tooltip,
} from '../components/ui/primitives';
import { api } from '../lib/api';
import { t } from '../lib/i18n';
import { statusTone } from '../lib/labels';
import { useCockpit } from '../lib/state';
import type { TabMeta } from '../lib/tabs';
import type { OutboundMessage, Preset, RunEnvelope, StoreRecord } from '../lib/types';
import { useAgentRun } from '../lib/useAgentRun';
import type {
  CheckInFields,
  CycleReport,
  DriverFields,
  DriverReply,
  OutletContact,
  ParsedReply,
  TripFields,
} from '../../agents/04-driver-checkin/types';

interface ReplyPreset extends Preset {
  tripId: string;
  driverId: string;
}

interface Board {
  presets: ReplyPreset[];
  trips: StoreRecord[];
  drivers: StoreRecord[];
  checkIns: StoreRecord[];
  outlets: OutletContact[];
  replies: DriverReply[];
  /** Trips with a canned Claude notice; the rest fall back to the template. */
  cannedNoticeTripIds: string[];
  templates: { checkin_question: string; outlet_notice_fallback: { en: string; ar: string } };
  config: { delayGraceMin: number; coordinator: { name: string; whatsapp: string } };
}

interface ReplyResult {
  reply: DriverReply;
  parsed: ParsedReply;
  trips: StoreRecord[];
  checkIns: StoreRecord[];
}

const tripFields = (record: StoreRecord): TripFields => record.fields as TripFields;
const driverFields = (record: StoreRecord): DriverFields => record.fields as DriverFields;
const checkInFields = (record: StoreRecord): CheckInFields => record.fields as CheckInFields;

const STATUS_LABEL: Record<string, { en: string; ar: string }> = {
  en_route: { en: 'en route', ar: 'في الطريق' },
  delayed: { en: 'delayed', ar: 'متأخرة' },
  delivered: { en: 'delivered', ar: 'تم التسليم' },
  unknown: { en: 'not understood', ar: 'غير مفهوم' },
};

export function P4Checkin({ tab }: { tab: TabMeta }): ReactNode {
  const { lang, clock, pause, events } = useCockpit();
  const { run, busy, error, last } = useAgentRun();

  const [board, setBoard] = useState<Board | null>(null);
  const [threads, setThreads] = useState<Record<string, ChatMessage[]>>({});
  const [typing, setTyping] = useState(false);
  const [coordinator, setCoordinator] = useState<OutboundMessage[]>([]);
  const [notices, setNotices] = useState<{ message: OutboundMessage; tripId: string }[]>([]);
  const [cycle, setCycle] = useState<CycleReport | null>(null);

  const [presetId, setPresetId] = useState<string | null>(null);
  const [text, setText] = useState('');
  const [tripId, setTripId] = useState<string>('TRIP-302');

  const loadBoard = useCallback(async () => {
    const next = await api.get<Board>('/p4/board');
    setBoard(next);
    return next;
  }, []);

  useEffect(() => {
    void loadBoard().then((next) => {
      const first = next.presets[0];
      if (first !== undefined) {
        setPresetId(first.id);
        setText(first.body);
        setTripId(first.tripId);
      }
    });
  }, [loadBoard]);

  const trips = board?.trips ?? [];
  const preset = board?.presets.find((item) => item.id === presetId) ?? null;
  const usingPreset = preset !== null && preset.body === text;
  const selectedTrip = trips.find((record) => tripFields(record).trip_id === tripId) ?? null;

  const outletFor = (name: string): OutletContact | null =>
    board?.outlets.find((outlet) => outlet.outlet === name) ?? null;

  /** Which trip a message is about — the agent puts the trip id in the text. */
  const tripIdIn = (body: string): string | null =>
    trips.map((record) => tripFields(record).trip_id).find((id) => body.includes(id)) ?? null;

  const appendToThread = (id: string, message: ChatMessage): void => {
    setThreads((current) => ({ ...current, [id]: [...(current[id] ?? []), message] }));
  };

  const routeOutbound = (messages: OutboundMessage[]): void => {
    const coordinatorNumber = board?.config.coordinator.whatsapp;
    const outletNumbers = new Map((board?.outlets ?? []).map((outlet) => [outlet.phone, outlet.outlet]));

    for (const message of messages) {
      if (message.to === coordinatorNumber) {
        setCoordinator((current) => [message, ...current].slice(0, 8));
        continue;
      }
      if (outletNumbers.has(message.to)) {
        const id = tripIdIn(message.body);
        setNotices((current) => [{ message, tripId: id ?? '' }, ...current].slice(0, 8));
        continue;
      }
      // Anything else is a driver message: the check-in question.
      const id = tripIdIn(message.body);
      if (id !== null) {
        appendToThread(id, {
          id: message.id,
          direction: 'out',
          body: message.body,
          at: message.at,
          status: 'read',
        });
      }
    }
  };

  const sendReply = async (): Promise<void> => {
    const at = usingPreset ? (preset.receivedAt ?? clock) : clock;
    appendToThread(tripId, { id: `local-${Date.now()}`, direction: 'in', body: text, at });

    setTyping(true);
    await pause(650);
    const envelope = await run(() =>
      api.post<RunEnvelope<ReplyResult>>('/p4/reply', {
        ...(usingPreset ? { id: preset.id } : {}),
        tripId,
        driverId: usingPreset ? preset.driverId : (selectedTrip !== null ? tripFields(selectedTrip).driver_id : ''),
        body: text,
        at,
        now: clock,
      })
    );
    setTyping(false);
    if (envelope === null) return;

    const { parsed } = envelope.result;
    const label = STATUS_LABEL[parsed.status] ?? { en: parsed.status, ar: parsed.status };
    appendToThread(tripId, {
      id: `${envelope.result.reply.id}-parsed`,
      direction: 'out',
      body:
        parsed.note !== ''
          ? parsed.note
          : lang === 'en'
            ? 'Reply recorded.'
            : 'تم تسجيل الرد.',
      at,
      status: 'read',
      label:
        lang === 'en'
          ? `parsed as ${label.en}${parsed.delay_min > 0 ? ` · +${parsed.delay_min} min` : ''}`
          : `فُهم كـ${label.ar}${parsed.delay_min > 0 ? ` · +${parsed.delay_min} دقيقة` : ''}`,
      labelTone: statusTone(parsed.status === 'unknown' ? 'unknown' : parsed.status),
    });

    routeOutbound(envelope.outbound);
    setBoard((current) =>
      current === null
        ? current
        : { ...current, trips: envelope.result.trips, checkIns: envelope.result.checkIns }
    );
  };

  const runCheckIns = async (): Promise<void> => {
    const envelope = await run(() =>
      api.post<RunEnvelope<{ checkInsSent: number; trips: StoreRecord[] }>>('/p4/checkins', {
        now: clock,
      })
    );
    if (envelope === null) return;
    routeOutbound(envelope.outbound);
    setBoard((current) => (current === null ? current : { ...current, trips: envelope.result.trips }));
  };

  const runOverdue = async (): Promise<void> => {
    const envelope = await run(() =>
      api.post<RunEnvelope<{ overdueFlagged: number; trips: StoreRecord[] }>>('/p4/overdue', { now: clock })
    );
    if (envelope === null) return;
    routeOutbound(envelope.outbound);
    setBoard((current) => (current === null ? current : { ...current, trips: envelope.result.trips }));
  };

  const runCycle = async (): Promise<void> => {
    const envelope = await run(() =>
      api.post<
        RunEnvelope<{
          report: CycleReport;
          trips: StoreRecord[];
          checkIns: StoreRecord[];
          drivers: StoreRecord[];
        }>
      >('/p4/cycle', { now: clock })
    );
    if (envelope === null) return;
    setCycle(envelope.result.report);
    routeOutbound(envelope.outbound);
    setBoard((current) =>
      current === null
        ? current
        : {
            ...current,
            trips: envelope.result.trips,
            checkIns: envelope.result.checkIns,
            drivers: envelope.result.drivers,
          }
    );
  };

  const reset = async (): Promise<void> => {
    const envelope = await run(() =>
      api.post<RunEnvelope<{ trips: StoreRecord[] }>>('/p4/seed', {})
    );
    if (envelope === null) return;
    setThreads({});
    setCoordinator([]);
    setNotices([]);
    setCycle(null);
    await loadBoard();
  };

  // ── Derived views ──────────────────────────────────────────────────────────
  const byStatus = (status: string): number =>
    trips.filter((record) => tripFields(record).status === status).length;
  const sessionCount = (type: string): number => events.filter((event) => event.event_type === type).length;
  const activeThread = threads[tripId] ?? [];

  const kpis: Kpi[] = [
    { label: lang === 'en' ? 'Trips on the board' : 'رحلات على اللوحة', value: trips.length },
    { label: lang === 'en' ? 'En route' : 'في الطريق', value: byStatus('en_route'), tone: 'info' },
    { label: lang === 'en' ? 'Delayed' : 'متأخرة', value: byStatus('delayed'), tone: 'warn' },
    { label: lang === 'en' ? 'Delivered' : 'مُسلّمة', value: byStatus('delivered'), tone: 'ok' },
    {
      label: lang === 'en' ? 'Outlets notified' : 'منشآت أُبلغت',
      value: sessionCount('outlet_notified'),
      sub: lang === 'en' ? 'this session' : 'هذه الجلسة',
      tone: 'ok',
    },
    {
      label: lang === 'en' ? 'Handed to a human' : 'حُوّلت لموظف',
      value: sessionCount('coordinator_alerted'),
      sub: lang === 'en' ? 'coordinator alerts' : 'تنبيهات المنسق',
      tone: 'warn',
    },
  ];

  const tripColumns: Column<StoreRecord>[] = [
    {
      key: 'trip',
      header: lang === 'en' ? 'Trip' : 'الرحلة',
      mono: true,
      render: (row) => tripFields(row).trip_id,
    },
    {
      key: 'driver',
      header: lang === 'en' ? 'Driver' : 'السائق',
      render: (row) => <span dir="auto">{tripFields(row).driver_name}</span>,
    },
    {
      key: 'outlet',
      header: lang === 'en' ? 'Outlet' : 'المنشأة',
      render: (row) => {
        const trip = tripFields(row);
        const outlet = outletFor(trip.outlet);
        return (
          <span dir="auto">
            {trip.outlet}
            {outlet === null ? (
              <span className="ms-1 text-[10px] text-warn">
                {lang === 'en' ? '· no contact on file' : '· لا توجد بيانات اتصال'}
              </span>
            ) : (
              <span className="ms-1 font-mono text-[10px] text-muted">
                · {outlet.language_pref.toUpperCase()}
              </span>
            )}
          </span>
        );
      },
    },
    {
      key: 'eta',
      header: 'ETA',
      mono: true,
      render: (row) => tripFields(row).eta.slice(11, 16),
    },
    {
      key: 'status',
      header: lang === 'en' ? 'Status' : 'الحالة',
      render: (row) => {
        const trip = tripFields(row);
        const label = STATUS_LABEL[trip.status] ?? { en: trip.status, ar: trip.status };
        return (
          <span className="inline-flex items-center gap-1.5">
            <Chip tone={statusTone(trip.status)}>{label[lang]}</Chip>
            {trip.delay_min !== null && trip.delay_min > 0 && (
              <span className="num text-[10px] text-warn" dir="ltr">
                +{trip.delay_min}m
              </span>
            )}
          </span>
        );
      },
    },
    {
      key: 'checkin',
      header: lang === 'en' ? 'Last check-in' : 'آخر تحديث',
      mono: true,
      align: 'end',
      render: (row) => tripFields(row).last_checkin?.slice(11, 16) ?? '—',
    },
    {
      key: 'note',
      header: lang === 'en' ? 'Note (from the agent)' : 'ملاحظة (من الوكيل)',
      render: (row) => (
        <span className="text-[11px] leading-relaxed" dir="auto">
          {tripFields(row).note === '' ? '—' : tripFields(row).note}
        </span>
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
            <Button variant="ghost" size="sm" onClick={() => void runCheckIns()} busy={busy}>
              <Send className="size-3.5" />
              {lang === 'en' ? 'Send check-in round' : 'إرسال جولة المتابعة'}
            </Button>
            <Button variant="ghost" size="sm" onClick={() => void runOverdue()} busy={busy}>
              <Timer className="size-3.5" />
              {lang === 'en'
                ? `Sweep overdue (+${board?.config.delayGraceMin ?? 15}m grace)`
                : `فحص المتأخرات (مهلة ${board?.config.delayGraceMin ?? 15} دقيقة)`}
            </Button>
            <Button size="sm" onClick={() => void runCycle()} busy={busy}>
              <PlayCircle className="size-3.5" />
              {lang === 'en' ? 'Run full cycle' : 'تشغيل الدورة الكاملة'}
            </Button>
          </>
        }
      />

      <KpiStrip items={kpis} />

      {error !== null && <div className="glass border-crit/40 px-4 py-3 text-xs text-crit">{error}</div>}

      <div className="grid gap-4 xl:grid-cols-12">
        {/* Driver conversation */}
        <GlassCard
          className="xl:col-span-7"
          title={
            <span className="flex items-center gap-2">
              <Truck className="size-3.5 text-accent" />
              {lang === 'en' ? 'Driver conversation' : 'محادثة السائق'}
            </span>
          }
          subtitle={
            lang === 'en'
              ? 'Reply as the driver — the agent parses the text and decides what to do with the board.'
              : 'أجب بصفتك السائق — يحلل الوكيل النص ويقرر ما يفعله باللوحة.'
          }
          actions={<RunMeta envelope={last} />}
        >
          <div className="space-y-3">
            <WhatsAppPane
              contactName={
                selectedTrip === null ? tripId : `${tripFields(selectedTrip).driver_name} · ${tripId}`
              }
              contactHandle={
                selectedTrip === null
                  ? ''
                  : (board?.drivers
                      .map(driverFields)
                      .find((driver) => driver.driver_id === tripFields(selectedTrip).driver_id)?.phone ?? '')
              }
              messages={activeThread}
              typing={typing}
              emptyHint={
                lang === 'en'
                  ? 'Send the check-in round, then reply as the driver.'
                  : 'أرسل جولة المتابعة، ثم أجب بصفتك السائق.'
              }
            />

            <div>
              <SectionLabel>{lang === 'en' ? 'Driver reply' : 'رد السائق'}</SectionLabel>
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
                        setTripId(item.tripId);
                      }}
                      className={clsx(
                        'flex items-center gap-1.5 rounded-xl border px-2.5 py-1.5 text-[11px] transition-all duration-150',
                        active
                          ? 'border-accent/50 bg-accent/12 text-accent'
                          : 'border-line bg-white/[0.02] text-ink-dim hover:border-accent/30 hover:text-ink'
                      )}
                    >
                      <span className="rounded bg-white/8 px-1 py-px font-mono text-[9px] uppercase">
                        {item.tripId.replace('TRIP-', '')}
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
                placeholder={lang === 'en' ? 'Write a driver reply…' : 'اكتب رد السائق…'}
                className="scroll-slim w-full resize-y rounded-xl border border-line bg-white/[0.03] px-3 py-2.5 text-[13px] leading-relaxed text-ink placeholder:text-muted/70 focus:border-accent/45 focus:outline-none"
              />
              <span className="absolute end-2.5 bottom-2.5">
                <LlmChip fixture={usingPreset && preset.llmFixture} />
              </span>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <label className="inline-flex items-center gap-2 rounded-xl border border-line bg-white/[0.03] px-2 py-1.5">
                <span className="text-[10px] tracking-wide text-muted uppercase">
                  {lang === 'en' ? 'Trip' : 'الرحلة'}
                </span>
                <select
                  value={tripId}
                  onChange={(event) => setTripId(event.target.value)}
                  className="cursor-pointer bg-transparent text-[11px] text-ink-dim outline-none"
                  dir="ltr"
                >
                  {trips.map((record) => {
                    const trip = tripFields(record);
                    return (
                      <option key={trip.trip_id} value={trip.trip_id} className="bg-panel text-ink">
                        {trip.trip_id} · {trip.driver_name}
                      </option>
                    );
                  })}
                </select>
              </label>
              <Button
                className="ms-auto"
                onClick={() => void sendReply()}
                busy={busy}
                disabled={text.trim() === ''}
              >
                <Send className="size-3.5" />
                {busy ? t(lang, 'running') : t(lang, 'send')}
              </Button>
            </div>

            <TraceDrawer envelope={last} />
          </div>
        </GlassCard>

        <div className="space-y-4 xl:col-span-5">
          <GlassCard
            title={
              <span className="flex items-center gap-2">
                <AlertTriangle className="size-3.5 text-warn" />
                {lang === 'en' ? 'Coordinator alerts' : 'تنبيهات المنسق'}
              </span>
            }
            subtitle={
              lang === 'en'
                ? `WhatsApp to ${board?.config.coordinator.name ?? 'the coordinator'} — every delay, and every reply the agent would not guess at.`
                : `واتساب إلى ${board?.config.coordinator.name ?? 'المنسق'} — كل تأخير، وكل رد رفض الوكيل تخمينه.`
            }
          >
            {coordinator.length === 0 ? (
              <EmptyState>{lang === 'en' ? 'Nothing raised yet.' : 'لا تنبيهات بعد.'}</EmptyState>
            ) : (
              <div className="space-y-1.5">
                {coordinator.map((message) => (
                  <div
                    key={message.id}
                    className="rounded-lg border border-warn/25 bg-warn/[0.06] px-2.5 py-2 text-[11px] leading-relaxed text-ink-dim"
                    dir="auto"
                  >
                    {message.body}
                  </div>
                ))}
              </div>
            )}
          </GlassCard>

          <GlassCard
            title={
              <span className="flex items-center gap-2">
                <Store className="size-3.5 text-accent" />
                {lang === 'en' ? 'Outlet notices' : 'إشعارات المنشآت'}
              </span>
            }
            subtitle={
              lang === 'en'
                ? 'Sent in the outlet’s own language, from its contact record.'
                : 'تُرسل بلغة المنشأة نفسها، حسب سجل الاتصال الخاص بها.'
            }
          >
            {notices.length === 0 ? (
              <EmptyState>{lang === 'en' ? 'No outlet notified yet.' : 'لم تُبلغ أي منشأة بعد.'}</EmptyState>
            ) : (
              <div className="space-y-2">
                {notices.map(({ message, tripId: noticeTrip }) => {
                  const outlet = board?.outlets.find((item) => item.phone === message.to) ?? null;
                  const canned = board?.cannedNoticeTripIds.includes(noticeTrip) ?? false;
                  return (
                    <div key={message.id} className="rounded-xl border border-line bg-white/[0.02] p-2.5">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <span className="text-[11px] font-medium text-ink" dir="auto">
                          {outlet?.outlet ?? message.to}
                        </span>
                        <span className="flex items-center gap-1.5">
                          {outlet !== null && (
                            <Chip tone="neutral">{outlet.language_pref.toUpperCase()}</Chip>
                          )}
                          <Tooltip label={canned ? t(lang, 'llmFixtureTip') : t(lang, 'templateNoticeTip')}>
                            <Chip tone={canned ? 'info' : 'warn'} className="cursor-help">
                              {canned ? t(lang, 'llmFixture') : t(lang, 'templateNotice')}
                            </Chip>
                          </Tooltip>
                        </span>
                      </div>
                      <p className="mt-1.5 text-[11px] leading-relaxed text-ink-dim" dir="auto">
                        {message.body}
                      </p>
                    </div>
                  );
                })}
              </div>
            )}
          </GlassCard>

          {cycle !== null && (
            <GlassCard title={lang === 'en' ? 'Cycle report' : 'تقرير الدورة'}>
              <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
                {[
                  { label: lang === 'en' ? 'Check-ins sent' : 'رسائل متابعة', value: cycle.checkInsSent },
                  { label: lang === 'en' ? 'Replies read' : 'ردود مقروءة', value: cycle.repliesProcessed },
                  { label: lang === 'en' ? 'Not understood' : 'غير مفهومة', value: cycle.unparsedReplies },
                  { label: lang === 'en' ? 'Delays flagged' : 'تأخيرات', value: cycle.delaysFlagged },
                  { label: lang === 'en' ? 'Overdue found' : 'متأخرة تلقائياً', value: cycle.overdueFlagged },
                  { label: lang === 'en' ? 'Outlet notices' : 'إشعارات منشآت', value: cycle.outletNoticesSent },
                ].map((item) => (
                  <div key={item.label} className="rounded-xl border border-line bg-white/[0.02] px-2.5 py-2">
                    <div className="truncate text-[10px] text-muted">{item.label}</div>
                    <div dir="ltr" className="num mt-0.5 text-start text-lg font-semibold text-ink">
                      {item.value}
                    </div>
                  </div>
                ))}
              </div>
            </GlassCard>
          )}
        </div>
      </div>

      <GlassCard
        title={lang === 'en' ? 'Delivery board' : 'لوحة التسليم'}
        subtitle={
          lang === 'en'
            ? 'The Trips table: dispatch owns the ETA and the outlet, the agent owns the status.'
            : 'جدول الرحلات: التوزيع يملك الموعد والمنشأة، والوكيل يملك الحالة.'
        }
      >
        <DataTable
          rows={trips}
          columns={tripColumns}
          rowKey={(row) => row.id}
          highlight={(row) => tripFields(row).status === 'delayed'}
          emptyHint={
            lang === 'en' ? 'The board is empty — press Reset to sync dispatch.' : 'اللوحة فارغة — اضغط تصفير لمزامنة التوزيع.'
          }
        />
      </GlassCard>

      <div className="grid gap-4 lg:grid-cols-3">
        <GlassCard title={lang === 'en' ? 'Board status' : 'حالة اللوحة'}>
          <Donut
            data={['en_route', 'delayed', 'delivered']
              .map((status) => ({
                label: (STATUS_LABEL[status] ?? { en: status, ar: status })[lang],
                value: byStatus(status),
                tone:
                  status === 'delayed'
                    ? ('warn' as const)
                    : status === 'delivered'
                      ? ('ok' as const)
                      : ('accent' as const),
              }))
              .filter((datum) => datum.value > 0)}
            centerValue={String(trips.length)}
            centerLabel={lang === 'en' ? 'trips' : 'رحلات'}
          />
        </GlassCard>

        <GlassCard title={lang === 'en' ? 'Delay per trip (min)' : 'التأخير لكل رحلة (دقيقة)'}>
          <VBar
            data={trips
              .map(tripFields)
              .filter((trip) => trip.delay_min !== null && trip.delay_min > 0)
              .map((trip) => ({
                label: trip.trip_id.replace('TRIP-', ''),
                value: trip.delay_min ?? 0,
                tone: 'warn' as const,
              }))}
            unit="min"
            emptyHint={lang === 'en' ? 'No delays on the board.' : 'لا تأخيرات على اللوحة.'}
          />
        </GlassCard>

        <GlassCard
          title={lang === 'en' ? 'Check-ins recorded' : 'الردود المسجلة'}
          subtitle={
            lang === 'en'
              ? 'Raw reply + how the agent read it.'
              : 'النص الخام + كيف قرأه الوكيل.'
          }
        >
          {(board?.checkIns.length ?? 0) === 0 ? (
            <EmptyState>{lang === 'en' ? 'No replies yet.' : 'لا ردود بعد.'}</EmptyState>
          ) : (
            <div className="scroll-slim max-h-44 space-y-1.5 overflow-y-auto pe-1">
              {(board?.checkIns ?? []).map((record) => {
                const fields = checkInFields(record);
                const label = STATUS_LABEL[fields.parsed_status] ?? {
                  en: fields.parsed_status,
                  ar: fields.parsed_status,
                };
                return (
                  <div key={record.id} className="rounded-lg border border-line bg-white/[0.02] px-2.5 py-1.5">
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-mono text-[10px] text-muted" dir="ltr">
                        {fields.trip_id} · {fields.at.slice(11, 16)}
                      </span>
                      <Chip tone={statusTone(fields.parsed_status === 'unknown' ? 'unknown' : fields.parsed_status)}>
                        {label[lang]}
                      </Chip>
                    </div>
                    <p className="mt-1 text-[11px] text-ink-dim" dir="auto">
                      {fields.raw_reply}
                    </p>
                  </div>
                );
              })}
            </div>
          )}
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
