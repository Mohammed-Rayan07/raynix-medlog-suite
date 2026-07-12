// Checklist → repository matching and completeness verification. Pure,
// deterministic functions: exact doc_type matching plus validity against the
// audit date — no LLM, and no invented compliance rules beyond what the data
// model states (valid_until means valid up to and including that date).
import type { DocIndexEntry, ScheduledAudit } from '../../shared/types/index';
import type { AuditRequirement, Gap, MatchedDoc, PackCompilation } from './types';

/** A document is usable for an audit if it has not expired by the audit date. */
export function isValidOn(doc: DocIndexEntry, auditDate: string): boolean {
  return doc.valid_until === null || doc.valid_until >= auditDate;
}

/**
 * Compile one audit pack: for every required doc type pick the best usable
 * document (latest expiry; non-expiring beats dated), and record a gap when
 * none exists (missing) or all candidates have expired by the audit date.
 */
export function compilePack(
  audit: ScheduledAudit,
  requirement: AuditRequirement,
  documents: DocIndexEntry[]
): PackCompilation {
  const matched: MatchedDoc[] = [];
  const gaps: Gap[] = [];

  for (const docType of requirement.required_docs) {
    const candidates = documents.filter((d) => d.doc_type === docType);
    if (candidates.length === 0) {
      gaps.push({ doc_type: docType, reason: 'missing', detail: 'no document in the repository' });
      continue;
    }
    const usable = candidates.filter((d) => isValidOn(d, audit.scheduled_for)).sort(byExpiryDesc);
    const best = usable[0];
    if (!best) {
      const latest = [...candidates].sort(byExpiryDesc)[0];
      gaps.push({
        doc_type: docType,
        reason: 'expired',
        detail: `latest document "${latest?.title ?? docType}" expired ${latest?.valid_until ?? '?'} (audit ${audit.scheduled_for})`,
      });
      continue;
    }
    matched.push({ doc_type: docType, doc: best });
  }

  return { audit, matched, gaps };
}

/** Non-expiring documents first, then latest expiry date. */
function byExpiryDesc(a: DocIndexEntry, b: DocIndexEntry): number {
  if (a.valid_until === null) return b.valid_until === null ? 0 : -1;
  if (b.valid_until === null) return 1;
  return b.valid_until.localeCompare(a.valid_until);
}
