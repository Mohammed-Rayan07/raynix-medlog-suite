'use client';

// P2 — Invoice Matching.
//
// Two real entry points. "Parse & match" runs the agent's parseInvoice() and
// then matchInvoice() on one document and shows the three-way comparison it
// made — status, exact variance and line-level discrepancies come back from the
// matcher, never from this file. "Run full batch" is runInvoiceMatching(): it
// writes the Invoices / MatchResults / Exceptions tables, routes every exception
// to the AP queue and renders the markdown match report.
import clsx from 'clsx';
import {
  FileSpreadsheet,
  FileWarning,
  Layers,
  PlayCircle,
  RotateCcw,
  ScanSearch,
  UserRoundCheck,
} from 'lucide-react';
import { useCallback, useEffect, useMemo, useState, type ReactNode } from 'react';
import { Donut, VBar } from '../components/charts/Charts';
import { DocumentPane } from '../components/chrome/DocumentPane';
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
import { matchLabel, money } from '../lib/labels';
import { useCockpit } from '../lib/state';
import type { TabMeta } from '../lib/tabs';
import type { GoodsReceipt, PurchaseOrder, RunEnvelope, StoreRecord } from '../lib/types';
import { useAgentRun } from '../lib/useAgentRun';
import type {
  ExceptionFields,
  InvoiceDoc,
  InvoiceRunReport,
  MatchComputation,
  MatchResultFields,
  ParsedInvoice,
} from '../../agents/02-invoice-matching/types';

interface DocWire extends InvoiceDoc {
  /** Has canned parser output in MODE=mock (read from the agent's fixture). */
  llmFixture: boolean;
  /** False for cockpit-local documents: the inspector can open them, the batch never sees them. */
  inBatch: boolean;
  annotation?: { label: { en: string; ar: string }; note: { en: string; ar: string } };
}

interface Board {
  docs: DocWire[];
  pos: PurchaseOrder[];
  grns: GoodsReceipt[];
  invoices: StoreRecord[];
  matchResults: StoreRecord[];
  exceptions: StoreRecord[];
  config: {
    priceTolerancePct: number;
    qtyToleranceUnits: number;
    exceptionAssignee: string;
    currency: string;
  };
}

interface InspectResult {
  doc: InvoiceDoc;
  invoice: ParsedInvoice | null;
  match: MatchComputation | null;
  po: PurchaseOrder | null;
  grns: GoodsReceipt[];
  parseError: string | null;
}

interface RunResult {
  report: InvoiceRunReport;
  invoices: StoreRecord[];
  matchResults: StoreRecord[];
  exceptions: StoreRecord[];
}

const matchFields = (record: StoreRecord): MatchResultFields => record.fields as MatchResultFields;
const exceptionFields = (record: StoreRecord): ExceptionFields => record.fields as ExceptionFields;

