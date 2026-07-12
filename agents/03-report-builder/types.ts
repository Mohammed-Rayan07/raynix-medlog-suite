// Data shapes for the Report-Builder Agent, matching the P3 data model in
// docs/SPEC.md (ReportTemplates, ReportRuns).
import type { Channel } from '../../shared/types/index';

export type ReportSchedule = 'daily' | 'monthly';

/** The dataset builders sections can draw from (deterministic code). */
export type SectionSource =
  | 'delivery_status'
  | 'stock_position'
  | 'open_pos'
  | 'monthly_po_grn'
  | 'kpi_summary';

export interface ReportSection {
  id: string;
  title: string;
  source: SectionSource;
}

export interface Recipient {
  name: string;
  channel: Channel;
  address: string;
}

export interface ReportTemplate {
  id: string;
  name: string;
  schedule: ReportSchedule;
  sections: ReportSection[];
  recipients: Recipient[];
}

/** A section's pre-computed dataset: table for rendering, facts for Claude. */
export interface SectionData {
  columns: string[];
  rows: (string | number)[][];
  facts: Record<string, unknown>;
}

export interface ComposedSection {
  section: ReportSection;
  data: SectionData;
  narrative: string;
}

export type RunStatus = 'sent' | 'generated' | 'failed';

export interface ReportRunFields extends Record<string, unknown> {
  template_id: string;
  run_date: string; // YYYY-MM-DD (dedupe key with template_id)
  generated_at: string;
  output_url: string;
  status: RunStatus;
  delivered_to: number;
}

export interface RunSummary {
  templateId: string;
  runDate: string;
  status: RunStatus | 'skipped_duplicate';
  outputPath: string;
  deliveredTo: number;
}
