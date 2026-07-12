// Agent 07 — Pre-Audit Prep: entry point. Audit scheduled → pull the
// required-document checklist (SFDA template, editable content) → gather
// matching docs from the repository → verify completeness → compile the
// audit pack → flag gaps to a human. Deterministic end to end — no LLM.
import * as fs from 'node:fs';
import * as path from 'node:path';
import * as docs from '../../shared/adapters/docs';
import * as notifier from '../../shared/adapters/notifier';
import * as store from '../../shared/adapters/store';
import { MODE } from '../../shared/config/env';
import { logKpi } from '../../shared/lib/kpi';
import { error, info, warn } from '../../shared/lib/logger';
import { withFallback } from '../../shared/lib/retry';
import type { DocIndexEntry, ScheduledAudit, StoreRecord } from '../../shared/types/index';
import { compilePack } from './compile';
import { auditPrepConfig, loadAgentFixture } from './config';
import type { AuditPackFields, AuditPrepReport, AuditRequirement, Gap, PackCompilation, PackStatus } from './types';

export { compilePack, isValidOn } from './compile';
export { auditPrepConfig } from './config';

const T = auditPrepConfig.tables;

/** Checklists are content: fixtures in mock, an editable table in live. */
export async function loadRequirements(): Promise<AuditRequirement[]> {
  if (MODE === 'mock') {
    return loadAgentFixture<AuditRequirement[]>('audit_requirements.json');
  }
  // TODO(LIVE): the real SFDA checklist content lives in the AuditRequirements
  // table of the data store (AIRTABLE_API_KEY, AIRTABLE_BASE_ID) — fill it
  // during onboarding; a new audit type is a content swap, not a code change.
  const records = await store.listRecords(T.auditRequirements);
  return records.map((r) => ({ id: r.id, ...(r.fields as Omit<AuditRequirement, 'id'>) }));
}

export async function runAuditPrep(now = new Date()): Promise<AuditPrepReport> {
  // TODO(LIVE): the audit calendar + document index come from the compliance
  // calendar and SharePoint/Drive via the shared docs adapter
  // (AUDIT_CALENDAR_URL, DOCS_BASE_URL, DOCS_API_KEY).
  const audits = await withFallback<ScheduledAudit[] | null>('auditprep.calendar', () => docs.getScheduledAudits(), null);
  const documents = await withFallback<DocIndexEntry[] | null>('auditprep.docs', () => docs.listDocuments(), null);
  if (audits === null || documents === null) {
    error('auditprep', 'Audit calendar or document repository unreachable — aborting without compiling packs.');
    await logKpi('audit_prep_aborted', { meta: { reason: audits === null ? 'calendar_unreachable' : 'docs_unreachable' } });
    return { packs: [], skippedNoTemplate: [] };
  }
  const requirements = await loadRequirements();

  const today = now.toISOString().slice(0, 10);
  const upcoming = audits.filter((a) => a.scheduled_for >= today);
  const report: AuditPrepReport = { packs: [], skippedNoTemplate: [] };

  for (const audit of upcoming) {
    const requirement = requirements.find((r) => r.audit_type === audit.audit_type);
    if (!requirement) {
      // Surfaced, never silent: an audit we cannot prep for is itself a risk.
      warn('auditprep', `${audit.id}: no requirements template for audit type "${audit.audit_type}" — needs a human to define the checklist.`);
      await logKpi('audit_requirements_missing', { meta: { audit_id: audit.id, audit_type: audit.audit_type } });
      report.skippedNoTemplate.push(audit.id);
      continue;
    }

    const compilation = compilePack(audit, requirement, documents);
    const packPath = writePack(compilation, requirement, now);
    const status: PackStatus = compilation.gaps.length === 0 ? 'complete' : 'gaps_flagged';
    const gapsChanged = await upsertPackRecord(compilation, status, packPath, now);
    await logKpi('audit_pack_compiled', {
      value: compilation.gaps.length,
      meta: { audit_id: audit.id, audit_type: audit.audit_type, status },
    });
    info('auditprep', `${audit.id} (${audit.audit_type}): ${compilation.matched.length}/${requirement.required_docs.length} docs, ${compilation.gaps.length} gap(s) -> ${status}`);

    // Flag gaps to a human — once per change, not on every scheduled re-run.
    if (compilation.gaps.length > 0 && gapsChanged) {
      for (const gap of compilation.gaps) {
        await logKpi('audit_gap_flagged', { meta: { audit_id: audit.id, doc_type: gap.doc_type, reason: gap.reason } });
      }
      await notifier.notifyManager({
        reason: `Pre-audit gaps: ${audit.id} (${audit.audit_type}) on ${audit.scheduled_for}`,
        summary: compilation.gaps.map((g) => `${g.doc_type}: ${g.reason.toUpperCase()} — ${g.detail}`).join(' | '),
        severity: 'critical', // regulatory impact is critical per the SPEC severity rule
      });
    }

    report.packs.push({ auditId: audit.id, status, gaps: compilation.gaps, packPath });
  }

  return report;
}

