// Agent 03 — Report-Builder: entry point. For each template due on the run
// date (and not already run — cron re-fires are deduped): pull datasets →
// Claude narrative → render HTML → distribute → ReportRuns record + KPIs.
// A single failing template never blocks the others.
import * as llm from '../../shared/adapters/llm';
import * as store from '../../shared/adapters/store';
import { MODE } from '../../shared/config/env';
import { logKpi } from '../../shared/lib/kpi';
import { error, info } from '../../shared/lib/logger';
import { composeNarrative } from './compose';
import { loadAgentFixture, loadTemplates, reportConfig } from './config';
import { buildSectionData } from './data';
import { distributeReport } from './distribute';
import { renderReportHtml } from './render';
import { isDue, toRunDate } from './schedule';
import type { ComposedSection, ReportRunFields, ReportTemplate, RunSummary } from './types';

const T = reportConfig.tables;

/** MODE=mock: register this agent's canned Claude outputs for its fixtures. */
export function registerReportMockLlm(): void {
  if (MODE === 'mock') {
    llm.registerMockResponses(loadAgentFixture<Record<string, string>>('llm_responses.json'));
  }
}

/** Generate + distribute one report (unconditionally — callers check isDue). */
export async function runReport(template: ReportTemplate, date: Date): Promise<RunSummary> {
  const runDate = toRunDate(date);

  const sections: ComposedSection[] = [];
  for (const section of template.sections) {
    const data = await buildSectionData(section.source);
    const narrative = await composeNarrative(template, section, data);
    sections.push({ section, data, narrative });
  }

  const outputPath = renderReportHtml(template, runDate, sections);
  const deliveredTo = await distributeReport(template, runDate, outputPath, sections);
  const status = deliveredTo > 0 ? 'sent' : 'generated';

  const fields: ReportRunFields = {
    template_id: template.id,
    run_date: runDate,
    generated_at: new Date().toISOString(),
    output_url: outputPath,
    status,
    delivered_to: deliveredTo,
  };
  await store.createRecord(T.reportRuns, fields);
  await logKpi('report_generated', { meta: { template_id: template.id, run_date: runDate, sections: sections.length } });
  await logKpi('report_sent', { value: deliveredTo, meta: { template_id: template.id, run_date: runDate } });
  info('reports', `${template.id} (${runDate}) -> ${status}, delivered to ${deliveredTo} recipient(s): ${outputPath}`);
  return { templateId: template.id, runDate, status, outputPath, deliveredTo };
}

/** Cron entry: run everything due on `date` that has not already run. */
export async function runDueReports(date = new Date()): Promise<RunSummary[]> {
  const runDate = toRunDate(date);
  const templates = await loadTemplates();
  const existingRuns = await store.listRecords(T.reportRuns, (r) => r.fields['run_date'] === runDate);
  const alreadyRun = new Set(existingRuns.map((r) => String(r.fields['template_id'])));

  const summaries: RunSummary[] = [];
  for (const template of templates) {
    if (!isDue(template, date)) continue;
    if (alreadyRun.has(template.id)) {
      info('reports', `${template.id} already ran for ${runDate} — skipping (dedupe).`);
      summaries.push({ templateId: template.id, runDate, status: 'skipped_duplicate', outputPath: '', deliveredTo: 0 });
      continue;
    }
    try {
      summaries.push(await runReport(template, date));
    } catch (err) {
      // One failing template must never block the rest of the schedule.
      error('reports', `Run failed for ${template.id}: ${String(err)}`);
      await store.createRecord(T.reportRuns, {
        template_id: template.id,
        run_date: runDate,
        generated_at: new Date().toISOString(),
        output_url: '',
        status: 'failed',
        delivered_to: 0,
      });
      await logKpi('report_run_failed', { meta: { template_id: template.id, run_date: runDate } });
      summaries.push({ templateId: template.id, runDate, status: 'failed', outputPath: '', deliveredTo: 0 });
    }
  }
  return summaries;
}

// Operational entry: `tsx agents/03-report-builder/index.ts` (cron target)
if (require.main === module) {
  registerReportMockLlm();
  runDueReports()
    .then((runs) => {
      console.log(`Report run done: ${runs.filter((r) => r.status === 'sent').length}/${runs.length} sent.`);
    })
    .catch((err) => {
      console.error('Report run failed:', err);
      process.exit(1);
    });
}
