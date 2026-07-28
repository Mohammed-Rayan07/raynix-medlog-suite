'use client';

// P8 — Recall & Acknowledgement Tracker.
//
// Nothing in a regulatory message is drafted by a model: the notices are
// templates filled from the recall record, sent redundantly to every contact
// an outlet lists. The countdown, the escalations and the overdue marks all
// come from running the agent's own cycle at the simulated clock.
import clsx from 'clsx';
import {
  BellRing,
  CheckCircle2,
  Clock,
  FileText,
  PlayCircle,
  RotateCcw,
  Siren,
  UserX,
} from 'lucide-react';
import { useCallback, useEffect, useState, type ReactNode } from 'react';
import { Donut } from '../components/charts/Charts';
import { EmailCard, type EmailMessage } from '../components/chrome/EmailCard';
import { WhatsAppPane, type ChatMessage } from '../components/chrome/WhatsAppPane';
import { EventFeed } from '../components/ui/EventFeed';
import { KpiStrip, type Kpi } from '../components/ui/KpiStrip';
import { RunMeta, TraceDrawer } from '../components/ui/RunTrace';
import { TabHeader } from '../components/ui/TabHeader';
import { Button, Chip, EmptyState, GlassCard, SectionLabel } from '../components/ui/primitives';
import { api } from '../lib/api';
import { t } from '../lib/i18n';
import { statusTone } from '../lib/labels';
import { useCockpit } from '../lib/state';
import type { TabMeta } from '../lib/tabs';
import type { KpiEvent, OutboundMessage, RunEnvelope, StoreRecord } from '../lib/types';
import { useAgentRun } from '../lib/useAgentRun';
import type {
  AckFields,
  OutletRecord,
  RecallCycleReport,
} from '../../agents/08-recall-tracker/types';

interface NoticeWire {
  id: string;
  product: string;
  batch: string;
  severity: 'critical' | 'routine';
  deadline: string;
  instructions: { en: string; ar: string };
  affected_outlet_ids: string[];
  unknownOutletIds: string[];
  preview: { en: string; ar: string };
}

interface Board {
  notices: NoticeWire[];
  outlets: OutletRecord[];
  recalls: StoreRecord[];
  acknowledgements: StoreRecord[];
  config: { escalateBeforeHours: number };
}

interface CycleResult {
  report: RecallCycleReport;
  recalls: StoreRecord[];
  acknowledgements: StoreRecord[];
}

const ackFields = (record: StoreRecord): AckFields => record.fields as AckFields;

const ACK_LABEL: Record<string, { en: string; ar: string }> = {
  sent: { en: 'awaiting confirmation', ar: 'بانتظار التأكيد' },
  ack: { en: 'acknowledged', ar: 'تم التأكيد' },
  overdue: { en: 'overdue', ar: 'متأخر' },
};

const stamp = (iso: string): string => `${iso.slice(0, 10)} ${iso.slice(11, 16)} UTC`;

/** Hours between the simulated clock and the deadline (negative once past). */
function hoursLeft(deadline: string, now: string): number {
  return (new Date(deadline).getTime() - new Date(now).getTime()) / 3_600_000;
}

function formatCountdown(hours: number, lang: 'en' | 'ar'): string {
  const abs = Math.abs(hours);
  const value =
    abs >= 24
      ? `${Math.floor(abs / 24)}d ${Math.round(abs % 24)}h`
      : abs >= 1
        ? `${Math.round(abs * 10) / 10}h`
        : `${Math.round(abs * 60)}min`;
  if (hours >= 0) return lang === 'en' ? `${value} left` : `متبقٍ ${value}`;
  return lang === 'en' ? `${value} past` : `مضى ${value}`;
}

