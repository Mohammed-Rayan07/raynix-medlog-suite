// Narrative composition: Claude writes 2-4 sentences per section against the
// pre-computed facts. If the LLM is unavailable the report still ships with a
// deterministic pointer to the table.
import * as llm from '../../shared/adapters/llm';
import { warn } from '../../shared/lib/logger';
import { reportSectionPrompt } from '../../shared/prompts/report-builder';
import type { ReportSection, ReportTemplate, SectionData } from './types';

const FALLBACK_NARRATIVE = 'Narrative unavailable — see the table below for the figures.';

export async function composeNarrative(
  template: ReportTemplate,
  section: ReportSection,
  data: SectionData
): Promise<string> {
  try {
    const text = await llm.complete({
      prompt: reportSectionPrompt({
        reportName: template.name,
        sectionTitle: section.title,
        factsJson: JSON.stringify(data.facts),
      }),
      maxTokens: 400,
      mockKey: `narrative:${template.id}:${section.id}`,
    });
    // In mock, a section without a canned narrative falls back deterministically.
    return text.startsWith('[MOCK LLM]') ? FALLBACK_NARRATIVE : text;
  } catch (err) {
    warn('reports', `Narrative failed for ${template.id}/${section.id}, using fallback: ${String(err)}`);
    return FALLBACK_NARRATIVE;
  }
}
