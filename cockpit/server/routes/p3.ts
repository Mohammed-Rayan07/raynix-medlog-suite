// P3 — Report Builder. Three entry points, all the agent's own code:
//
//   /p3/preview  buildSectionData() + composeNarrative() per section — the first
//                half of runReport(), stopping before render/distribute. Nothing
//                is written and nothing is sent, so a preview is safe to replay.
//   /p3/run      runReport() — datasets, narratives, rendered HTML, real
//                distribution over the comms adapters, ReportRuns record, KPIs.
//   /p3/due      runDueReports() — the cron entry: what is due on the simulated
//                date, including the "already ran today" dedupe.
import * as store from '../../../shared/adapters/store';
import { composeNarrative } from '../../../agents/03-report-builder/compose';
import { loadAgentFixture, loadTemplates, reportConfig } from '../../../agents/03-report-builder/config';
import { buildSectionData } from '../../../agents/03-report-builder/data';
import { runDueReports, runReport } from '../../../agents/03-report-builder/index';
import { isDue, isMonthEnd, toRunDate } from '../../../agents/03-report-builder/schedule';
import type { ComposedSection, ReportTemplate } from '../../../agents/03-report-builder/types';
import { get, post, HttpError, type Route } from '../http';
import { capture } from '../runtime';
import { clockFrom } from './common';

const T = reportConfig.tables;

/**
 * Section keys that have a canned narrative registered for MODE=mock, read from
 * the agent's own fixture. Sections without one get the agent's deterministic
 * fallback line instead of an invented narrative — the UI labels both cases.
 */
function cannedNarrativeKeys(): string[] {
  const responses = loadAgentFixture<Record<string, string>>('llm_responses.json');
  return Object.keys(responses).filter((key) => key.startsWith('narrative:'));
}

async function templateById(id: unknown): Promise<ReportTemplate> {
  const templates = await loadTemplates();
  const template = templates.find((item) => item.id === id);
  if (template === undefined) throw new HttpError(400, `Unknown report template: ${String(id)}`);
  return template;
}

/** Subjects distributeReport() can emit, so the console tap splits them exactly. */
function subjectHints(templates: ReportTemplate[], runDate: string): string[] {
  return templates.map((template) => `${template.name} — ${runDate}`);
}

export const p3Routes: Route[] = [
  get('/p3/board', async (ctx) => {
    const now = clockFrom(ctx.query('now'));
    const templates = await loadTemplates();
    return {
      // `due` is the agent's own isDue() at the simulated date — not a guess.
      templates: templates.map((template) => ({ ...template, due: isDue(template, now) })),
      runDate: toRunDate(now),
      monthEnd: isMonthEnd(now),
      runs: await store.listRecords(T.reportRuns),
      cannedNarrativeKeys: cannedNarrativeKeys(),
      outputDir: reportConfig.outputDir,
    };
  }),

  post('/p3/preview', async (ctx) => {
    const { templateId } = await ctx.body<{ templateId?: string }>();
    const template = await templateById(templateId);
    return capture(async () => {
      const sections: ComposedSection[] = [];
      for (const section of template.sections) {
        const data = await buildSectionData(section.source);
        sections.push({ section, data, narrative: await composeNarrative(template, section, data) });
      }
      return { template, sections };
    });
  }),

  post('/p3/run', async (ctx) => {
    const { templateId, now } = await ctx.body<{ templateId?: string; now?: string }>();
    const template = await templateById(templateId);
    const at = clockFrom(now);
    return capture(
      async () => ({
        summary: await runReport(template, at),
        runs: await store.listRecords(T.reportRuns),
      }),
      { subjectHints: subjectHints([template], toRunDate(at)), at: at.toISOString() }
    );
  }),

  // The cron entry point, on the simulated date: daily every day, month-end
  // reports only on the last day of the month, and never twice for one date.
  post('/p3/due', async (ctx) => {
    const { now } = await ctx.body<{ now?: string }>();
    const at = clockFrom(now);
    const templates = await loadTemplates();
    return capture(
      async () => ({
        summaries: await runDueReports(at),
        runs: await store.listRecords(T.reportRuns),
      }),
      { subjectHints: subjectHints(templates, toRunDate(at)), at: at.toISOString() }
    );
  }),

  post('/p3/reset', async () =>
    capture(async () => {
      await store.resetTable(T.reportRuns);
      return { reset: [T.reportRuns] };
    })
  ),
];
