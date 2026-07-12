// Data shapes for the Pre-Audit Prep Agent, matching the P7 data model in
// docs/SPEC.md (AuditRequirements, DocIndex via the docs adapter, AuditPacks).
import type { DocIndexEntry, ScheduledAudit } from '../../shared/types/index';

/** One audit-type checklist (the SFDA template): which doc types are required. */
export interface AuditRequirement {
  id: string;
  audit_type: string;
  required_docs: string[];
}

export type GapReason = 'missing' | 'expired';

export interface Gap {
  doc_type: string;
  reason: GapReason;
  detail: string;
}

/** A requirement satisfied by a concrete document from the repository. */
export interface MatchedDoc {
  doc_type: string;
  doc: DocIndexEntry;
}

/** Pure compilation result for one audit (before rendering/storing). */
export interface PackCompilation {
  audit: ScheduledAudit;
  matched: MatchedDoc[];
  gaps: Gap[];
}

export type PackStatus = 'complete' | 'gaps_flagged';

export interface AuditPackFields extends Record<string, unknown> {
  audit_id: string;
  audit_type: string;
  scheduled_for: string;
  compiled_url: string;
  gaps: Gap[];
  status: PackStatus;
  compiled_at: string;
}

export interface AuditPrepReport {
  packs: { auditId: string; status: PackStatus; gaps: Gap[]; packPath: string }[];
  /** Audits skipped because no requirements template exists (surfaced, never silent). */
  skippedNoTemplate: string[];
}
