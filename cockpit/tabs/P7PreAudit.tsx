'use client';

// P7 — Pre-Audit Prep.
//
// Deterministic end to end: no LLM anywhere. The checklist is content, the
// document match and the "valid on the audit date" rule are the agent's own
// functions, and an audit type with no checklist template is surfaced for a
// human rather than half-prepared.
import clsx from 'clsx';
import {
  CalendarCheck,
  CalendarClock,
  CheckCircle2,
  FileWarning,
  FolderOpen,
  PlayCircle,
  RotateCcw,
  XCircle,
} from 'lucide-react';
import { useCallback, useEffect, useState, type ReactNode } from 'react';
import { Donut, VBar } from '../components/charts/Charts';
import { EmailCard, type EmailMessage } from '../components/chrome/EmailCard';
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
import type { OutboundMessage, RunEnvelope, StoreRecord } from '../lib/types';
import { useAgentRun } from '../lib/useAgentRun';
import type {
  AuditPackFields,
  AuditPrepReport,
  AuditRequirement,
  Gap,
  PackCompilation,
} from '../../agents/07-preaudit-prep/types';

interface DocEntry {
  id: string;
  doc_type: string;
  title: string;
  location: string;
  valid_until: string | null;
}

interface AuditWire {
  id: string;
  audit_type: string;
  auditor: string;
  scheduled_for: string;
  upcoming: boolean;
  hasTemplate: boolean;
}

interface Board {
  today: string;
  audits: AuditWire[];
  documents: DocEntry[];
  requirements: AuditRequirement[];
  packs: StoreRecord[];
}

interface CompileResult {
  audit: AuditWire;
  requirement: AuditRequirement | null;
  compilation: PackCompilation | null;
  documents: (DocEntry & { validOnAuditDate: boolean })[];
}

const packFields = (record: StoreRecord): AuditPackFields => record.fields as AuditPackFields;

const daysBetween = (from: string, to: string): number =>
  Math.round((new Date(`${to}T00:00:00Z`).getTime() - new Date(`${from}T00:00:00Z`).getTime()) / 86_400_000);

