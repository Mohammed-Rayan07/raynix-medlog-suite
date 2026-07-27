'use client';

// P3 — Report Builder.
//
// "Preview" runs the first half of the agent's runReport(): the deterministic
// dataset builders plus Claude's per-section narrative, and stops there —
// nothing rendered, nothing sent. "Generate & send" runs runReport() itself, so
// the HTML file on disk, the emails and the WhatsApp digest below are the real
// artefacts. "Run everything due" is the cron entry, including its dedupe.
import clsx from 'clsx';
import {
  CalendarClock,
  CalendarDays,
  Eye,
  FileCode2,
  Send,
  RotateCcw,
  Users,
} from 'lucide-react';
import { useCallback, useEffect, useState, type ReactNode } from 'react';
import { VBar } from '../components/charts/Charts';
import { EmailThread, type EmailMessage } from '../components/chrome/EmailCard';
import { WhatsAppPane, type ChatMessage } from '../components/chrome/WhatsAppPane';
import { DataTable, type Column } from '../components/ui/DataTable';
import { EventFeed } from '../components/ui/EventFeed';
import { KpiStrip, type Kpi } from '../components/ui/KpiStrip';
import { RunMeta, TraceDrawer } from '../components/ui/RunTrace';
import { TabHeader } from '../components/ui/TabHeader';
import { Toast, useToast } from '../components/ui/Toast';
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
import { reportStatusLabel } from '../lib/labels';
import { useCockpit } from '../lib/state';
import type { TabMeta } from '../lib/tabs';
import type { OutboundMessage, RunEnvelope, StoreRecord } from '../lib/types';
import { useAgentRun } from '../lib/useAgentRun';
import type {
  ComposedSection,
  ReportRunFields,
  ReportTemplate,
  RunSummary,
} from '../../agents/03-report-builder/types';

interface TemplateWire extends ReportTemplate {
  /** The agent's own isDue() at the simulated clock. */
  due: boolean;
}

interface Board {
  templates: TemplateWire[];
  runDate: string;
  monthEnd: boolean;
  runs: StoreRecord[];
  /** narrative:<template>:<section> keys with canned output in MODE=mock. */
  cannedNarrativeKeys: string[];
  outputDir: string;
}

interface PreviewResult {
  template: ReportTemplate;
  sections: ComposedSection[];
}

interface RunResult {
  summary: RunSummary;
  runs: StoreRecord[];
}

interface DueResult {
  summaries: RunSummary[];
  runs: StoreRecord[];
}

const runFields = (record: StoreRecord): ReportRunFields => record.fields as ReportRunFields;

const fileName = (fullPath: string): string => fullPath.split(/[\\/]/).pop() ?? fullPath;

