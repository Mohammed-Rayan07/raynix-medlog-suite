// Recall-notice source read adapter — the P8 inbound feed. Mock: synthetic
// fixtures. Live: wherever the client's recall notices arrive from (SFDA
// portal export, supplier feed, or a monitored mailbox parsed upstream).
import { MODE, requireEnv } from '../config/env';
import { loadFixture } from '../lib/fixtures';
import { withRetry } from '../lib/retry';
import type { RecallNotice } from '../types/index';

/** Inbound recall notices, already normalized to the RecallNotice shape. */
export async function getRecallNotices(): Promise<RecallNotice[]> {
  if (MODE === 'mock') return loadFixture<RecallNotice[]>('recall_notices.json');
  // TODO(LIVE): needs RECALL_FEED_URL + RECALL_FEED_API_KEY in .env — point
  // them at the client's recall-notice source. Affected outlets come from the
  // notice; if the client wants batch→outlet derivation instead, wire the
  // shared erp adapter's delivery records in here.
  const baseUrl = requireEnv('RECALL_FEED_URL');
  const apiKey = requireEnv('RECALL_FEED_API_KEY');
  return withRetry('recalls.GET notices', async () => {
    const res = await fetch(baseUrl, {
      headers: { Authorization: `Bearer ${apiKey}`, Accept: 'application/json' },
    });
    if (!res.ok) {
      throw new Error(`Recall feed GET failed: HTTP ${res.status} ${await res.text()}`);
    }
    return (await res.json()) as RecallNotice[];
  });
}