export function P2Invoices({ tab }: { tab: TabMeta }): ReactNode {
  const { lang, pause } = useCockpit();
  const { run, busy, error, last } = useAgentRun();

  const [board, setBoard] = useState<Board | null>(null);
  const [docId, setDocId] = useState<string | null>(null);
  const [text, setText] = useState('');
  const [inspecting, setInspecting] = useState(false);
  const [inspection, setInspection] = useState<InspectResult | null>(null);
  const [batch, setBatch] = useState<InvoiceRunReport | null>(null);
  const [report, setReport] = useState<string | null>(null);

  const loadBoard = useCallback(async () => {
    const next = await api.get<Board>('/p2/board');
    setBoard(next);
    return next;
  }, []);

  useEffect(() => {
    void loadBoard().then((next) => {
      const first = next.docs[0];
      if (first !== undefined) {
        setDocId(first.id);
        setText(first.text);
      }
    });
  }, [loadBoard]);

  const selectedDoc = board?.docs.find((doc) => doc.id === docId) ?? null;
  const edited = selectedDoc !== null && selectedDoc.text.trim() !== text.trim();

  const selectDoc = (doc: DocWire): void => {
    setDocId(doc.id);
    setText(doc.text);
    setInspection(null);
  };

  const inspect = async (): Promise<void> => {
    setInspection(null);
    setInspecting(true);
    await pause(500);
    const envelope = await run(() =>
      api.post<RunEnvelope<InspectResult>>('/p2/inspect', {
        ...(docId !== null ? { docId } : {}),
        text,
      })
    );
    setInspecting(false);
    if (envelope === null) return;
    setInspection(envelope.result);
  };

  const runBatch = async (): Promise<void> => {
    const envelope = await run(() => api.post<RunEnvelope<RunResult>>('/p2/run', {}));
    if (envelope === null) return;
    setBatch(envelope.result.report);
    setReport(null);
    setBoard((current) =>
      current === null
        ? current
        : {
            ...current,
            invoices: envelope.result.invoices,
            matchResults: envelope.result.matchResults,
            exceptions: envelope.result.exceptions,
          }
    );
  };

  const reset = async (): Promise<void> => {
    const envelope = await run(() => api.post<RunEnvelope<{ reset: string[] }>>('/p2/reset', {}));
    if (envelope === null) return;
    setBatch(null);
    setReport(null);
    setInspection(null);
    await loadBoard();
  };

  const openReport = async (): Promise<void> => {
    if (batch === null || batch.reportPath === '') return;
    const artifact = await api.artifact(batch.reportPath);
    setReport(artifact.content);
  };

  // ── Derived views (all from the agent's own records) ────────────────────────
  const docs = board?.docs ?? [];
  const batchDocs = docs.filter((doc) => doc.inBatch);
  const results = board?.matchResults ?? [];
  const exceptions = board?.exceptions ?? [];
  const currency = board?.config.currency ?? 'SAR';

  const cleared = results.filter((record) => matchFields(record).match_status === 'clean');
  const atRisk = results.reduce((sum, record) => sum + matchFields(record).variance, 0);
  const ranTwice = results.length > batchDocs.length;

  const kpis: Kpi[] = [
    {
      label: lang === 'en' ? 'Documents in folder' : 'مستندات في المجلد',
      value: batchDocs.length,
      sub: lang === 'en' ? 'ingested each run' : 'تُقرأ في كل تشغيل',
    },
    { label: lang === 'en' ? 'Parsed invoices' : 'فواتير مُحلّلة', value: board?.invoices.length ?? 0 },
    {
      label: lang === 'en' ? 'Auto-cleared' : 'اعتُمدت آلياً',
      value: cleared.length,
      tone: 'ok',
    },
    {
      label: lang === 'en' ? 'In the human queue' : 'في قائمة المراجعة',
      value: exceptions.length,
      tone: exceptions.length > 0 ? 'warn' : 'neutral',
      sub: board?.config.exceptionAssignee ?? '—',
    },
    {
      label: lang === 'en' ? 'Value at risk' : 'قيمة معرضة للخطر',
      value: Math.round(atRisk * 100) / 100,
      unit: currency,
      tone: atRisk > 0 ? 'crit' : 'ok',
    },
    {
      label: lang === 'en' ? 'Tolerances' : 'حدود التسامح',
      value: `±${board?.config.priceTolerancePct ?? 1}% · +${board?.config.qtyToleranceUnits ?? 0}`,
      sub: lang === 'en' ? 'price · quantity (config)' : 'السعر · الكمية (إعداد)',
      tone: 'info',
    },
  ];

  const statusMix = useMemo(() => {
    const counts = new Map<string, number>();
    for (const record of results) {
      const status = matchFields(record).match_status;
      counts.set(status, (counts.get(status) ?? 0) + 1);
    }
    return [...counts.entries()].map(([status, value]) => ({
      label: matchLabel(status).text[lang],
      value,
      tone:
        status === 'clean'
          ? ('ok' as const)
          : status === 'price_var' || status === 'qty_var'
            ? ('warn' as const)
            : ('crit' as const),
    }));
  }, [results, lang]);

  const resultColumns: Column<StoreRecord>[] = [
    {
      key: 'invoice',
      header: lang === 'en' ? 'Invoice' : 'الفاتورة',
      mono: true,
      render: (row) => matchFields(row).invoice_id,
    },
    {
      key: 'status',
      header: lang === 'en' ? 'Match' : 'المطابقة',
      render: (row) => {
        const label = matchLabel(matchFields(row).match_status);
        return <Chip tone={label.tone}>{label.text[lang]}</Chip>;
      },
    },
    {
      key: 'variance',
      header: `${lang === 'en' ? 'Variance' : 'الفرق'} (${currency})`,
      align: 'end',
      mono: true,
      render: (row) => {
        const { variance } = matchFields(row);
        return (
          <span className={clsx(variance > 0 ? 'text-warn' : 'text-ok')}>{money(variance)}</span>
        );
      },
    },
    {
      key: 'discrepancies',
      header: lang === 'en' ? 'Findings (from the matcher)' : 'الملاحظات (من المطابق)',
      render: (row) => {
        const { discrepancies } = matchFields(row);
        if (discrepancies.length === 0) return <span className="text-muted">—</span>;
        return (
          <ul className="space-y-0.5">
            {discrepancies.map((line) => (
              <li key={line} className="text-[11px] leading-relaxed" dir="auto">
                {line}
              </li>
            ))}
          </ul>
        );
      },
    },
    {
      key: 'matched_at',
      header: lang === 'en' ? 'Matched' : 'وقت المطابقة',
      align: 'end',
      mono: true,
      render: (row) => matchFields(row).matched_at.slice(11, 16),
    },
  ];

  const exceptionColumns: Column<StoreRecord>[] = [
    {
      key: 'invoice',
      header: lang === 'en' ? 'Invoice' : 'الفاتورة',
      mono: true,
      render: (row) => exceptionFields(row).invoice_id,
    },
    {
      key: 'reason',
      header: lang === 'en' ? 'Reason written for the clerk' : 'السبب المكتوب للمراجع',
      render: (row) => (
        <span className="text-[11px] leading-relaxed" dir="auto">
          {exceptionFields(row).reason}
        </span>
      ),
    },
    {
      key: 'assigned',
      header: lang === 'en' ? 'Assigned to' : 'مُحال إلى',
      render: (row) => (
        <Chip tone="warn">
          <UserRoundCheck className="size-3" />
          {exceptionFields(row).assigned_to}
        </Chip>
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
            <Button size="sm" onClick={() => void runBatch()} busy={busy}>
              <PlayCircle className="size-3.5" />
              {lang === 'en'
                ? `Run full batch (${batchDocs.length} documents)`
                : `تشغيل الدفعة الكاملة (${batchDocs.length} مستندات)`}
            </Button>
          </>
        }
      />

      <KpiStrip items={kpis} />

      {error !== null && <div className="glass border-crit/40 px-4 py-3 text-xs text-crit">{error}</div>}

      {ranTwice && (
        <p className="text-[11px] text-warn">
          {lang === 'en'
            ? 'The batch has run more than once: P2 has no run-level dedupe, so its tables accumulate. Reset for a clean board.'
            : 'شُغّلت الدفعة أكثر من مرة: لا يوجد منع تكرار على مستوى التشغيل في P2، فتتراكم جداوله. اضغط تصفير لبداية نظيفة.'}
        </p>
      )}

      <div className="grid gap-4 xl:grid-cols-12">
        {/* Document inspector */}
        <GlassCard
          className="xl:col-span-6"
          title={
            <span className="flex items-center gap-2">
              <ScanSearch className="size-3.5 text-accent" />
              {lang === 'en' ? 'Document inspector' : 'فاحص المستندات'}
            </span>
          }
          subtitle={
            lang === 'en'
              ? 'One supplier document through the agent’s parser and matcher.'
              : 'مستند مورّد واحد يمر بمحلل الوكيل ومطابقه.'
          }
          actions={
            <Tooltip label={t(lang, 'noWriteTip')}>
              <Chip tone="neutral" className="cursor-help">
                {t(lang, 'noWrite')}
              </Chip>
            </Tooltip>
          }
        >
          <div className="space-y-3">
            <div>
              <SectionLabel>{lang === 'en' ? 'Invoice document' : 'مستند الفاتورة'}</SectionLabel>
              <div className="flex flex-wrap gap-1.5">
                {docs.map((doc) => {
                  const active = doc.id === docId;
                  return (
                    <button
                      key={doc.id}
                      type="button"
                      onClick={() => selectDoc(doc)}
                      className={clsx(
                        'flex items-center gap-1.5 rounded-xl border px-2.5 py-1.5 text-[11px] transition-all duration-150',
                        active
                          ? 'border-accent/50 bg-accent/12 text-accent'
                          : 'border-line bg-white/[0.02] text-ink-dim hover:border-accent/30 hover:text-ink'
                      )}
                    >
                      <span className="font-mono text-[10px] opacity-80" dir="ltr">
                        {doc.id}
                      </span>
                      {doc.annotation !== undefined && (
                        <span dir="auto">{doc.annotation.label[lang]}</span>
                      )}
                      {!doc.inBatch && (
                        <span
                          className="rounded bg-white/8 px-1 py-px text-[9px] text-muted"
                          title={
                            lang === 'en'
                              ? 'Cockpit document — the inspector can open it, the batch folder does not contain it.'
                              : 'مستند خاص بالقمرة — يفتحه الفاحص، ولا يوجد في مجلد الدفعة.'
                          }
                        >
                          {lang === 'en' ? 'inspector' : 'فحص'}
                        </span>
                      )}
                    </button>
                  );
                })}
              </div>
            </div>

            {selectedDoc?.annotation !== undefined && (
              <p className="text-[11px] leading-relaxed text-muted" dir="auto">
                {selectedDoc.annotation.note[lang]}
              </p>
            )}

            <DocumentPane
              source={
                edited
                  ? `${selectedDoc?.doc_url ?? 'pasted'} ${lang === 'en' ? '(edited)' : '(معدّل)'}`
                  : (selectedDoc?.doc_url ?? '')
              }
              text={text}
              onTextChange={setText}
              corrupt={selectedDoc !== null && !selectedDoc.llmFixture && !edited}
            />

            <div className="flex flex-wrap items-center gap-2">
              <LlmChip fixture={selectedDoc !== null && selectedDoc.llmFixture && !edited} />
              <Button className="ms-auto" onClick={() => void inspect()} busy={busy || inspecting}>
                <ScanSearch className="size-3.5" />
                {busy || inspecting
                  ? t(lang, 'running')
                  : lang === 'en'
                    ? 'Parse & match'
                    : 'تحليل ومطابقة'}
              </Button>
            </div>

            <RunMeta envelope={last} />
            <TraceDrawer envelope={last} />
          </div>
        </GlassCard>

        {/* Three-way comparison */}
        <GlassCard
          className="xl:col-span-6"
          title={
            <span className="flex items-center gap-2">
              <Layers className="size-3.5 text-accent" />
              {lang === 'en' ? 'Three-way match' : 'المطابقة الثلاثية'}
            </span>
          }
          subtitle={
            lang === 'en'
              ? 'Invoice vs purchase order vs goods receipt. Status, variance and findings are the matcher’s own output.'
              : 'الفاتورة مقابل أمر الشراء مقابل إشعار الاستلام. الحالة والفرق والملاحظات كلها مخرجات المطابق نفسه.'
          }
        >
          {inspecting ? (
            <EmptyState>{t(lang, 'analysing')}</EmptyState>
          ) : inspection === null ? (
            <EmptyState>
              {lang === 'en'
                ? 'Pick a document and press “Parse & match”.'
                : 'اختر مستنداً واضغط «تحليل ومطابقة».'}
            </EmptyState>
          ) : (
            <ThreeWayPanel inspection={inspection} currency={currency} />
          )}
        </GlassCard>
      </div>

      {batch !== null && (
        <GlassCard
          title={
            <span className="flex items-center gap-2">
              <FileSpreadsheet className="size-3.5 text-accent" />
              {lang === 'en' ? 'Batch run' : 'تشغيل الدفعة'}
            </span>
          }
          subtitle={
            lang === 'en'
              ? 'runInvoiceMatching() over the whole document folder.'
              : 'runInvoiceMatching() على كامل مجلد المستندات.'
          }
          actions={
            batch.reportPath === '' ? undefined : (
              <Button size="sm" variant="ghost" onClick={() => void openReport()}>
                {lang === 'en' ? 'Match report' : 'تقرير المطابقة'}
              </Button>
            )
          }
        >
          <div className="grid gap-2 sm:grid-cols-4">
            {[
              { label: lang === 'en' ? 'Ingested' : 'مقروءة', value: batch.ingested, tone: 'neutral' },
              { label: lang === 'en' ? 'Parsed' : 'مُحلّلة', value: batch.parsed, tone: 'info' },
              { label: lang === 'en' ? 'Auto-cleared' : 'اعتُمدت آلياً', value: batch.autoCleared, tone: 'ok' },
              { label: lang === 'en' ? 'Exceptions' : 'استثناءات', value: batch.exceptions, tone: 'warn' },
            ].map((item) => (
              <div key={item.label} className="rounded-xl border border-line bg-white/[0.02] px-3 py-2">
                <div className="text-[11px] text-muted">{item.label}</div>
                <div
                  dir="ltr"
                  className={clsx(
                    'num mt-0.5 text-start text-xl font-semibold',
                    item.tone === 'ok' ? 'text-ok' : item.tone === 'warn' ? 'text-warn' : 'text-ink'
                  )}
                >
                  {item.value}
                </div>
              </div>
            ))}
          </div>

          <div className="mt-3 flex flex-wrap gap-1.5">
            {batch.results.map((result) => {
              const label = matchLabel(result.status);
              return (
                <Chip key={result.invoiceId} tone={label.tone}>
                  <span className="font-mono" dir="ltr">
                    {result.invoiceId}
                  </span>
                  · {label.text[lang]}
                  {result.variance > 0 && (
                    <span className="num" dir="ltr">
                      · {money(result.variance)} {currency}
                    </span>
                  )}
                </Chip>
              );
            })}
          </div>

          {report !== null && (
            <div className="mt-3">
              <SectionLabel>data/invoice-match-report.md</SectionLabel>
              <pre
                className="scroll-slim max-h-72 overflow-auto rounded-xl border border-line bg-black/30 px-3 py-2.5 font-mono text-[10.5px] leading-relaxed text-ink-dim"
                dir="ltr"
              >
                {report}
              </pre>
            </div>
          )}
        </GlassCard>
      )}

      <div className="grid gap-4 xl:grid-cols-12">
        <GlassCard
          className="xl:col-span-7"
          title={lang === 'en' ? 'Match results' : 'نتائج المطابقة'}
          subtitle={
            lang === 'en'
              ? 'The MatchResults table, exactly as the agent wrote it.'
              : 'جدول نتائج المطابقة كما كتبه الوكيل تماماً.'
          }
        >
          <DataTable
            rows={results}
            columns={resultColumns}
            rowKey={(row) => row.id}
            highlight={(row) => matchFields(row).match_status !== 'clean'}
            emptyHint={
              lang === 'en'
                ? 'No match results yet — run the batch.'
                : 'لا نتائج مطابقة بعد — شغّل الدفعة.'
            }
          />
        </GlassCard>

        <div className="space-y-4 xl:col-span-5">
          <GlassCard title={lang === 'en' ? 'Status mix' : 'توزيع الحالات'}>
            <Donut
              data={statusMix}
              centerValue={String(results.length)}
              centerLabel={lang === 'en' ? 'invoices' : 'فواتير'}
              emptyHint={lang === 'en' ? 'No matches yet.' : 'لا مطابقات بعد.'}
            />
          </GlassCard>
          <GlassCard
            title={`${lang === 'en' ? 'Variance per invoice' : 'الفرق لكل فاتورة'} (${currency})`}
          >
            <VBar
              data={results.map((record) => ({
                label: matchFields(record).invoice_id.replace('INV-', ''),
                value: matchFields(record).variance,
                tone: matchFields(record).variance > 0 ? ('warn' as const) : ('ok' as const),
              }))}
              unit={currency}
              emptyHint={lang === 'en' ? 'No matches yet.' : 'لا مطابقات بعد.'}
            />
          </GlassCard>
        </div>
      </div>

      <GlassCard
        title={
          <span className="flex items-center gap-2">
            <FileWarning className="size-3.5 text-warn" />
            {lang === 'en' ? 'Human exception queue' : 'قائمة الاستثناءات البشرية'}
          </span>
        }
        subtitle={
          lang === 'en'
            ? 'Nothing here is decided by the agent — each row waits for a clerk. Reasons are drafted by Claude from the matcher’s findings, with a deterministic fallback.'
            : 'لا شيء هنا يقرره الوكيل — كل سجل ينتظر مراجعاً بشرياً. الأسباب يصوغها Claude من ملاحظات المطابق، مع نص بديل محدد عند تعذر ذلك.'
        }
      >
        <DataTable
          rows={exceptions}
          columns={exceptionColumns}
          rowKey={(row) => row.id}
          emptyHint={
            lang === 'en' ? 'The queue is empty.' : 'قائمة الاستثناءات فارغة.'
          }
        />
      </GlassCard>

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

/** The comparison the matcher made: three source documents, then its verdict. */
function ThreeWayPanel({
  inspection,
  currency,
}: {
  inspection: InspectResult;
  currency: string;
}): ReactNode {
  const { lang } = useCockpit();
  const { invoice, match, po, grns, parseError } = inspection;

  if (parseError !== null || invoice === null || match === null) {
    return (
      <div className="space-y-3">
        <div className="rounded-xl border border-crit/30 bg-crit/[0.07] p-3">
          <Chip tone="crit">
            <FileWarning className="size-3" />
            {lang === 'en' ? 'the parser refused this document' : 'رفض المحلل هذا المستند'}
          </Chip>
          <p className="mt-2 font-mono text-[10.5px] leading-relaxed break-all text-crit/90" dir="ltr">
            {parseError ?? 'unparseable document'}
          </p>
        </div>
        <p className="text-[11px] leading-relaxed text-muted" dir="auto">
          {lang === 'en'
            ? 'In a batch run this document is logged as invoice_parse_failed, routed to the review queue with a "manual entry required" reason, and the run continues with the next document — one bad scan never stops the batch.'
            : 'في التشغيل الدفعي يُسجّل هذا المستند كـ invoice_parse_failed، ويُحال لقائمة المراجعة بسبب «يتطلب إدخالاً يدوياً»، ويستمر التشغيل بالمستند التالي — مسح تالف واحد لا يوقف الدفعة أبداً.'}
        </p>
      </div>
    );
  }

  const receivedBySku = new Map<string, number>();
  for (const grn of grns) {
    for (const item of grn.received_items) {
      receivedBySku.set(item.sku, (receivedBySku.get(item.sku) ?? 0) + item.qty);
    }
  }
  const label = matchLabel(match.status);

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-2">
          <Chip tone={label.tone}>{label.text[lang]}</Chip>
          <span className="font-mono text-[11px] text-muted" dir="ltr">
            {invoice.id} · {invoice.po_ref}
          </span>
        </div>
        <div className="text-end">
          <div className="text-[10px] tracking-wide text-muted uppercase">
            {lang === 'en' ? 'variance' : 'الفرق'}
          </div>
          <div
            dir="ltr"
            className={clsx(
              'num text-xl leading-none font-semibold',
              match.variance > 0 ? 'text-warn' : 'text-ok'
            )}
          >
            {money(match.variance)} <span className="text-xs font-medium text-muted">{currency}</span>
          </div>
        </div>
      </div>

      <div className="text-[11px] text-muted" dir="auto">
        {invoice.supplier} · {lang === 'en' ? 'invoice total' : 'إجمالي الفاتورة'}{' '}
        <span className="num" dir="ltr">
          {money(invoice.total)} {invoice.currency}
        </span>
      </div>

      <div className="scroll-slim overflow-auto rounded-xl border border-line">
        <table className="w-full border-collapse text-xs">
          <thead className="bg-white/[0.03]">
            <tr>
              {[
                lang === 'en' ? 'SKU' : 'الرمز',
                lang === 'en' ? 'Invoice' : 'الفاتورة',
                lang === 'en' ? 'Purchase order' : 'أمر الشراء',
                lang === 'en' ? 'Received (GRN)' : 'المستلم (إشعار)',
              ].map((header) => (
                <th
                  key={header}
                  className="border-b border-line px-2.5 py-2 text-start text-[10px] font-semibold tracking-[0.07em] text-muted uppercase"
                >
                  {header}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {invoice.line_items.map((line) => {
              const poLine = po?.line_items.find((item) => item.sku === line.sku) ?? null;
              const received = receivedBySku.get(line.sku);
              return (
                <tr key={line.sku} className="border-b border-line/60 last:border-0">
                  <td className="px-2.5 py-2 align-top">
                    <span className="num font-mono text-[11px] text-ink" dir="ltr">
                      {line.sku}
                    </span>
                    <div className="mt-0.5 text-[10px] text-muted" dir="auto">
                      {line.desc}
                    </div>
                  </td>
                  <td className="num px-2.5 py-2 align-top text-ink-dim" dir="ltr">
                    {line.qty} × {money(line.unit_price)}
                    <div className="text-[10px] text-muted">= {money(line.line_total)}</div>
                  </td>
                  <td className="num px-2.5 py-2 align-top text-ink-dim" dir="ltr">
                    {poLine === null ? (
                      <span className="text-crit">
                        {lang === 'en' ? 'not on the PO' : 'ليس على أمر الشراء'}
                      </span>
                    ) : (
                      <>
                        {poLine.qty} × {money(poLine.unit_price)}
                        <div className="text-[10px] text-muted">= {money(poLine.line_total)}</div>
                      </>
                    )}
                  </td>
                  <td className="num px-2.5 py-2 align-top text-ink-dim" dir="ltr">
                    {received === undefined ? (
                      <span className="text-crit">{lang === 'en' ? 'none' : 'لا شيء'}</span>
                    ) : (
                      received
                    )}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>

      <div>
        <SectionLabel>
          {lang === 'en' ? 'Findings from the matcher' : 'ملاحظات المطابق'}
        </SectionLabel>
        {match.discrepancies.length === 0 ? (
          <p className="text-[11px] text-ok" dir="auto">
            {lang === 'en'
              ? 'No discrepancy within tolerance — the invoice is cleared for payment without a human.'
              : 'لا فروق خارج حدود التسامح — الفاتورة معتمدة للدفع دون تدخل بشري.'}
          </p>
        ) : (
          <ul className="space-y-1">
            {match.discrepancies.map((line) => (
              <li
                key={line}
                className="rounded-lg border border-warn/25 bg-warn/[0.06] px-2.5 py-1.5 text-[11px] leading-relaxed text-ink-dim"
                dir="auto"
              >
                {line}
              </li>
            ))}
          </ul>
        )}
      </div>

      <p className="text-[10px] leading-relaxed text-muted" dir="auto">
        {lang === 'en'
          ? 'The PO and GRN columns are the ERP records the matcher read; the status, the variance and every finding above are its own output. Nothing on this panel is written to the store — use “Run full batch” for that.'
          : 'عمودا أمر الشراء وإشعار الاستلام هما سجلا النظام الذي قرأه المطابق؛ أما الحالة والفرق وكل ملاحظة أعلاه فهي مخرجاته. لا شيء في هذه اللوحة يُكتب في المخزن — استخدم «تشغيل الدفعة الكاملة» لذلك.'}
      </p>
    </div>
  );
}