export function P7PreAudit({ tab }: { tab: TabMeta }): ReactNode {
  const { lang, clock } = useCockpit();
  const { run, busy, error, last } = useAgentRun();

  const [board, setBoard] = useState<Board | null>(null);
  const [auditId, setAuditId] = useState<string | null>(null);
  const [compiled, setCompiled] = useState<CompileResult | null>(null);
  const [report, setReport] = useState<AuditPrepReport | null>(null);
  const [escalations, setEscalations] = useState<OutboundMessage[]>([]);
  const [pack, setPack] = useState<{ name: string; text: string } | null>(null);

  const loadBoard = useCallback(async () => {
    const next = await api.get<Board>(`/p7/board?now=${encodeURIComponent(clock)}`);
    setBoard(next);
    return next;
  }, [clock]);

  useEffect(() => {
    void loadBoard();
  }, [loadBoard]);

  const selectAudit = async (id: string): Promise<void> => {
    setAuditId(id);
    setCompiled(null);
    setPack(null);
    const envelope = await run(() => api.post<RunEnvelope<CompileResult>>('/p7/compile', { auditId: id }));
    if (envelope !== null) setCompiled(envelope.result);
  };

  const runPrep = async (): Promise<void> => {
    const envelope = await run(() =>
      api.post<RunEnvelope<{ report: AuditPrepReport; packs: StoreRecord[] }>>('/p7/run', { now: clock })
    );
    if (envelope === null) return;
    setReport(envelope.result.report);
    setEscalations(envelope.outbound);
    setBoard((current) => (current === null ? current : { ...current, packs: envelope.result.packs }));
  };

  const reset = async (): Promise<void> => {
    const envelope = await run(() => api.post<RunEnvelope<{ reset: string[] }>>('/p7/reset', {}));
    if (envelope === null) return;
    setReport(null);
    setEscalations([]);
    setPack(null);
    await loadBoard();
  };

  const openPack = async (path: string): Promise<void> => {
    const artifact = await api.artifact(path);
    setPack({ name: path.split(/[\\/]/).pop() ?? path, text: artifact.content });
  };

  // ── Derived views ──────────────────────────────────────────────────────────
  const audits = board?.audits ?? [];
  const packs = board?.packs ?? [];
  const today = board?.today ?? clock.slice(0, 10);
  const packFor = (id: string): AuditPackFields | null =>
    packs.map(packFields).find((fields) => fields.audit_id === id) ?? null;
  const totalGaps = packs.reduce((sum, record) => sum + packFields(record).gaps.length, 0);
  const noTemplate = audits.filter((audit) => audit.upcoming && !audit.hasTemplate);

  const kpis: Kpi[] = [
    { label: lang === 'en' ? 'Audits scheduled' : 'تفتيشات مجدولة', value: audits.length },
    {
      label: lang === 'en' ? 'Upcoming' : 'قادمة',
      value: audits.filter((audit) => audit.upcoming).length,
      sub: lang === 'en' ? `from ${today}` : `من ${today}`,
      tone: 'info',
    },
    { label: lang === 'en' ? 'Packs compiled' : 'ملفات مجمّعة', value: packs.length },
    {
      label: lang === 'en' ? 'Complete' : 'مكتملة',
      value: packs.filter((record) => packFields(record).status === 'complete').length,
      tone: 'ok',
    },
    {
      label: lang === 'en' ? 'Gaps to close' : 'نواقص للإغلاق',
      value: totalGaps,
      tone: totalGaps > 0 ? 'crit' : 'ok',
    },
    {
      label: lang === 'en' ? 'No checklist' : 'بلا قائمة تحقق',
      value: noTemplate.length,
      sub: lang === 'en' ? 'needs a human' : 'يحتاج موظفاً',
      tone: noTemplate.length > 0 ? 'warn' : 'neutral',
    },
  ];

  const gapMix = (): { label: string; value: number; tone: 'crit' | 'warn' }[] => {
    const counts = new Map<string, number>();
    for (const record of packs) {
      for (const gap of packFields(record).gaps) {
        counts.set(gap.reason, (counts.get(gap.reason) ?? 0) + 1);
      }
    }
    return [...counts.entries()].map(([reason, value]) => ({
      label:
        reason === 'missing'
          ? lang === 'en'
            ? 'missing'
            : 'مفقود'
          : lang === 'en'
            ? 'expired'
            : 'منتهٍ',
      value,
      tone: reason === 'missing' ? ('crit' as const) : ('warn' as const),
    }));
  };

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
            <Button size="sm" onClick={() => void runPrep()} busy={busy}>
              <PlayCircle className="size-3.5" />
              {lang === 'en' ? 'Compile every upcoming pack' : 'تجميع كل الملفات القادمة'}
            </Button>
          </>
        }
      />

      <KpiStrip items={kpis} />

      {error !== null && <div className="glass border-crit/40 px-4 py-3 text-xs text-crit">{error}</div>}

      {/* Calendar */}
      <GlassCard
        title={
          <span className="flex items-center gap-2">
            <CalendarClock className="size-3.5 text-accent" />
            {lang === 'en' ? 'Audit calendar' : 'تقويم التفتيش'}
          </span>
        }
        subtitle={
          lang === 'en'
            ? `Simulated date ${today}. The agent preps every audit on or after it.`
            : `التاريخ المحاكى ${today}. يحضّر الوكيل كل تفتيش في هذا التاريخ أو بعده.`
        }
      >
        <div className="grid gap-3 md:grid-cols-3">
          {audits.map((audit) => {
            const active = audit.id === auditId;
            const fields = packFor(audit.id);
            const days = daysBetween(today, audit.scheduled_for);
            return (
              <button
                key={audit.id}
                type="button"
                onClick={() => void selectAudit(audit.id)}
                className={clsx(
                  'rounded-2xl border p-3.5 text-start transition-all duration-150',
                  active
                    ? 'border-accent/50 bg-accent/[0.08] shadow-[0_0_28px_-14px_rgba(45,212,191,0.8)]'
                    : 'border-line bg-white/[0.02] hover:border-accent/30',
                  !audit.upcoming && 'opacity-60'
                )}
              >
                <div className="flex flex-wrap items-center gap-2">
                  <span className="font-mono text-[11px] text-ink-dim" dir="ltr">
                    {audit.id}
                  </span>
                  {fields !== null && (
                    <Chip tone={statusTone(fields.status)}>
                      {fields.status === 'complete'
                        ? lang === 'en'
                          ? 'pack complete'
                          : 'الملف مكتمل'
                        : lang === 'en'
                          ? `${fields.gaps.length} gap(s)`
                          : `${fields.gaps.length} نواقص`}
                    </Chip>
                  )}
                  {!audit.hasTemplate && (
                    <Chip tone="warn">{lang === 'en' ? 'no checklist' : 'بلا قائمة تحقق'}</Chip>
                  )}
                </div>
                <div className="mt-1.5 text-[13px] font-medium text-ink" dir="auto">
                  {audit.audit_type.replace(/_/g, ' ')}
                </div>
                <div className="mt-0.5 text-[11px] text-muted" dir="auto">
                  {audit.auditor}
                </div>
                <div className="num mt-2 flex items-baseline gap-2" dir="ltr">
                  <span className="text-lg font-semibold text-ink">{audit.scheduled_for}</span>
                  <span
                    className={clsx(
                      'text-[11px]',
                      days <= 30 ? 'text-warn' : 'text-muted'
                    )}
                  >
                    {days >= 0
                      ? lang === 'en'
                        ? `in ${days} days`
                        : `بعد ${days} يوم`
                      : lang === 'en'
                        ? 'past'
                        : 'مضى'}
                  </span>
                </div>
              </button>
            );
          })}
        </div>
      </GlassCard>

      <div className="grid gap-4 xl:grid-cols-12">
        {/* Checklist */}
        <GlassCard
          className="xl:col-span-7"
          title={
            <span className="flex items-center gap-2">
              <CalendarCheck className="size-3.5 text-accent" />
              {lang === 'en' ? 'Document checklist' : 'قائمة المستندات'}
            </span>
          }
          subtitle={
            lang === 'en'
              ? 'Every requirement matched against the repository, with expiry checked against the audit date.'
              : 'كل متطلب يُطابق مع مستودع الوثائق، مع فحص الصلاحية مقابل تاريخ التفتيش.'
          }
          actions={<RunMeta envelope={last} />}
        >
          {compiled === null ? (
            <EmptyState>
              {lang === 'en' ? 'Pick an audit from the calendar.' : 'اختر تفتيشاً من التقويم.'}
            </EmptyState>
          ) : compiled.requirement === null || compiled.compilation === null ? (
            <div className="rounded-xl border border-warn/30 bg-warn/[0.07] p-4">
              <div className="flex items-center gap-2">
                <FileWarning className="size-4 text-warn" />
                <span className="text-[13px] font-medium text-warn">
                  {lang === 'en'
                    ? 'No checklist template for this audit type'
                    : 'لا توجد قائمة تحقق لهذا النوع من التفتيش'}
                </span>
              </div>
              <p className="mt-2 text-[11.5px] leading-relaxed text-ink-dim" dir="auto">
                {lang === 'en'
                  ? `"${compiled.audit.audit_type}" has no required-document list, so the agent compiles nothing for it and logs audit_requirements_missing. Someone has to define the checklist — an audit that cannot be prepped for is itself a risk, so it is surfaced rather than skipped quietly.`
                  : `«${compiled.audit.audit_type}» بلا قائمة مستندات مطلوبة، فلا يجمّع الوكيل شيئاً ويسجل audit_requirements_missing. على موظف تعريف القائمة — فالتفتيش الذي لا يمكن التحضير له خطر بحد ذاته، لذا يُعرض بدلاً من تجاهله بصمت.`}
              </p>
            </div>
          ) : (
            <div className="space-y-2">
              <div className="flex flex-wrap items-center gap-2">
                <Chip tone={compiled.compilation.gaps.length === 0 ? 'ok' : 'crit'}>
                  {lang === 'en'
                    ? `${compiled.compilation.matched.length}/${compiled.requirement.required_docs.length} documents ready`
                    : `${compiled.compilation.matched.length}/${compiled.requirement.required_docs.length} مستندات جاهزة`}
                </Chip>
                <span className="font-mono text-[10px] text-muted" dir="ltr">
                  {compiled.requirement.id} · {compiled.audit.scheduled_for}
                </span>
              </div>

              {compiled.requirement.required_docs.map((docType) => {
                const matched = compiled.compilation?.matched.find((item) => item.doc_type === docType) ?? null;
                const gap: Gap | null =
                  compiled.compilation?.gaps.find((item) => item.doc_type === docType) ?? null;
                return (
                  <div
                    key={docType}
                    className={clsx(
                      'rounded-xl border px-3 py-2',
                      matched !== null
                        ? 'border-line bg-white/[0.02]'
                        : gap?.reason === 'expired'
                          ? 'border-warn/30 bg-warn/[0.06]'
                          : 'border-crit/30 bg-crit/[0.06]'
                    )}
                  >
                    <div className="flex flex-wrap items-start justify-between gap-2">
                      <span className="flex items-center gap-2">
                        {matched !== null ? (
                          <CheckCircle2 className="size-4 shrink-0 text-ok" />
                        ) : (
                          <XCircle
                            className={clsx(
                              'size-4 shrink-0',
                              gap?.reason === 'expired' ? 'text-warn' : 'text-crit'
                            )}
                          />
                        )}
                        <span className="font-mono text-[11px] text-ink" dir="ltr">
                          {docType}
                        </span>
                      </span>
                      {matched === null && gap !== null && (
                        <Chip tone={gap.reason === 'expired' ? 'warn' : 'crit'}>
                          {gap.reason === 'expired'
                            ? lang === 'en'
                              ? 'expired'
                              : 'منتهٍ'
                            : lang === 'en'
                              ? 'missing'
                              : 'مفقود'}
                        </Chip>
                      )}
                    </div>
                    {matched !== null ? (
                      <div className="mt-1 ps-6">
                        <p className="text-[11.5px] text-ink-dim" dir="auto">
                          {matched.doc.title}
                        </p>
                        <p className="mt-0.5 font-mono text-[10px] text-muted" dir="ltr">
                          {matched.doc.location} ·{' '}
                          {matched.doc.valid_until === null
                            ? lang === 'en'
                              ? 'no expiry'
                              : 'بلا انتهاء'
                            : `valid until ${matched.doc.valid_until}`}
                        </p>
                      </div>
                    ) : (
                      <p className="mt-1 ps-6 text-[11px] leading-relaxed text-muted" dir="auto">
                        {gap?.detail}
                      </p>
                    )}
                  </div>
                );
              })}
            </div>
          )}

          {pack !== null && (
            <div className="mt-3">
              <SectionLabel>{pack.name}</SectionLabel>
              <pre
                className="scroll-slim max-h-72 overflow-auto rounded-xl border border-line bg-black/30 px-3 py-2.5 font-mono text-[10.5px] leading-relaxed text-ink-dim"
                dir="ltr"
              >
                {pack.text}
              </pre>
            </div>
          )}

          <TraceDrawer envelope={last} />
        </GlassCard>

        <div className="space-y-4 xl:col-span-5">
          {/* Expiring documents */}
          <GlassCard
            title={
              <span className="flex items-center gap-2">
                <FolderOpen className="size-3.5 text-accent" />
                {lang === 'en' ? 'Document repository' : 'مستودع الوثائق'}
              </span>
            }
            subtitle={
              compiled === null
                ? lang === 'en'
                  ? 'Validity is judged against the selected audit date.'
                  : 'تُقاس الصلاحية مقابل تاريخ التفتيش المحدد.'
                : lang === 'en'
                  ? `Validity judged against ${compiled.audit.scheduled_for} — the agent’s own rule, not the calendar date.`
                  : `الصلاحية مقابل ${compiled.audit.scheduled_for} — قاعدة الوكيل نفسه لا تاريخ اليوم.`
            }
          >
            <div className="space-y-1.5">
              {(compiled?.documents ?? board?.documents ?? []).map((doc) => {
                const expiredForAudit =
                  'validOnAuditDate' in doc ? !doc.validOnAuditDate : false;
                return (
                  <div
                    key={doc.id}
                    className={clsx(
                      'rounded-lg border px-2.5 py-1.5 text-[11px]',
                      expiredForAudit ? 'border-warn/30 bg-warn/[0.06]' : 'border-line bg-white/[0.02]'
                    )}
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="text-ink-dim" dir="auto">
                        {doc.title}
                      </span>
                      {doc.valid_until === null ? (
                        <Chip tone="neutral">{lang === 'en' ? 'no expiry' : 'بلا انتهاء'}</Chip>
                      ) : (
                        <Chip tone={expiredForAudit ? 'warn' : 'ok'}>
                          <span className="num" dir="ltr">
                            {doc.valid_until}
                          </span>
                        </Chip>
                      )}
                    </div>
                    <p className="mt-0.5 font-mono text-[10px] text-muted" dir="ltr">
                      {doc.doc_type}
                    </p>
                  </div>
                );
              })}
            </div>
          </GlassCard>

          {/* Gap escalation */}
          <GlassCard
            title={
              <span className="flex items-center gap-2">
                <FileWarning className="size-3.5 text-crit" />
                {lang === 'en' ? 'Gaps sent to a human' : 'النواقص المرسلة لموظف'}
              </span>
            }
            subtitle={
              lang === 'en'
                ? 'Regulatory impact is critical by the suite’s own rule, so gaps go to a manager — once per change, not on every re-run.'
                : 'الأثر التنظيمي حرج حسب قاعدة المنصة، فتُرسل النواقص للمدير — مرة عند كل تغيير لا في كل تشغيل.'
            }
          >
            {escalations.length === 0 ? (
              <EmptyState>
                {lang === 'en'
                  ? 'Nothing escalated in this run — either the packs are complete, or the same gaps were already reported and the agent will not re-send them.'
                  : 'لا تصعيد في هذا التشغيل — إما أن الملفات مكتملة، أو أن النواقص نفسها سبق الإبلاغ عنها ولن يعيد الوكيل إرسالها.'}
              </EmptyState>
            ) : (
              <div className="space-y-2">
                {escalations
                  .filter((message) => message.channel === 'email')
                  .map((message) => {
                    const mail: EmailMessage = {
                      id: message.id,
                      direction: 'out',
                      from: 'audit-agent@raynix-mock.example',
                      to: message.to,
                      subject: message.subject ?? '(no subject)',
                      body: message.body,
                      at: message.at,
                      sent: true,
                    };
                    return <EmailCard key={message.id} message={mail} />;
                  })}
                {escalations
                  .filter((message) => message.channel === 'whatsapp')
                  .map((message) => (
                    <div
                      key={message.id}
                      className="rounded-lg border border-crit/25 bg-crit/[0.06] px-2.5 py-2 text-[11px] leading-relaxed whitespace-pre-wrap text-ink-dim"
                      dir="auto"
                    >
                      {message.body}
                    </div>
                  ))}
              </div>
            )}
          </GlassCard>

          {report !== null && (
            <GlassCard title={lang === 'en' ? 'Prep run' : 'تشغيل التحضير'}>
              <div className="space-y-1.5">
                {report.packs.map((item) => (
                  <div
                    key={item.auditId}
                    className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-line bg-white/[0.02] px-2.5 py-1.5"
                  >
                    <span className="font-mono text-[11px] text-ink-dim" dir="ltr">
                      {item.auditId}
                    </span>
                    <span className="flex items-center gap-1.5">
                      <Chip tone={statusTone(item.status)}>
                        {item.status === 'complete'
                          ? lang === 'en'
                            ? 'complete'
                            : 'مكتمل'
                          : lang === 'en'
                            ? `${item.gaps.length} gap(s)`
                            : `${item.gaps.length} نواقص`}
                      </Chip>
                      <Button size="sm" variant="ghost" onClick={() => void openPack(item.packPath)}>
                        {lang === 'en' ? 'Pack' : 'الملف'}
                      </Button>
                    </span>
                  </div>
                ))}
                {report.skippedNoTemplate.map((id) => (
                  <div
                    key={id}
                    className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-warn/25 bg-warn/[0.06] px-2.5 py-1.5"
                  >
                    <span className="font-mono text-[11px] text-warn" dir="ltr">
                      {id}
                    </span>
                    <Chip tone="warn">
                      {lang === 'en' ? 'no checklist — needs a human' : 'بلا قائمة — يحتاج موظفاً'}
                    </Chip>
                  </div>
                ))}
              </div>
            </GlassCard>
          )}
        </div>
      </div>

      <div className="grid gap-4 lg:grid-cols-3">
        <GlassCard
          className="lg:col-span-2"
          title={lang === 'en' ? 'Documents ready per audit' : 'المستندات الجاهزة لكل تفتيش'}
        >
          <VBar
            data={packs.map((record) => {
              const fields = packFields(record);
              const requirement = board?.requirements.find((item) => item.audit_type === fields.audit_type);
              const required = requirement?.required_docs.length ?? 0;
              return {
                label: fields.audit_id.replace('AUD-', ''),
                value: Math.max(0, required - fields.gaps.length),
                tone: fields.gaps.length === 0 ? ('ok' as const) : ('warn' as const),
              };
            })}
            emptyHint={lang === 'en' ? 'No packs compiled yet.' : 'لا ملفات مجمّعة بعد.'}
          />
        </GlassCard>
        <GlassCard title={lang === 'en' ? 'Gaps by reason' : 'النواقص حسب السبب'}>
          <Donut
            data={gapMix()}
            centerValue={String(totalGaps)}
            centerLabel={lang === 'en' ? 'gaps' : 'نواقص'}
            emptyHint={lang === 'en' ? 'No gaps.' : 'لا نواقص.'}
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
