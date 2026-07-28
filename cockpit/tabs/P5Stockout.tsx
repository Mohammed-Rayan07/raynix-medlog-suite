'use client';

// P5 — Stock-Out Early-Warning.
//
// This agent uses no LLM at all: days of cover, the predicted stock-out date
// and the severity tier are arithmetic over the ERP feed. Every number here is
// computeAssessment()'s own output, the alerts come from its deduping
// raiseAlerts(), and the "what if usage changes?" panel is the same pure
// function run against an overridden consumption rate.
import clsx from 'clsx';
import {
  BellRing,
  CalendarX2,
  FlaskConical,
  HelpCircle,
  PlayCircle,
  RotateCcw,
  TrendingUp,
} from 'lucide-react';
import { useCallback, useEffect, useState, type ReactNode } from 'react';
import { CHART_COLORS, Donut, MeterRow, VBar, type ChartTone } from '../components/charts/Charts';
import { EmailCard, type EmailMessage } from '../components/chrome/EmailCard';
import { WhatsAppPane, type ChatMessage } from '../components/chrome/WhatsAppPane';
import { DataTable, type Column } from '../components/ui/DataTable';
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
  AlertFields,
  AssessedItem,
  StockCheckReport,
} from '../../agents/05-stockout-warning/types';

interface ConsumptionRate {
  sku: string;
  avg_daily_use: number;
  updated_at: string;
}

interface ConsumptionScenario {
  id: string;
  sku: string;
  avgDailyUse: number;
  label: { en: string; ar: string };
  note: { en: string; ar: string };
}

interface Board {
  inventory: { sku: string; desc: string; on_hand: number; reorder_point: number; is_critical: boolean }[];
  consumption: ConsumptionRate[];
  assessed: AssessedItem[];
  alerts: StoreRecord[];
  scenarios: ConsumptionScenario[];
  config: {
    thresholds: {
      redDays: number;
      amberDays: number;
      criticalRedDays: number;
      criticalAmberDays: number;
    };
    procurement: { whatsapp: string; email: string };
  };
}

interface WhatIfResult {
  sku: string;
  avgDailyUse: number;
  baseline: AssessedItem[];
  assessed: AssessedItem[];
  raised: boolean;
  alertsRaised: number;
  alerts: StoreRecord[];
}

const alertFields = (record: StoreRecord): AlertFields => record.fields as AlertFields;

const SEVERITY_LABEL: Record<string, { en: string; ar: string }> = {
  red: { en: 'red — act now', ar: 'أحمر — تحرك الآن' },
  amber: { en: 'amber — order soon', ar: 'برتقالي — اطلب قريباً' },
  ok: { en: 'ok', ar: 'سليم' },
  unknown: { en: 'data gap — needs a human', ar: 'نقص بيانات — يحتاج موظفاً' },
};

const SEVERITY_TONE: Record<string, ChartTone> = {
  red: 'crit',
  amber: 'warn',
  ok: 'ok',
  unknown: 'violet',
};