export function P3Reports({ tab }: { tab: TabMeta }): ReactNode {
  const { lang, clock, pause } = useCockpit();
  const { run, busy, error, last } = useAgentRun();
  const { toast, showToast } = useToast();

  const [board, setBoard] = useState<Board | null>(null);
  const [templateId, setTemplateId] = useState<string>('daily-ops');
  const [composing, setComposing] = useState(false);
  const [preview, setPreview] = useState<PreviewResult | null>(null);
  const [sent, setSent] = useState<OutboundMessage[]>([]);
  const [summaries, setSummaries] = useState<RunSummary[]>([]);
  const [artifact, setArtifact] = useState<{ name: string; html: string } | null>(null);

  const loadBoard = useCallback(async () => {
    setBoard(await api.get<Board>(`/p3/board?now=${encodeURIComponent(clock)}`));
  }, [clock]);

  // The schedule verdict depends on the simulated date, so re-ask on clock change.
  useEffect(() => {
    void loadBoard();
  }, [loadBoard]);

  const template = board?.templates.find((item) => item.id === templateId) ?? null;

  const hasCannedNarrative = (section: { id: string }): boolean =>
    board?.cannedNarrativeKeys.includes(`narrative:${templateId}:${section.id}`) ?? false;

  const runPreview = async (): Promise<void> => {
    setPreview(null);
    setComposing(true);
    await pause(500);
    const envelope = await run(() =>
      api.post<RunEnvelope<PreviewResult>>('/p3/preview', { templateId })
    );
    setComposing(false);
    if (envelope === null) return;
    setPreview(envelope.result);
  };

  const generateAndSend = async (): Promise<void> => {
    setComposing(true);
    await pause(500);
    const envelope = await run(() =>
      api.post<RunEnvelope<RunResult>>('/p3/run', { templateId, now: clock })
    );
    setComposing(false);
    if (envelope === null) return;
    const { summary } = envelope.result;
    setSent(envelope.outbound);
    setSummaries([summary]);
    setBoard((current) => (current === null ? current : { ...current, runs: envelope.result.runs }));
    setArtifact(null);
    showToast({
      message:
        lang === 'en'
          ? `${summary.status === 'sent' ? 'Report sent' : 'Report generated'} — ${summary.deliveredTo} recipient(s)`
          : `${summary.status === 'sent' ? 'أُرسل التقرير' : 'أُنشئ التقرير'} — ${summary.deliveredTo} مستلم`,
      tone: summary.status === 'sent' ? 'ok' : 'warn',
      detail: fileName(summary.outputPath),
    });
  };

  const runDue = async (): Promise<void> => {
    const envelope = await run(() => api.post<RunEnvelope<DueResult>>('/p3/due', { now: clock }));
    if (envelope === null) return;
    setSent(envelope.outbound);
    setSummaries(envelope.result.summaries);
    setBoard((current) => (current === null ? current : { ...current, runs: envelope.result.runs }));
    const delivered = envelope.result.summaries.reduce((sum, item) => sum + item.deliveredTo, 0);
    showToast({
      message:
        lang === 'en'
          ? `${envelope.result.summaries.length} template(s) due · ${delivered} delivery(ies)`
          : `${envelope.result.summaries.length} قالب مستحق · ${delivered} تسليم`,
      tone: delivered > 0 ? 'ok' : 'info',
    });
  };

  const reset = async (): Promise<void> => {
    const envelope = await run(() => api.post<RunEnvelope<{ reset: string[] }>>('/p3/reset', {}));
    if (envelope === null) return;
    setSent([]);
    setSummaries([]);
    setPreview(null);
    setArtifact(null);
    await loadBoard();
  };

  const openArtifact = async (outputPath: string): Promise<void> => {
    const file = await api.artifact(outputPath);
    setArtifact({ name: fileName(outputPath), html: file.content });
  };

  // ── Derived views ──────────────────────────────────────────────────────────
  const runs = board?.runs ?? [];
  const runsToday = runs.filter((record) => runFields(record).run_date === board?.runDate);
  const deliveries = runs.reduce((sum, record) => sum + runFields(record).delivered_to, 0);
  const emails = sent.filter((message) => message.channel === 'email');
  const chats = sent.filter((message) => message.channel === 'whatsapp');
  const lastSummary = summaries[0] ?? null;

  const kpis: Kpi[] = [
    { label: lang === 'en' ? 'Templates' : 'القوالب', value: board?.templates.length ?? 0 },
    {
      label: lang === 'en' ? 'Due on this date' : 'مستحق في هذا التاريخ',
      value: board?.templates.filter((item) => item.due).length ?? 0,
      sub: board?.runDate ?? '—',
      tone: 'info',
    },
    {
      label: lang === 'en' ? 'Runs recorded' : 'تشغيلات مسجلة',
      value: runs.length,
      sub:
        lang === 'en'
          ? `${runsToday.length} for ${board?.runDate ?? '—'}`
          : `${runsToday.length} بتاريخ ${board?.runDate ?? '—'}`,
    },
    {
      label: lang === 'en' ? 'Deliveries' : 'التسليمات',
      value: deliveries,
      tone: deliveries > 0 ? 'ok' : 'neutral',
      sub: lang === 'en' ? 'email + WhatsApp' : 'بريد + واتساب',
    },
    {
      label: lang === 'en' ? 'Sections in template' : 'أقسام القالب',
      value: template?.sections.length ?? 0,
    },
    {
      label: lang === 'en' ? 'Recipients' : 'المستلمون',
      value: template?.recipients.length ?? 0,
      sub: template?.name ?? '—',
    },
  ];

  const runColumns: Column<StoreRecord>[] = [
    {
      key: 'template',
      header: lang === 'en' ? 'Template' : 'القالب',
      render: (row) => (
        <span className="font-mono text-[11px]" dir="ltr">
          {runFields(row).template_id}
        </span>
      ),
    },
    {
      key: 'run_date',
      header: lang === 'en' ? 'Report date' : 'تاريخ التقرير',
      mono: true,
      render: (row) => runFields(row).run_date,
    },
    {
      key: 'status',
      header: lang === 'en' ? 'Status' : 'الحالة',
      render: (row) => {
        const label = reportStatusLabel(runFields(row).status);
        return <Chip tone={label.tone}>{label.text[lang]}</Chip>;
      },
    },
    {
      key: 'delivered',
      header: lang === 'en' ? 'Delivered to' : 'سُلّم إلى',
      align: 'end',
      mono: true,
      render: (row) => runFields(row).delivered_to,
    },
    {
      key: 'output',
      header: lang === 'en' ? 'Artefact' : 'الملف',
      align: 'end',
      render: (row) => {
        const { output_url } = runFields(row);
        if (output_url === '') return <span className="text-muted">—</span>;
        return (
          <Button size="sm" variant="ghost" onClick={() => void openArtifact(output_url)}>
            <FileCode2 className="size-3" />
            {fileName(output_url)}
          </Button>
        );
      },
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
            <Button size="sm" onClick={() => void runDue()} busy={busy}>
              <CalendarClock className="size-3.5" />
              {lang === 'en' ? 'Run everything due (cron)' : 'تشغيل المستحق (المجدول)'}
            </Button>
          </>
        }
      />

      <KpiStrip items={kpis} />

      {error !== null && <div className="glass border-crit/40 px-4 py-3 text-xs text-crit">{error}</div>}

      {/* Schedule */}
      <GlassCard
        title={
          <span className="flex items-center gap-2">
            <CalendarDays className="size-3.5 text-accent" />
            {lang === 'en' ? 'Schedule' : 'الجدول'}
          </span>
        }
        subtitle={
          lang === 'en'
            ? `Simulated date ${board?.runDate ?? '—'}${board?.monthEnd === true ? ' — the last day of the month' : ''}. "Due" is the agent's own isDue() at that date.`
            : `التاريخ المحاكى ${board?.runDate ?? '—'}${board?.monthEnd === true ? ' — آخر يوم في الشهر' : ''}. «مستحق» هو ناتج isDue() الخاص بالوكيل في ذلك التاريخ.`
        }
      >
        <div className="grid gap-3 md:grid-cols-2">
          {(board?.templates ?? []).map((item) => {
            const active = item.id === templateId;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => {
                  setTemplateId(item.id);
                  setPreview(null);
                }}
                className={clsx(
                  'rounded-2xl border p-3.5 text-start transition-all duration-150',
                  active
                    ? 'border-accent/50 bg-accent/[0.08] shadow-[0_0_28px_-14px_rgba(45,212,191,0.8)]'
                    : 'border-line bg-white/[0.02] hover:border-accent/30'
                )}
              >
                <div className="flex flex-wrap items-center gap-2">
                  <span className="text-[13px] font-medium text-ink" dir="auto">
                    {item.name}
                  </span>
                  <Chip tone={item.due ? 'ok' : 'neutral'}>
                    {item.due ? t(lang, 'dueToday') : t(lang, 'notDue')}
                  </Chip>
                  <Chip tone="info">
                    {item.schedule === 'daily'
                      ? lang === 'en'
                        ? 'daily'
                        : 'يومي'
                      : lang === 'en'
                        ? 'month-end'
                        : 'نهاية الشهر'}
                  </Chip>
                </div>
                <div className="mt-2 flex flex-wrap gap-1">
                  {item.sections.map((section) => (
                    <span
                      key={section.id}
                      className="rounded-lg border border-line bg-white/[0.03] px-1.5 py-0.5 text-[10px] text-muted"
                      dir="auto"
                    >
                      {section.title}
                    </span>
                  ))}
                </div>
                <div className="mt-2 flex items-center gap-1.5 text-[10px] text-muted">
                  <Users className="size-3" />
                  <span dir="ltr">
                    {item.recipients
                      .map((recipient) => `${recipient.name} (${recipient.channel})`)
                      .join(' · ')}
                  </span>
                </div>
              </button>
            );
          })}
        </div>

        <div className="mt-3 flex flex-wrap items-center gap-2">
          <Tooltip label={t(lang, 'noWriteTip')}>
            <Chip tone="neutral" className="cursor-help">
              {t(lang, 'noWrite')}
            </Chip>
          </Tooltip>
          <Button variant="ghost" onClick={() => void runPreview()} busy={busy || composing}>
            <Eye className="size-3.5" />
            {t(lang, 'preview')}
          </Button>
          <Button onClick={() => void generateAndSend()} busy={busy || composing}>
            <Send className="size-3.5" />
            {lang === 'en' ? 'Generate & send' : 'إنشاء وإرسال'}
          </Button>
        </div>
      </GlassCard>

      <div className="grid gap-4 xl:grid-cols-12">
        {/* Section preview */}
        <GlassCard
          className="xl:col-span-7"
          title={lang === 'en' ? 'Report preview' : 'معاينة التقرير'}
          subtitle={
            lang === 'en'
              ? 'Every figure is computed in code from the ERP records and the KPI log; Claude only writes the sentence above each table.'
              : 'كل رقم يُحسب برمجياً من سجلات النظام وسجل المؤشرات؛ Claude يكتب الجملة أعلى كل جدول فقط.'
          }
          actions={<RunMeta envelope={last} />}
        >
          {composing ? (
            <EmptyState>{t(lang, 'analysing')}</EmptyState>
          ) : preview === null ? (
            <EmptyState>
              {lang === 'en'
                ? 'Preview a template to see its sections.'
                : 'اعرض معاينة قالب لرؤية أقسامه.'}
            </EmptyState>
          ) : (
            <div className="space-y-4">
              {preview.sections.map(({ section, data, narrative }) => (
                <article key={section.id} className="rounded-2xl border border-line bg-white/[0.02] p-3.5">
                  <header className="flex flex-wrap items-center justify-between gap-2">
                    <h3 className="text-[13px] font-semibold text-ink" dir="auto">
                      {section.title}
                    </h3>
                    {hasCannedNarrative(section) ? (
                      <Tooltip label={t(lang, 'llmFixtureTip')}>
                        <Chip tone="info" className="cursor-help">
                          {t(lang, 'llmFixture')}
                        </Chip>
                      </Tooltip>
                    ) : (
                      <Tooltip label={t(lang, 'fallbackNarrativeTip')}>
                        <Chip tone="warn" className="cursor-help">
                          {t(lang, 'fallbackNarrative')}
                        </Chip>
                      </Tooltip>
                    )}
                  </header>
                  <p className="mt-2 text-xs leading-relaxed text-ink-dim" dir="auto">
                    {narrative}
                  </p>
                  <div className="scroll-slim mt-2.5 max-h-56 overflow-auto rounded-xl border border-line">
                    <table className="w-full border-collapse text-xs">
                      <thead className="sticky top-0 bg-panel/95 backdrop-blur">
                        <tr>
                          {data.columns.map((column) => (
                            <th
                              key={column}
                              className="border-b border-line px-2.5 py-1.5 text-start text-[10px] font-semibold tracking-[0.07em] text-muted uppercase"
                            >
                              {column}
                            </th>
                          ))}
                        </tr>
                      </thead>
                      <tbody>
                        {data.rows.map((row, index) => (
                          <tr
                            key={`${section.id}-${index}`}
                            className="border-b border-line/60 last:border-0"
                          >
                            {row.map((cell, cellIndex) => (
                              <td
                                key={`${section.id}-${index}-${cellIndex}`}
                                className={clsx(
                                  'px-2.5 py-1.5 text-ink-dim',
                                  typeof cell === 'number' && 'num text-end'
                                )}
                                dir={typeof cell === 'number' ? 'ltr' : 'auto'}
                              >
                                {String(cell)}
                              </td>
                            ))}
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </article>
              ))}
              <TraceDrawer envelope={last} />
            </div>
          )}
        </GlassCard>

        {/* Distribution */}
        <div className="space-y-4 xl:col-span-5">
          <GlassCard
            title={lang === 'en' ? 'Distribution' : 'التوزيع'}
            subtitle={
              lang === 'en'
                ? 'What the comms adapters actually sent for this run.'
                : 'ما أرسلته محولات الاتصال فعلياً في هذا التشغيل.'
            }
          >
            {sent.length === 0 ? (
              <EmptyState>
                {lang === 'en'
                  ? 'Nothing sent yet — press “Generate & send”.'
                  : 'لم يُرسل شيء بعد — اضغط «إنشاء وإرسال».'}
              </EmptyState>
            ) : (
              <div className="space-y-3">
                {emails.length > 0 && (
                  <EmailThread
                    height="h-72"
                    messages={emails.map<EmailMessage>((message, index) => ({
                      id: message.id,
                      direction: 'out',
                      from: 'reports@raynix-mock.example',
                      to: message.to,
                      subject: message.subject ?? '(no subject)',
                      body: message.body,
                      at: message.at,
                      sent: true,
                      ...(lastSummary !== null && lastSummary.outputPath !== '' && index === 0
                        ? {
                            attachment: {
                              name: fileName(lastSummary.outputPath),
                              note: lang === 'en' ? 'rendered HTML' : 'ملف HTML',
                            },
                          }
                        : {}),
                    }))}
                  />
                )}
                {chats.length > 0 && (
                  <WhatsAppPane
                    contactName={lang === 'en' ? 'Ops WhatsApp group' : 'مجموعة العمليات'}
                    contactHandle={chats[0]?.to ?? ''}
                    height="h-56"
                    messages={chats.map<ChatMessage>((message) => ({
                      id: message.id,
                      direction: 'out',
                      body: message.body,
                      at: message.at,
                      status: 'read',
                    }))}
                  />
                )}
              </div>
            )}
          </GlassCard>

          {summaries.length > 0 && (
            <GlassCard title={lang === 'en' ? 'Run summary' : 'ملخص التشغيل'}>
              <div className="space-y-2">
                {summaries.map((summary) => {
                  const label = reportStatusLabel(summary.status);
                  return (
                    <div
                      key={`${summary.templateId}-${summary.runDate}`}
                      className="rounded-xl border border-line bg-white/[0.02] px-3 py-2"
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <span className="font-mono text-[11px] text-ink-dim" dir="ltr">
                          {summary.templateId} · {summary.runDate}
                        </span>
                        <Chip tone={label.tone}>{label.text[lang]}</Chip>
                      </div>
                      {summary.outputPath !== '' && (
                        <button
                          type="button"
                          onClick={() => void openArtifact(summary.outputPath)}
                          className="mt-1.5 inline-flex items-center gap-1.5 font-mono text-[10px] text-accent/85 hover:text-accent"
                          dir="ltr"
                        >
                          <FileCode2 className="size-3" />
                          {fileName(summary.outputPath)}
                        </button>
                      )}
                    </div>
                  );
                })}
              </div>
            </GlassCard>
          )}
        </div>
      </div>

      {artifact !== null && (
        <GlassCard
          title={
            <span className="flex items-center gap-2">
              <FileCode2 className="size-3.5 text-accent" />
              {lang === 'en' ? 'Rendered report' : 'التقرير المُنشأ'}
            </span>
          }
          subtitle={
            lang === 'en'
              ? 'The HTML file the agent wrote to data/reports/, shown as it stands on disk.'
              : 'ملف HTML الذي كتبه الوكيل في data/reports/، معروض كما هو على القرص.'
          }
          actions={
            <Button size="sm" variant="ghost" onClick={() => setArtifact(null)}>
              {t(lang, 'clear')}
            </Button>
          }
        >
          <SectionLabel>{artifact.name}</SectionLabel>
          {/* sandbox="" — the artefact is rendered inert: no scripts, no network. */}
          <iframe
            title={artifact.name}
            srcDoc={artifact.html}
            sandbox=""
            className="h-[32rem] w-full rounded-xl border border-line bg-white"
          />
        </GlassCard>
      )}

      <div className="grid gap-4 xl:grid-cols-12">
        <GlassCard
          className="xl:col-span-8"
          title={lang === 'en' ? 'Report runs' : 'تشغيلات التقارير'}
          subtitle={
            lang === 'en'
              ? 'The ReportRuns table — also the dedupe key: one run per template per report date.'
              : 'جدول تشغيلات التقارير — وهو أيضاً مفتاح منع التكرار: تشغيل واحد لكل قالب في كل تاريخ.'
          }
        >
          <DataTable
            rows={runs}
            columns={runColumns}
            rowKey={(row) => row.id}
            emptyHint={
              lang === 'en' ? 'No runs recorded yet.' : 'لا تشغيلات مسجلة بعد.'
            }
          />
        </GlassCard>

        <GlassCard
          className="xl:col-span-4"
          title={lang === 'en' ? 'Recipients reached per run' : 'المستلمون في كل تشغيل'}
        >
          <VBar
            data={runs.map((record) => ({
              label: `${
                runFields(record).template_id === 'daily-ops'
                  ? lang === 'en'
                    ? 'daily'
                    : 'يومي'
                  : lang === 'en'
                    ? 'month'
                    : 'شهري'
              } ${runFields(record).run_date.slice(5)}`,
              value: runFields(record).delivered_to,
              tone: runFields(record).delivered_to > 0 ? ('ok' as const) : ('crit' as const),
            }))}
            emptyHint={lang === 'en' ? 'No runs yet.' : 'لا تشغيلات بعد.'}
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

      <Toast toast={toast} />
    </div>
  );
}
