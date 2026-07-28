// P8 — Recall & Acknowledgement Tracker. Deterministic and template-driven:
// nothing in a regulatory message is drafted by an LLM. The cycle is
// idempotent, so the cockpit can run it as often as the demo needs.
//
// No subjectHints are needed here: this agent's email subjects (the recall
// notice and the manager escalation) contain no ": ", so the console tap's
// first-colon rule splits them correctly.
import * as recalls from '../../../shared/adapters/recalls';
import * as store from '../../../shared/adapters/store';
import { recallConfig } from '../../../agents/08-recall-tracker/config';
import { renderNotice } from '../../../agents/08-recall-tracker/dispatch';
import { loadOutlets, recordAck, runRecallCycle } from '../../../agents/08-recall-tracker/index';
import { get, post, HttpError, type Route } from '../http';
import { capture } from '../runtime';
import { clockFrom } from './common';

const T = recallConfig.tables;

export const p8Routes: Route[] = [
  get('/p8/board', async () => {
    const notices = await recalls.getRecallNotices();
    const outlets = await loadOutlets();
    const known = new Set(outlets.map((outlet) => outlet.id));
    return {
      notices: notices.map((notice) => ({
        ...notice,
        // Which listed outlets the contact list cannot reach — the agent
        // surfaces these too, and the tab shows them as a human task.
        unknownOutletIds: notice.affected_outlet_ids.filter((id) => !known.has(id)),
        // The exact bilingual text the agent would send, from its templates.
        preview: { en: renderNotice(notice, 'en'), ar: renderNotice(notice, 'ar') },
      })),
      outlets,
      recalls: await store.listRecords(T.recalls),
      acknowledgements: await store.listRecords(T.acknowledgements),
      config: { escalateBeforeHours: recallConfig.escalateBeforeHours },
    };
  }),

  // Ingest → dispatch → deadline enforcement, at the simulated clock.
  post('/p8/cycle', async (ctx) => {
    const { now } = await ctx.body<{ now?: string }>();
    const at = clockFrom(now);
    return capture(
      async () => ({
        report: await runRecallCycle(at),
        recalls: await store.listRecords(T.recalls),
        acknowledgements: await store.listRecords(T.acknowledgements),
      }),
      { at: at.toISOString() }
    );
  }),

  /**
   * An outlet confirms. In live this arrives as a webhook or a "CONFIRM RCL-…"
   * reply through the desk; here the cockpit calls the same recordAck() those
   * paths would.
   */
  post('/p8/ack', async (ctx) => {
    const { recallId, outletId, now } = await ctx.body<{
      recallId?: string;
      outletId?: string;
      now?: string;
    }>();
    if (recallId === undefined || recallId === '') throw new HttpError(400, 'recallId is required.');
    if (outletId === undefined || outletId === '') throw new HttpError(400, 'outletId is required.');
    const at = clockFrom(now);
    return capture(
      async () => ({
        record: await recordAck(recallId, outletId, at),
        acknowledgements: await store.listRecords(T.acknowledgements),
      }),
      { at: at.toISOString() }
    );
  }),

  post('/p8/reset', async () =>
    capture(async () => {
      for (const table of [T.recalls, T.acknowledgements, T.outlets]) await store.resetTable(table);
      return { reset: [T.recalls, T.acknowledgements, T.outlets] };
    })
  ),
];