/** One AuditPacks record per audit (idempotent re-runs). Returns true when the gap list changed. */
async function upsertPackRecord(
  compilation: PackCompilation,
  status: PackStatus,
  packPath: string,
  now: Date
): Promise<boolean> {
  const fields: AuditPackFields = {
    audit_id: compilation.audit.id,
    audit_type: compilation.audit.audit_type,
    scheduled_for: compilation.audit.scheduled_for,
    compiled_url: packPath,
    gaps: compilation.gaps,
    status,
    compiled_at: now.toISOString(),
  };
  const existing: StoreRecord[] = await store.listRecords(T.auditPacks, (r) => r.fields['audit_id'] === compilation.audit.id);
  const first = existing[0];
  if (!first) {
    await store.createRecord(T.auditPacks, fields);
    return compilation.gaps.length > 0;
  }
  const previousGaps = ((first.fields as AuditPackFields).gaps ?? []) as Gap[];
  await store.updateRecord(T.auditPacks, first.id, fields);
  return gapsKey(previousGaps) !== gapsKey(compilation.gaps);
}

function gapsKey(gaps: Gap[]): string {
  return gaps
    .map((g) => `${g.doc_type}:${g.reason}`)
    .sort()
    .join('|');
}

/** Render the compiled pack (document index + gap list) to a markdown file. */
function writePack(compilation: PackCompilation, requirement: AuditRequirement, now: Date): string {
  const { audit, matched, gaps } = compilation;
  const matchedByType = new Map(matched.map((m) => [m.doc_type, m.doc]));
  const rows = requirement.required_docs
    .map((docType) => {
      const doc = matchedByType.get(docType);
      if (doc) {
        return `| ${docType} | ✅ ready | ${doc.title} | ${doc.location} | ${doc.valid_until ?? 'no expiry'} |`;
      }
      const gap = gaps.find((g) => g.doc_type === docType);
      return `| ${docType} | ❌ ${gap?.reason ?? 'gap'} | — | — | ${gap?.detail ?? ''} |`;
    })
    .join('\n');

  const gapLines =
    gaps.length === 0
      ? '_None — the pack is complete._'
      : gaps.map((g) => `- **${g.doc_type}** — ${g.reason.toUpperCase()}: ${g.detail}`).join('\n');

  const md = `# Audit pack — ${audit.id} (${audit.audit_type})

Audit date **${audit.scheduled_for}** · ${audit.auditor} · compiled ${now.toISOString()} · MODE=${MODE}
Status: **${gaps.length === 0 ? 'COMPLETE' : `${gaps.length} GAP(S) — action required`}** · documents ready: ${matched.length}/${requirement.required_docs.length}

## Document checklist

| Requirement | Status | Document | Location | Valid until / detail |
|---|---|---|---|---|
${rows}

## Gaps for human action

${gapLines}
`;
  fs.mkdirSync(auditPrepConfig.packsDir, { recursive: true });
  const packPath = path.join(auditPrepConfig.packsDir, `${audit.id}.md`);
  fs.writeFileSync(packPath, md, 'utf8');
  return packPath;
}

// Operational entry: `tsx agents/07-preaudit-prep/index.ts` (scheduled, or on
// a new audit-calendar entry)
if (require.main === module) {
  runAuditPrep()
    .then((r) => {
      console.log(
        `Audit prep done: ${r.packs.length} pack(s) compiled, ${r.skippedNoTemplate.length} audit(s) without a checklist template.`
      );
    })
    .catch((err) => {
      console.error('Audit prep failed:', err);
      process.exit(1);
    });
}
