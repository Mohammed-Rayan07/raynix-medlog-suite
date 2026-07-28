// P7 — Pre-Audit Prep. Deterministic end to end (no LLM): the checklist is
// content, the matching and the expiry rule are the agent's own functions, and
// the gap escalation goes to a human through the notifier adapter.
import * as docs from '../../../shared/adapters/docs';
import * as store from '../../../shared/adapters/store';
import type { ScheduledAudit } from '../../../shared/types/index';
import { compilePack, isValidOn } from '../../../agents/07-preaudit-prep/compile';
import { auditPrepConfig } from '../../../agents/07-preaudit-prep/config';
import { loadRequirements, runAuditPrep } from '../../../agents/07-preaudit-prep/index';
import { get, post, HttpError, type Route } from '../http';
import { capture } from '../runtime';
import { clockFrom } from './common';

const T = auditPrepConfig.tables;

export const p7Routes: Route[] = [
  get('/p7/board', async (ctx) => {
    const now = clockFrom(ctx.query('now'));
    const today = now.toISOString().slice(0, 10);
    const [audits, documents, requirements, packs] = await Promise.all([
      docs.getScheduledAudits(),
      docs.listDocuments(),
      loadRequirements(),
      store.listRecords(T.auditPacks),
    ]);
    return {
      today,
      // `upcoming` mirrors the agent's own filter: audits on or after today.
      audits: audits.map((audit) => ({
        ...audit,
        upcoming: audit.scheduled_for >= today,
        hasTemplate: requirements.some((requirement) => requirement.audit_type === audit.audit_type),
      })),
      documents,
      requirements,
      packs,
    };
  }),

  /**
   * Compile one audit pack without writing anything: the checklist, the
   * document the agent would use for each requirement, and the gaps it would
   * flag. `validOnAuditDate` is the agent's isValidOn() per document, so the
   * expiring-certificate view uses the same rule as the compiler.
   */
  post('/p7/compile', async (ctx) => {
    const { auditId } = await ctx.body<{ auditId?: string }>();
    if (auditId === undefined || auditId === '') throw new HttpError(400, 'auditId is required.');

    const [audits, documents, requirements] = await Promise.all([
      docs.getScheduledAudits(),
      docs.listDocuments(),
      loadRequirements(),
    ]);
    const audit: ScheduledAudit | undefined = audits.find((item) => item.id === auditId);
    if (audit === undefined) throw new HttpError(400, `Unknown audit: ${auditId}`);
    const requirement = requirements.find((item) => item.audit_type === audit.audit_type) ?? null;

    return capture(async () => ({
      audit,
      requirement,
      // No checklist template for this audit type — the agent surfaces this to
      // a human instead of compiling something it cannot verify.
      compilation: requirement === null ? null : compilePack(audit, requirement, documents),
      documents: documents.map((doc) => ({
        ...doc,
        validOnAuditDate: isValidOn(doc, audit.scheduled_for),
      })),
    }));
  }),

  // The scheduled run: compile every upcoming audit, write the packs, flag
  // gaps to a human (once per change), log KPIs.
  post('/p7/run', async (ctx) => {
    const { now } = await ctx.body<{ now?: string }>();
    const at = clockFrom(now);
    // The notifier's subject is "[ESCALATION] <reason>", and the reason itself
    // contains ": " — so give the console tap the exact strings it can emit.
    const audits = await docs.getScheduledAudits();
    const subjectHints = audits.map(
      (audit) => `[ESCALATION] Pre-audit gaps: ${audit.id} (${audit.audit_type}) on ${audit.scheduled_for}`
    );
    return capture(
      async () => ({
        report: await runAuditPrep(at),
        packs: await store.listRecords(T.auditPacks),
      }),
      { subjectHints, at: at.toISOString() }
    );
  }),

  post('/p7/reset', async () =>
    capture(async () => {
      await store.resetTable(T.auditPacks);
      return { reset: [T.auditPacks] };
    })
  ),
];