export function P5Stockout({ tab }: { tab: TabMeta }): ReactNode {
  const { lang, clock } = useCockpit();
  const { run, busy, error, last } = useAgentRun();

  const [board, setBoard] = useState<Board | null>(null);
  const [check, setCheck] = useState<StockCheckReport | null>(null);
  const [whatIf, setWhatIf] = useState<WhatIfResult | null>(null);
  const [sent, setSent] = useState<OutboundMessage[]>([]);
  const [report, setReport] = useState<string | null>(null);

  const [sku, setSku] = useState('SKU-ALC-70');
  const [rate, setRate] = useState('120');
  const [scenarioId, setScenarioId] = useState<string | null>('swab-spike');

  const loadBoard = useCallback(async () => {
    setBoard(await api.get<Board>(`/p5/board?now=${encodeURIComponent(clock)}`));
  }, [clock]);

  // The assessment depends on "now" (the stock-out date is now + cover).
  useEffect(() => {
    void loadBoard();
  }, [loadBoard]);

  const runCheck = async (): Promise<void> => {
    const envelope = await run(() =>
      api.post<RunEnvelope<{ report: StockCheckReport; alerts: StoreRecord[] }>>('/p5/check', {
        now: clock,
      })
    );
    if (envelope === null) return;
    setCheck(envelope.result.report);
    setWhatIf(null);
    setReport(null);
    setSent(envelope.outbound);
    setBoard((current) => (current === null ? current : { ...current, alerts: envelope.result.alerts }));
  };

  const runWhatIf = async (raise: boolean): Promise<void> => {
    const avgDailyUse = Number(rate);
    if (!Number.isFinite(avgDailyUse) || avgDailyUse < 0) return;
    const envelope = await run(() =>
      api.post<RunEnvelope<WhatIfResult>>('/p5/whatif', { sku, avgDailyUse, raise, now: clock })
    );
    if (envelope === null) return;
    setWhatIf(envelope.result);
    if (raise) setSent(envelope.outbound);
    setBoard((current) => (current === null ? current : { ...current, alerts: envelope.result.alerts }));
  };

  const acknowledge = async (alertId: string): Promise<void> => {
    const envelope = await run(() =>
      api.post<RunEnvelope<{ alerts: StoreRecord[] }>>('/p5/ack', { alertId })
    );
    if (envelope === null) return;
    setBoard((current) => (current === null ? current : { ...current, alerts: envelope.result.alerts }));
  };

  const reset = async (): Promise<void> => {
    const envelope = await run(() => api.post<RunEnvelope<{ reset: string[] }>>('/p5/reset', {}));
    if (envelope === null) return;
    setCheck(null);
    setWhatIf(null);
    setSent([]);
    setReport(null);
    await loadBoard();
  };

  const openReport = async (): Promise<void> => {
    if (check === null || check.reportPath === '') return;
    const artifact = await api.artifact(check.reportPath);
    setReport(artifact.content);
  };

  // ── Derived views ──────────────────────────────────────────────────────────
  // The what-if view replaces the board's assessment only while it is open.
  const assessed = whatIf?.assessed ?? check?.assessed ?? board?.assessed ?? [];
  const alerts = board?.alerts ?? [];
  const bySeverity = (severity: string): number =>
    assessed.filter((item) => item.severity === severity).length;
  const maxCover = Math.max(1, ...assessed.map((item) => item.days_of_cover ?? 0));
  const thresholds = board?.config.thresholds;
  const currentRate = board?.consumption.find((item) => item.sku === sku)?.avg_daily_use ?? 0;
  const whatIfItem = whatIf === null ? null : whatIf.assessed.find((item) => item.sku === whatIf.sku) ?? null;
  const whatIfBase = whatIf === null ? null : whatIf.baseline.find((item) => item.sku === whatIf.sku) ?? null;

  const kpis: Kpi[] = [
    { label: lang === 'en' ? 'SKUs assessed' : 'أصناف مُقيّمة', value: assessed.length },
    { label: lang === 'en' ? 'Red' : 'أحمر', value: bySeverity('red'), tone: 'crit' },
    { label: lang === 'en' ? 'Amber' : 'برتقالي', value: bySeverity('amber'), tone: 'warn' },
    {
      label: lang === 'en' ? 'Data gaps' : 'نقص بيانات',
      value: bySeverity('unknown'),
      sub: lang === 'en' ? 'cannot be predicted' : 'لا يمكن التنبؤ بها',
      tone: bySeverity('unknown') > 0 ? 'warn' : 'neutral',
    },
    {
      label: lang === 'en' ? 'Open alerts' : 'إنذارات مفتوحة',
      value: alerts.filter((record) => !alertFields(record).acknowledged).length,
      tone: 'info',
    },
    {
      label: lang === 'en' ? 'Acknowledged' : 'تم الإقرار',
      value: alerts.filter((record) => alertFields(record).acknowledged).length,
      tone: 'ok',
    },
  ];

  const alertColumns: Column<StoreRecord>[] = [
    {
      key: 'sku',
      header: 'SKU',
      mono: true,
      render: (row) => alertFields(row).sku,
    },
    {
      key: 'desc',
      header: lang === 'en' ? 'Item' : 'الصنف',
      render: (row) => <span dir="auto">{alertFields(row).desc}</span>,
    },
    {
      key: 'severity',
      header: lang === 'en' ? 'Tier' : 'المستوى',
      render: (row) => {
        const { severity } = alertFields(row);
        return (
          <Chip tone={statusTone(severity)}>
            {(SEVERITY_LABEL[severity] ?? { en: severity, ar: severity })[lang]}
          </Chip>
        );
      },
    },
    {
      key: 'cover',
      header: lang === 'en' ? 'Days of cover' : 'أيام التغطية',
      align: 'end',
      mono: true,
      render: (row) => alertFields(row).days_of_cover,
    },
    {
      key: 'stockout',
      header: lang === 'en' ? 'Predicted stock-out' : 'النفاد المتوقع',
      align: 'end',
      mono: true,
      render: (row) => alertFields(row).stockout_date,
    },
    {
      key: 'ack',
      header: '',
      align: 'end',
      render: (row) =>
        alertFields(row).acknowledged ? (
          <Chip tone="ok">{lang === 'en' ? 'acknowledged' : 'تم الإقرار'}</Chip>
        ) : (
          <Button size="sm" variant="ghost" busy={busy} onClick={() => void acknowledge(row.id)}>
            {lang === 'en' ? 'Acknowledge' : 'إقرار'}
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
            <Button size="sm" onClick={() => void runCheck()} busy={busy}>
              <PlayCircle className="size-3.5" />
              {lang === 'en' ? 'Run stock check' : 'تشغيل فحص المخزون'}
            </Button>
          </>
        }
      />

      <KpiStrip items={kpis} />

      {error !== null && <div className="glass border-crit/40 px-4 py-3 text-xs text-crit">{error}</div>}

      <div className="grid gap-4 xl:grid-cols-12">
        {/* Days of cover */}
        <GlassCard
          className="xl:col-span-7"
          title={
            <span className="flex items-center gap-2">
              <CalendarX2 className="size-3.5 text-accent" />
              {lang === 'en' ? 'Days of cover' : 'أيام التغطية'}
            </span>
          }
          subtitle={
            thresholds === undefined
              ? undefined
              : lang === 'en'
                ? `Red ≤ ${thresholds.redDays}d (critical items ${thresholds.criticalRedDays}d), amber ≤ ${thresholds.amberDays}d (critical ${thresholds.criticalAmberDays}d) — all config, no LLM anywhere in this agent.`
                : `أحمر ≤ ${thresholds.redDays} يوم (الأصناف الحرجة ${thresholds.criticalRedDays})، برتقالي ≤ ${thresholds.amberDays} يوم (الحرجة ${thresholds.criticalAmberDays}) — كلها إعدادات، ولا نموذج لغوي في هذا الوكيل إطلاقاً.`
          }
          actions={
            whatIf === null ? (
              <RunMeta envelope={last} />
            ) : (
              <Chip tone="info">
                <FlaskConical className="size-3" />
                {lang === 'en' ? 'what-if view' : 'عرض افتراضي'}
              </Chip>
            )
          }
        >
          {assessed.length === 0 ? (
            <EmptyState>{lang === 'en' ? 'No assessment yet.' : 'لا تقييم بعد.'}</EmptyState>
          ) : (
            <div className="space-y-0.5">
              {[...assessed]
                .sort((a, b) => (a.days_of_cover ?? 1e9) - (b.days_of_cover ?? 1e9))
                .map((item) => {
                  const label = SEVERITY_LABEL[item.severity] ?? { en: item.severity, ar: item.severity };
                  if (item.days_of_cover === null) {
                    return (
                      <div
                        key={item.sku}
                        className="my-1 rounded-xl border border-warn/25 bg-warn/[0.06] px-3 py-2"
                      >
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <span className="text-xs text-ink" dir="auto">
                            {item.desc}
                            <span className="ms-1.5 font-mono text-[10px] text-muted" dir="ltr">
                              {item.sku}
                            </span>
                          </span>
                          <Chip tone="warn">
                            <HelpCircle className="size-3" />
                            {label[lang]}
                          </Chip>
                        </div>
                        <p className="mt-1 text-[10.5px] leading-relaxed text-muted" dir="auto">
                          {lang === 'en'
                            ? `${item.on_hand} on hand, but the consumption feed reports no usable daily rate — the agent will not invent one, so this SKU is surfaced for a human instead of being silently skipped.`
                            : `${item.on_hand} في المخزن، لكن تغذية الاستهلاك لا تعطي معدلاً يومياً صالحاً — لن يختلق الوكيل رقماً، فيُعرض الصنف على موظف بدلاً من تجاهله بصمت.`}
                        </p>
                      </div>
                    );
                  }
                  return (
                    <MeterRow
                      key={item.sku}
                      label={`${item.desc} · ${item.sku}`}
                      value={item.days_of_cover}
                      max={maxCover}
                      tone={SEVERITY_TONE[item.severity] ?? 'accent'}
                      valueLabel={
                        lang === 'en' ? `${item.days_of_cover} days` : `${item.days_of_cover} يوم`
                      }
                      sub={
                        lang === 'en'
                          ? `${label.en} · ${item.on_hand} on hand at ~${item.avg_daily_use}/day · out ~${item.stockout_date ?? '—'}${item.below_reorder ? ' · below reorder point' : ''}${item.is_critical ? ' · critical item' : ''}`
                          : `${label.ar} · ${item.on_hand} بالمخزن بمعدل ~${item.avg_daily_use}/يوم · النفاد ~${item.stockout_date ?? '—'}${item.below_reorder ? ' · تحت نقطة إعادة الطلب' : ''}${item.is_critical ? ' · صنف حرج' : ''}`
                      }
                    />
                  );
                })}
            </div>
          )}

          {check !== null && (
            <div className="mt-3 flex flex-wrap items-center gap-2 border-t border-line pt-3">
              <Chip tone={check.alertsRaised > 0 ? 'info' : 'neutral'}>
                {lang === 'en'
                  ? `${check.alertsRaised} new alert(s) raised`
                  : `${check.alertsRaised} إنذار جديد`}
              </Chip>
              <Chip tone={check.dataGaps > 0 ? 'warn' : 'neutral'}>
                {lang === 'en' ? `${check.dataGaps} data gap(s)` : `${check.dataGaps} نقص بيانات`}
              </Chip>
              {check.reportPath !== '' && (
                <Button size="sm" variant="ghost" onClick={() => void openReport()}>
                  {lang === 'en' ? 'Stock report' : 'تقرير المخزون'}
                </Button>
              )}
            </div>
          )}

          {report !== null && (
            <div className="mt-3">
              <SectionLabel>data/stockout-report.md</SectionLabel>
              <pre
                className="scroll-slim max-h-64 overflow-auto rounded-xl border border-line bg-black/30 px-3 py-2.5 font-mono text-[10.5px] leading-relaxed text-ink-dim"
                dir="ltr"
              >
                {report}
              </pre>
            </div>
          )}

          <TraceDrawer envelope={last} />
        </GlassCard>

        <div className="space-y-4 xl:col-span-5">
          {/* What-if */}
          <GlassCard
            title={
              <span className="flex items-center gap-2">
                <TrendingUp className="size-3.5 text-accent" />
                {lang === 'en' ? 'What if consumption changes?' : 'ماذا لو تغيّر الاستهلاك؟'}
              </span>
            }
            subtitle={
              lang === 'en'
                ? 'Override one SKU’s daily rate and re-run the agent’s own assessment. Raising alerts goes through its deduping path, so only a genuine escalation creates one.'
                : 'غيّر المعدل اليومي لصنف واحد وأعد تشغيل تقييم الوكيل نفسه. رفع الإنذارات يمر بمسار منع التكرار، فلا يُنشأ إنذار إلا عند تصعيد حقيقي.'
            }
          >
            <div className="space-y-3">
              <div>
                <SectionLabel>{lang === 'en' ? 'Scenario' : 'السيناريو'}</SectionLabel>
                <div className="flex flex-wrap gap-1.5">
                  {(board?.scenarios ?? []).map((scenario) => {
                    const active = scenario.id === scenarioId;
                    return (
                      <button
                        key={scenario.id}
                        type="button"
                        onClick={() => {
                          setScenarioId(scenario.id);
                          setSku(scenario.sku);
                          setRate(String(scenario.avgDailyUse));
                          setWhatIf(null);
                        }}
                        className={clsx(
                          'rounded-xl border px-2.5 py-1.5 text-[11px] transition-all duration-150',
                          active
                            ? 'border-accent/50 bg-accent/12 text-accent'
                            : 'border-line bg-white/[0.02] text-ink-dim hover:border-accent/30 hover:text-ink'
                        )}
                      >
                        {scenario.label[lang]}
                      </button>
                    );
                  })}
                </div>
                {scenarioId !== null && (
                  <p className="mt-2 text-[11px] leading-relaxed text-muted" dir="auto">
                    {board?.scenarios.find((item) => item.id === scenarioId)?.note[lang]}
                  </p>
                )}
              </div>

              <div className="flex flex-wrap items-end gap-2">
                <label className="flex-1">
                  <span className="mb-1 block text-[10px] tracking-wide text-muted uppercase">SKU</span>
                  <select
                    value={sku}
                    onChange={(event) => {
                      setSku(event.target.value);
                      const next = board?.consumption.find((item) => item.sku === event.target.value);
                      if (next !== undefined) setRate(String(next.avg_daily_use));
                      setScenarioId(null);
                      setWhatIf(null);
                    }}
                    className="w-full cursor-pointer rounded-xl border border-line bg-white/[0.03] px-2.5 py-2 text-[11px] text-ink-dim outline-none"
                    dir="ltr"
                  >
                    {(board?.inventory ?? []).map((item) => (
                      <option key={item.sku} value={item.sku} className="bg-panel text-ink">
                        {item.sku} — {item.desc}
                      </option>
                    ))}
                  </select>
                </label>
                <label className="w-32">
                  <span className="mb-1 block text-[10px] tracking-wide text-muted uppercase">
                    {lang === 'en' ? 'Units / day' : 'وحدة / يوم'}
                  </span>
                  <input
                    value={rate}
                    onChange={(event) => {
                      setRate(event.target.value);
                      setScenarioId(null);
                    }}
                    inputMode="decimal"
                    dir="ltr"
                    className="num w-full rounded-xl border border-line bg-white/[0.03] px-2.5 py-2 text-[13px] text-ink outline-none focus:border-accent/45"
                  />
                </label>
              </div>

              <p className="text-[10.5px] text-muted">
                {lang === 'en'
                  ? `The ERP feed currently reports ${currentRate}/day for this SKU.`
                  : `تغذية النظام تسجل حالياً ${currentRate}/يوم لهذا الصنف.`}
              </p>

              <div className="flex flex-wrap items-center gap-2">
                <Button variant="ghost" onClick={() => void runWhatIf(false)} busy={busy}>
                  {lang === 'en' ? 'Recompute' : 'إعادة الحساب'}
                </Button>
                <Button onClick={() => void runWhatIf(true)} busy={busy}>
                  <BellRing className="size-3.5" />
                  {lang === 'en' ? 'Recompute & alert' : 'إعادة الحساب والإنذار'}
                </Button>
                {whatIf !== null && (
                  <Button size="sm" variant="ghost" onClick={() => setWhatIf(null)}>
                    {t(lang, 'clear')}
                  </Button>
                )}
              </div>

              {whatIfItem !== null && whatIfBase !== null && (
                <div className="rounded-xl border border-line bg-white/[0.02] p-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="font-mono text-[11px] text-ink-dim" dir="ltr">
                      {whatIfItem.sku}
                    </span>
                    <span className="flex items-center gap-1.5">
                      <Chip tone={statusTone(whatIfBase.severity)}>
                        {(SEVERITY_LABEL[whatIfBase.severity] ?? { en: '', ar: '' })[lang]}
                      </Chip>
                      <span className="text-muted">→</span>
                      <Chip tone={statusTone(whatIfItem.severity)}>
                        {(SEVERITY_LABEL[whatIfItem.severity] ?? { en: '', ar: '' })[lang]}
                      </Chip>
                    </span>
                  </div>
                  <div className="num mt-2 flex items-baseline gap-2 text-ink" dir="ltr">
                    <span className="text-muted line-through">{whatIfBase.days_of_cover ?? '—'}</span>
                    <span
                      className="text-2xl font-semibold"
                      style={{ color: CHART_COLORS[SEVERITY_TONE[whatIfItem.severity] ?? 'accent'] }}
                    >
                      {whatIfItem.days_of_cover ?? '—'}
                    </span>
                    <span className="text-[11px] text-muted">
                      {lang === 'en' ? 'days of cover' : 'أيام تغطية'}
                    </span>
                  </div>
                  <p className="mt-1 text-[11px] text-muted" dir="auto">
                    {lang === 'en'
                      ? `Predicted stock-out ${whatIfItem.stockout_date ?? '—'}.`
                      : `النفاد المتوقع ${whatIfItem.stockout_date ?? '—'}.`}
                    {whatIf?.raised === true && (
                      <span className={clsx('ms-1', whatIf.alertsRaised > 0 ? 'text-warn' : 'text-ok')}>
                        {whatIf.alertsRaised > 0
                          ? lang === 'en'
                            ? `${whatIf.alertsRaised} new alert raised.`
                            : `تم رفع ${whatIf.alertsRaised} إنذار جديد.`
                          : lang === 'en'
                            ? 'No new alert — an equal-or-worse one is already open (dedupe).'
                            : 'لا إنذار جديد — يوجد إنذار مماثل أو أشد مفتوح (منع تكرار).'}
                      </span>
                    )}
                  </p>
                </div>
              )}
            </div>
          </GlassCard>

          {/* Procurement notifications */}
          <GlassCard
            title={lang === 'en' ? 'Procurement notified' : 'إبلاغ المشتريات'}
            subtitle={
              lang === 'en'
                ? 'One message per alert plus a digest, on both channels.'
                : 'رسالة لكل إنذار مع ملخص، على كلتا القناتين.'
            }
          >
            {sent.length === 0 ? (
              <EmptyState>
                {lang === 'en' ? 'Nothing sent yet — run the stock check.' : 'لم يُرسل شيء — شغّل فحص المخزون.'}
              </EmptyState>
            ) : (
              <div className="space-y-3">
                <WhatsAppPane
                  contactName={lang === 'en' ? 'Procurement' : 'المشتريات'}
                  contactHandle={board?.config.procurement.whatsapp ?? ''}
                  height="h-56"
                  messages={sent
                    .filter((message) => message.channel === 'whatsapp')
                    .map<ChatMessage>((message) => ({
                      id: message.id,
                      direction: 'out',
                      body: message.body,
                      at: message.at,
                      status: 'read',
                    }))}
                />
                {(() => {
                  const digest = [...sent]
                    .reverse()
                    .find(
                      (message) =>
                        message.channel === 'email' && message.body.startsWith('Stock-out early-warning digest')
                    );
                  if (digest === undefined) return null;
                  const mail: EmailMessage = {
                    id: digest.id,
                    direction: 'out',
                    from: 'stock-agent@raynix-mock.example',
                    to: digest.to,
                    subject: digest.subject ?? '(no subject)',
                    body: digest.body,
                    at: digest.at,
                    sent: true,
                  };
                  return <EmailCard message={mail} />;
                })()}
              </div>
            )}
          </GlassCard>
        </div>
      </div>

      <GlassCard
        title={
          <span className="flex items-center gap-2">
            <BellRing className="size-3.5 text-warn" />
            {lang === 'en' ? 'Alerts' : 'الإنذارات'}
          </span>
        }
        subtitle={
          lang === 'en'
            ? 'The Alerts table. A SKU with an equal-or-worse open alert is never re-alerted; a worsening SKU escalates.'
            : 'جدول الإنذارات. الصنف الذي له إنذار مماثل أو أشد مفتوح لا يُنذَر مجدداً؛ والصنف المتدهور يُصعَّد.'
        }
      >
        <DataTable
          rows={alerts}
          columns={alertColumns}
          rowKey={(row) => row.id}
          highlight={(row) => alertFields(row).severity === 'red' && !alertFields(row).acknowledged}
          emptyHint={lang === 'en' ? 'No alerts raised yet.' : 'لا إنذارات بعد.'}
        />
      </GlassCard>

      <div className="grid gap-4 lg:grid-cols-3">
        <GlassCard
          className="lg:col-span-2"
          title={lang === 'en' ? 'Days of cover per SKU' : 'أيام التغطية لكل صنف'}
        >
          <VBar
            data={assessed
              .filter((item) => item.days_of_cover !== null)
              .map((item) => ({
                label: item.sku.replace('SKU-', ''),
                value: item.days_of_cover ?? 0,
                tone: SEVERITY_TONE[item.severity] ?? 'accent',
              }))}
            unit={lang === 'en' ? 'days' : 'يوم'}
            emptyHint={lang === 'en' ? 'No assessment yet.' : 'لا تقييم بعد.'}
          />
        </GlassCard>
        <GlassCard title={lang === 'en' ? 'Severity mix' : 'توزيع المستويات'}>
          <Donut
            data={['red', 'amber', 'ok', 'unknown']
              .map((severity) => ({
                label: (SEVERITY_LABEL[severity] ?? { en: severity, ar: severity })[lang],
                value: bySeverity(severity),
                tone: SEVERITY_TONE[severity] ?? 'accent',
              }))
              .filter((datum) => datum.value > 0)}
            centerValue={String(assessed.length)}
            centerLabel={lang === 'en' ? 'SKUs' : 'أصناف'}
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