export function P8Recalls({ tab }: { tab: TabMeta }): ReactNode {
  const { lang, clock, events } = useCockpit();
  const { run, busy, error, last } = useAgentRun();

  const [board, setBoard] = useState<Board | null>(null);
  const [recallId, setRecallId] = useState<string | null>(null);
  const [report, setReport] = useState<RecallCycleReport | null>(null);
  const [sent, setSent] = useState<OutboundMessage[]>([]);
  const [escalations, setEscalations] = useState<OutboundMessage[]>([]);
  const [tracker, setTracker] = useState<string | null>(null);

  const loadBoard = useCallback(async () => {
    const next = await api.get<Board>('/p8/board');
    setBoard(next);
    return next;
  }, []);

  useEffect(() => {
    void loadBoard().then((next) => {
      if (recallId === null) setRecallId(next.notices[0]?.id ?? null);
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [loadBoard]);

  const notice = board?.notices.find((item) => item.id === recallId) ?? null;

  /** Manager escalations go to the manager targets; everything else is an outlet notice. */
  const splitOutbound = (messages: OutboundMessage[]): void => {
    const isEscalation = (message: OutboundMessage): boolean =>
      message.to.includes('manager') || message.to === '+966500000001';
    setEscalations(messages.filter(isEscalation));
    setSent(messages.filter((message) => !isEscalation(message)));
  };

  const runCycle = async (): Promise<void> => {
    const envelope = await run(() => api.post<RunEnvelope<CycleResult>>('/p8/cycle', { now: clock }));
    if (envelope === null) return;
    setReport(envelope.result.report);
    setTracker(null);
    splitOutbound(envelope.outbound);
    setBoard((current) =>
      current === null
        ? current
        : {
            ...current,
            recalls: envelope.result.recalls,
            acknowledgements: envelope.result.acknowledgements,
          }
    );
  };

  const acknowledge = async (outletId: string): Promise<void> => {
    if (recallId === null) return;
    const envelope = await run(() =>
      api.post<RunEnvelope<{ acknowledgements: StoreRecord[] }>>('/p8/ack', {
        recallId,
        outletId,
        now: clock,
      })
    );
    if (envelope === null) return;
    setBoard((current) =>
      current === null ? current : { ...current, acknowledgements: envelope.result.acknowledgements }
    );
  };

  const reset = async (): Promise<void> => {
    const envelope = await run(() => api.post<RunEnvelope<{ reset: string[] }>>('/p8/reset', {}));
    if (envelope === null) return;
    setReport(null);
    setSent([]);
    setEscalations([]);
    setTracker(null);
    await loadBoard();
  };

  const openTracker = async (): Promise<void> => {
    if (report === null || report.trackerPath === '') return;
    const artifact = await api.artifact(report.trackerPath);
    setTracker(artifact.content);
  };

  // ── Derived views ──────────────────────────────────────────────────────────
  const acks = (board?.acknowledgements ?? []).filter(
    (record) => recallId === null || ackFields(record).recall_id === recallId
  );
  const countBy = (status: string): number => acks.filter((record) => ackFields(record).status === status).length;
  const outletById = new Map((board?.outlets ?? []).map((outlet) => [outlet.id, outlet]));
  const left = notice === null ? 0 : hoursLeft(notice.deadline, clock);
  const window = board?.config.escalateBeforeHours ?? 6;
  const phase: 'ok' | 'warn' | 'crit' = left <= 0 ? 'crit' : left <= window ? 'warn' : 'ok';

  // The audit trail: the agent's own KPI rows for this recall, in order.
  const trail: KpiEvent[] = events.filter((event) => {
    if (!event.event_type.startsWith('recall')) return false;
    const meta = event.meta ?? {};
    return recallId === null || meta['recall_id'] === recallId || meta['recall_id'] === undefined;
  });

  const kpis: Kpi[] = [
    { label: lang === 'en' ? 'Recalls tracked' : 'استدعاءات متابعة', value: board?.recalls.length ?? 0 },
    {
      label: lang === 'en' ? 'Outlets notified' : 'منشآت أُبلغت',
      value: acks.length,
      sub: notice?.id ?? '—',
    },
    { label: lang === 'en' ? 'Acknowledged' : 'أكّدت', value: countBy('ack'), tone: 'ok' },
    { label: lang === 'en' ? 'Awaiting' : 'بانتظار', value: countBy('sent'), tone: 'warn' },
    { label: lang === 'en' ? 'Overdue' : 'متأخرة', value: countBy('overdue'), tone: 'crit' },
    {
      label: lang === 'en' ? 'Unreachable outlets' : 'منشآت غير قابلة للتبليغ',
      value: notice?.unknownOutletIds.length ?? 0,
      sub: lang === 'en' ? 'needs a human' : 'يحتاج موظفاً',
      tone: (notice?.unknownOutletIds.length ?? 0) > 0 ? 'crit' : 'neutral',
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
            <Button size="sm" onClick={() => void runCycle()} busy={busy}>
              <PlayCircle className="size-3.5" />
              {lang === 'en' ? 'Run recall cycle' : 'تشغيل دورة الاستدعاء'}
            </Button>
          </>
        }
      />

      <KpiStrip items={kpis} />

      {error !== null && <div className="glass border-crit/40 px-4 py-3 text-xs text-crit">{error}</div>}

      {/* Recall picker + countdown */}
      <div className="grid gap-4 xl:grid-cols-12">
        <GlassCard
          className="xl:col-span-7"
          title={
            <span className="flex items-center gap-2">
              <Siren className="size-3.5 text-crit" />
              {lang === 'en' ? 'Recall notices' : 'إشعارات الاستدعاء'}
            </span>
          }
          subtitle={
            lang === 'en'
              ? 'Straight from the recall feed. The message text below is the agent’s own template, filled from the notice — no model writes a regulatory message.'
              : 'مباشرة من تغذية الاستدعاءات. نص الرسالة أدناه قالب الوكيل نفسه مملوءاً من الإشعار — لا نموذج يكتب رسالة تنظيمية.'
          }
          actions={<RunMeta envelope={last} />}
        >
          <div className="grid gap-3 md:grid-cols-2">
            {(board?.notices ?? []).map((item) => {
              const active = item.id === recallId;
              const itemLeft = hoursLeft(item.deadline, clock);
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => setRecallId(item.id)}
                  className={clsx(
                    'rounded-2xl border p-3.5 text-start transition-all duration-150',
                    active
                      ? 'border-accent/50 bg-accent/[0.08] shadow-[0_0_28px_-14px_rgba(45,212,191,0.8)]'
                      : 'border-line bg-white/[0.02] hover:border-accent/30'
                  )}
                >
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-mono text-[11px] text-ink-dim" dir="ltr">
                      {item.id}
                    </span>
                    <Chip tone={item.severity === 'critical' ? 'crit' : 'neutral'}>
                      {t(lang, item.severity === 'critical' ? 'critical' : 'routine')}
                    </Chip>
                    {item.unknownOutletIds.length > 0 && (
                      <Chip tone="warn">
                        <UserX className="size-3" />
                        {item.unknownOutletIds.length}
                      </Chip>
                    )}
                  </div>
                  <div className="mt-1.5 text-[13px] font-medium text-ink" dir="auto">
                    {item.product}
                  </div>
                  <div className="mt-0.5 font-mono text-[10px] text-muted" dir="ltr">
                    batch {item.batch} · {item.affected_outlet_ids.length} outlets
                  </div>
                  <div
                    className={clsx(
                      'num mt-2 text-[11px]',
                      itemLeft <= 0 ? 'text-crit' : itemLeft <= window ? 'text-warn' : 'text-muted'
                    )}
                    dir="ltr"
                  >
                    {stamp(item.deadline)}
                  </div>
                </button>
              );
            })}
          </div>

          {notice !== null && (
            <div className="mt-3 space-y-3">
              <div>
                <SectionLabel>
                  {lang === 'en' ? 'Notice text (template)' : 'نص الإشعار (قالب)'}
                </SectionLabel>
                <div className="grid gap-2 md:grid-cols-2">
                  {(['en', 'ar'] as const).map((code) => (
                    <div key={code} className="rounded-xl border border-line bg-white/[0.02] p-3">
                      <span className="mb-1 inline-block rounded bg-white/8 px-1.5 py-px font-mono text-[9px] uppercase">
                        {code}
                      </span>
                      <p className="text-[11.5px] leading-relaxed whitespace-pre-wrap text-ink-dim" dir="auto">
                        {notice.preview[code]}
                      </p>
                    </div>
                  ))}
                </div>
              </div>
              <TraceDrawer envelope={last} />
            </div>
          )}
        </GlassCard>

        <div className="space-y-4 xl:col-span-5">
          {/* Countdown */}
          <GlassCard
            title={
              <span className="flex items-center gap-2">
                <Clock className="size-3.5 text-accent" />
                {lang === 'en' ? 'Acknowledgement deadline' : 'الموعد النهائي للتأكيد'}
              </span>
            }
            subtitle={
              lang === 'en'
                ? `Non-acknowledgers are escalated ${window}h before the deadline (config), and marked overdue after it.`
                : `يُصعَّد غير المؤكدين قبل ${window} ساعات من الموعد (إعداد)، ويُوسمون متأخرين بعده.`
            }
          >
            {notice === null ? (
              <EmptyState>{lang === 'en' ? 'Pick a recall.' : 'اختر استدعاءً.'}</EmptyState>
            ) : (
              <div>
                <div
                  dir="ltr"
                  className={clsx(
                    'num text-4xl leading-none font-semibold',
                    phase === 'crit' ? 'text-crit' : phase === 'warn' ? 'text-warn' : 'text-ok'
                  )}
                >
                  {formatCountdown(left, lang)}
                </div>
                <p className="num mt-1.5 text-[11px] text-muted" dir="ltr">
                  {stamp(notice.deadline)}
                </p>
                <div className="mt-3 flex flex-wrap gap-1.5">
                  <Chip tone={phase === 'ok' ? 'ok' : 'neutral'}>
                    {lang === 'en' ? 'dispatched' : 'أُرسل'}
                  </Chip>
                  <Chip tone={phase === 'warn' ? 'warn' : 'neutral'}>
                    {lang === 'en' ? `escalation window (${window}h)` : `نافذة التصعيد (${window} ساعات)`}
                  </Chip>
                  <Chip tone={phase === 'crit' ? 'crit' : 'neutral'}>
                    {lang === 'en' ? 'deadline passed' : 'انتهى الموعد'}
                  </Chip>
                </div>
                <p className="mt-2 text-[10.5px] leading-relaxed text-muted" dir="auto">
                  {lang === 'en'
                    ? 'Change the simulated clock in the top bar, then run the cycle again — the escalation and the overdue marks are decisions the agent makes from that instant.'
                    : 'غيّر الساعة المحاكاة في الشريط العلوي ثم أعد تشغيل الدورة — التصعيد ووسم التأخر قرارات يتخذها الوكيل من تلك اللحظة.'}
                </p>
              </div>
            )}
          </GlassCard>

          <GlassCard title={lang === 'en' ? 'Acknowledgement mix' : 'توزيع التأكيدات'}>
            <Donut
              data={[
                { label: ACK_LABEL['ack']?.[lang] ?? 'ack', value: countBy('ack'), tone: 'ok' as const },
                { label: ACK_LABEL['sent']?.[lang] ?? 'sent', value: countBy('sent'), tone: 'warn' as const },
                {
                  label: ACK_LABEL['overdue']?.[lang] ?? 'overdue',
                  value: countBy('overdue'),
                  tone: 'crit' as const,
                },
              ].filter((datum) => datum.value > 0)}
              centerValue={String(acks.length)}
              centerLabel={lang === 'en' ? 'outlets' : 'منشآت'}
              emptyHint={lang === 'en' ? 'Nothing dispatched yet.' : 'لم يُرسل شيء بعد.'}
            />
          </GlassCard>

          {report !== null && (
            <GlassCard
              title={lang === 'en' ? 'Cycle report' : 'تقرير الدورة'}
              actions={
                report.trackerPath === '' ? undefined : (
                  <Button size="sm" variant="ghost" onClick={() => void openTracker()}>
                    <FileText className="size-3" />
                    {lang === 'en' ? 'Tracker' : 'المتابعة'}
                  </Button>
                )
              }
            >
              <div className="grid grid-cols-2 gap-2">
                {[
                  { label: lang === 'en' ? 'Recalls ingested' : 'استدعاءات جديدة', value: report.recallsIngested },
                  { label: lang === 'en' ? 'Notices dispatched' : 'إشعارات مرسلة', value: report.noticesDispatched },
                  {
                    label: lang === 'en' ? 'Pre-deadline escalations' : 'تصعيد قبل الموعد',
                    value: report.preDeadlineEscalations,
                  },
                  { label: lang === 'en' ? 'Marked overdue' : 'وُسمت متأخرة', value: report.markedOverdue },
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

      {/* Outlet grid */}
      <GlassCard
        title={
          <span className="flex items-center gap-2">
            <CheckCircle2 className="size-3.5 text-accent" />
            {lang === 'en' ? 'Outlet acknowledgements' : 'تأكيدات المنشآت'}
          </span>
        }
        subtitle={
          lang === 'en'
            ? 'One row per recall × outlet, dispatched once and never re-spammed on a re-run. In live an outlet confirms by replying CONFIRM — here the button calls the same recordAck().'
            : 'سجل لكل استدعاء × منشأة، يُرسل مرة ولا يُكرر عند إعادة التشغيل. في التشغيل الحقيقي تؤكد المنشأة بالرد CONFIRM — وهنا يستدعي الزر نفس دالة التأكيد.'
        }
      >
        {acks.length === 0 && (notice?.unknownOutletIds.length ?? 0) === 0 ? (
          <EmptyState>
            {lang === 'en' ? 'Nothing dispatched yet — run the cycle.' : 'لم يُرسل شيء — شغّل الدورة.'}
          </EmptyState>
        ) : (
          <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-3">
            {acks.map((record) => {
              const fields = ackFields(record);
              const outlet = outletById.get(fields.outlet_id);
              const label = ACK_LABEL[fields.status] ?? { en: fields.status, ar: fields.status };
              return (
                <div
                  key={record.id}
                  className={clsx(
                    'rounded-2xl border p-3.5',
                    fields.status === 'ack'
                      ? 'border-ok/30 bg-ok/[0.05]'
                      : fields.status === 'overdue'
                        ? 'border-crit/30 bg-crit/[0.06]'
                        : 'border-warn/25 bg-warn/[0.05]'
                  )}
                >
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <span className="text-[13px] font-medium text-ink" dir="auto">
                      {fields.outlet_name}
                    </span>
                    <Chip tone={statusTone(fields.status)}>{label[lang]}</Chip>
                  </div>
                  <div className="mt-1.5 flex flex-wrap gap-1">
                    {fields.channels.map((channel) => (
                      <span
                        key={channel}
                        className="rounded-lg border border-line bg-white/[0.03] px-1.5 py-0.5 font-mono text-[9.5px] text-muted"
                        dir="ltr"
                      >
                        {channel}
                      </span>
                    ))}
                  </div>
                  <div className="num mt-2 space-y-0.5 text-[10px] text-muted" dir="ltr">
                    <div>
                      {lang === 'en' ? 'sent' : 'أُرسل'} {stamp(fields.sent_at)}
                    </div>
                    <div>
                      {lang === 'en' ? 'confirmed' : 'أُكد'}{' '}
                      {fields.ack_at === null ? '—' : stamp(fields.ack_at)}
                    </div>
                  </div>
                  {fields.status !== 'ack' && (
                    <Button
                      size="sm"
                      variant="ghost"
                      className="mt-2"
                      busy={busy}
                      onClick={() => void acknowledge(fields.outlet_id)}
                    >
                      {lang === 'en' ? 'Confirm as this outlet' : 'تأكيد باسم المنشأة'}
                    </Button>
                  )}
                  {outlet === undefined && (
                    <p className="mt-1 text-[10px] text-warn">
                      {lang === 'en' ? 'no longer in the contact list' : 'لم تعد في قائمة الاتصال'}
                    </p>
                  )}
                </div>
              );
            })}

            {(notice?.unknownOutletIds ?? []).map((id) => (
              <div key={id} className="rounded-2xl border border-crit/35 bg-crit/[0.07] p-3.5">
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <span className="font-mono text-[13px] font-medium text-crit" dir="ltr">
                    {id}
                  </span>
                  <Chip tone="crit">
                    <UserX className="size-3" />
                    {lang === 'en' ? 'not in the contact list' : 'غير موجودة في قائمة الاتصال'}
                  </Chip>
                </div>
                <p className="mt-2 text-[11px] leading-relaxed text-ink-dim" dir="auto">
                  {lang === 'en'
                    ? 'The recall names this outlet, but there is no contact record for it, so the agent cannot reach it on any channel. It logs recall_outlet_unknown on every cycle and leaves it for a human to fix the outlet data — an outlet that cannot be notified is exactly the risk this agent exists to remove.'
                    : 'يذكر الاستدعاء هذه المنشأة، لكن لا سجل اتصال لها، فلا يستطيع الوكيل الوصول إليها بأي قناة. يسجل recall_outlet_unknown في كل دورة ويتركها لموظف لإصلاح بياناتها — فالمنشأة التي لا يمكن تبليغها هي بالضبط الخطر الذي وُجد هذا الوكيل لإزالته.'}
                </p>
              </div>
            ))}
          </div>
        )}

        {tracker !== null && (
          <div className="mt-3">
            <SectionLabel>data/recall-tracker.md</SectionLabel>
            <pre
              className="scroll-slim max-h-72 overflow-auto rounded-xl border border-line bg-black/30 px-3 py-2.5 font-mono text-[10.5px] leading-relaxed text-ink-dim"
              dir="ltr"
            >
              {tracker}
            </pre>
          </div>
        )}
      </GlassCard>

      {/* Dispatch + escalation */}
      <div className="grid gap-4 xl:grid-cols-12">
        <GlassCard
          className="xl:col-span-7"
          title={lang === 'en' ? 'What was actually sent' : 'ما أُرسل فعلياً'}
          subtitle={
            lang === 'en'
              ? 'Every contact of every affected outlet, in that contact’s own language — a regulatory deadline must not hinge on one channel.'
              : 'كل جهة اتصال لكل منشأة متأثرة، بلغة تلك الجهة — لا يجوز أن يعتمد موعد نظامي على قناة واحدة.'
          }
        >
          {sent.length === 0 ? (
            <EmptyState>
              {lang === 'en' ? 'Run the cycle to dispatch notices.' : 'شغّل الدورة لإرسال الإشعارات.'}
            </EmptyState>
          ) : (
            <div className="grid gap-3 lg:grid-cols-2">
              <WhatsAppPane
                contactName={lang === 'en' ? 'Outlet WhatsApp' : 'واتساب المنشآت'}
                contactHandle={lang === 'en' ? `${sent.filter((m) => m.channel === 'whatsapp').length} recipients` : `${sent.filter((m) => m.channel === 'whatsapp').length} مستلمين`}
                height="h-80"
                messages={sent
                  .filter((message) => message.channel === 'whatsapp')
                  .map<ChatMessage>((message) => ({
                    id: message.id,
                    direction: 'out',
                    body: message.body,
                    at: message.at,
                    status: 'read',
                    label: message.to,
                    labelTone: 'neutral',
                  }))}
              />
              <div className="scroll-slim h-80 space-y-3 overflow-y-auto pe-1">
                {sent
                  .filter((message) => message.channel === 'email')
                  .map((message) => {
                    const mail: EmailMessage = {
                      id: message.id,
                      direction: 'out',
                      from: 'recalls@raynix-mock.example',
                      to: message.to,
                      subject: message.subject ?? '(no subject)',
                      body: message.body,
                      at: message.at,
                      sent: true,
                    };
                    return <EmailCard key={message.id} message={mail} />;
                  })}
              </div>
            </div>
          )}
        </GlassCard>

        <div className="space-y-4 xl:col-span-5">
          <GlassCard
            title={
              <span className="flex items-center gap-2">
                <BellRing className="size-3.5 text-crit" />
                {lang === 'en' ? 'Manager escalations' : 'تصعيدات المدير'}
              </span>
            }
            subtitle={
              lang === 'en'
                ? 'Fired once each: before the deadline while outlets are still silent, and again after it passes.'
                : 'يُرسل كل منها مرة: قبل الموعد بينما لم تُجب منشآت، ومرة بعد انقضائه.'
            }
          >
            {escalations.length === 0 ? (
              <EmptyState>
                {lang === 'en'
                  ? 'No escalation in this run — either everyone confirmed in time, or the same escalation already fired.'
                  : 'لا تصعيد في هذا التشغيل — إما أن الجميع أكّد في الوقت، أو أن التصعيد نفسه سبق إرساله.'}
              </EmptyState>
            ) : (
              <div className="space-y-2">
                {escalations.map((message) => (
                  <div
                    key={message.id}
                    className="rounded-xl border border-crit/25 bg-crit/[0.06] px-3 py-2"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-mono text-[10px] text-muted" dir="ltr">
                        {message.channel} → {message.to}
                      </span>
                      <span className="num text-[10px] text-muted" dir="ltr">
                        {stamp(message.at)}
                      </span>
                    </div>
                    <p className="mt-1 text-[11px] leading-relaxed whitespace-pre-wrap text-ink-dim" dir="auto">
                      {message.body}
                    </p>
                  </div>
                ))}
              </div>
            )}
          </GlassCard>

          <GlassCard
            title={lang === 'en' ? 'Audit trail' : 'سجل التدقيق'}
            subtitle={
              lang === 'en'
                ? 'Timestamped, in order, straight from the KPI log — the record a regulator would ask for.'
                : 'موقّت ومرتب، مباشرة من سجل المؤشرات — وهو السجل الذي يطلبه المفتش.'
            }
          >
            <EventFeed events={trail} height="h-64" />
          </GlassCard>
        </div>
      </div>

      <GlassCard
        title={t(lang, 'liveFeed')}
        subtitle={
          lang === 'en'
            ? 'Rows appended to data/kpi_events.jsonl by the agents themselves.'
            : 'أسطر يضيفها الوكلاء أنفسهم إلى data/kpi_events.jsonl.'
        }
      >
        <EventFeed height="h-48" />
      </GlassCard>
    </div>
  );
}
