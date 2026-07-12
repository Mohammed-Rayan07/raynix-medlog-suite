// Report rendering — a self-contained, print-ready HTML file per run.
// TODO(LIVE): to produce actual PDFs, feed this HTML to a headless-browser
// print step (e.g. Playwright/Chromium --print-to-pdf) or a render service at
// deploy time; the HTML itself needs no changes. Google Sheets output would
// be an alternative renderer behind the same interface.
import * as fs from 'node:fs';
import * as path from 'node:path';
import { MODE } from '../../shared/config/env';
import { reportConfig } from './config';
import type { ComposedSection, ReportTemplate } from './types';

export function renderReportHtml(
  template: ReportTemplate,
  runDate: string,
  sections: ComposedSection[]
): string {
  const outputPath = path.join(reportConfig.outputDir, `${template.id}-${runDate}.html`);

  const sectionHtml = sections
    .map(({ section, data, narrative }) => {
      const header = data.columns.map((c) => `<th>${escapeHtml(c)}</th>`).join('');
      const body = data.rows.length
        ? data.rows
            .map((row) => `<tr>${row.map((cell) => `<td>${escapeHtml(String(cell))}</td>`).join('')}</tr>`)
            .join('\n')
        : `<tr><td colspan="${data.columns.length}" class="empty">No data</td></tr>`;
      return `<section>
  <h2>${escapeHtml(section.title)}</h2>
  <p class="narrative">${escapeHtml(narrative)}</p>
  <table>
    <thead><tr>${header}</tr></thead>
    <tbody>${body}</tbody>
  </table>
</section>`;
    })
    .join('\n');

  const html = `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${escapeHtml(template.name)} — ${runDate}</title>
<style>
  :root { --ink: #0b0b0b; --ink-2: #52514e; --muted: #898781; --grid: #e1e0d9; --surface: #fcfcfb; }
  @media (prefers-color-scheme: dark) {
    :root { --ink: #ffffff; --ink-2: #c3c2b7; --muted: #898781; --grid: #2c2c2a; --surface: #1a1a19; }
  }
  body {
    margin: 0 auto; padding: 32px; max-width: 860px; background: var(--surface); color: var(--ink);
    font-family: system-ui, -apple-system, "Segoe UI", sans-serif; font-size: 14px; line-height: 1.5;
  }
  h1 { font-size: 22px; margin: 0 0 4px; }
  .meta { color: var(--muted); font-size: 12px; margin-bottom: 28px; }
  h2 { font-size: 15px; margin: 28px 0 8px; border-bottom: 1px solid var(--grid); padding-bottom: 6px; }
  .narrative { color: var(--ink-2); margin: 0 0 12px; }
  table { border-collapse: collapse; width: 100%; }
  th { text-align: left; color: var(--muted); font-size: 11px; text-transform: uppercase; letter-spacing: 0.04em; }
  th, td { padding: 6px 10px; border-bottom: 1px solid var(--grid); font-variant-numeric: tabular-nums; }
  tr:last-child td { border-bottom: none; }
  .empty { color: var(--muted); }
  @media print { body { padding: 0; background: #fff; color: #000; } }
</style>
</head>
<body>
<h1>${escapeHtml(template.name)}</h1>
<div class="meta">Report date ${runDate} · generated ${new Date().toISOString().slice(0, 19).replace('T', ' ')} UTC · MODE=${MODE} · currency SAR</div>
${sectionHtml}
</body>
</html>`;

  fs.mkdirSync(reportConfig.outputDir, { recursive: true });
  fs.writeFileSync(outputPath, html, 'utf8');
  return outputPath;
}

function escapeHtml(text: string): string {
  return text.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
}
