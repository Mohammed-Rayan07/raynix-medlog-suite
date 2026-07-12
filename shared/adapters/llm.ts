// Claude wrapper — the only place the suite talks to an LLM. Agents use the
// LLM strictly for reasoning (classification, parsing, drafting); all matching,
// math, and routing stays in deterministic code.
import { MODE, requireEnv } from '../config/env';
import { loadFixture } from '../lib/fixtures';
import { withRetry } from '../lib/retry';

// Default reasoning model; override per call when a task needs more/less power.
const DEFAULT_MODEL = 'claude-sonnet-5';
const ANTHROPIC_VERSION = '2023-06-01';

// MODE=mock only: agents register their own canned responses (same shape as
// shared/fixtures/llm_responses.json) so their demos run deterministically on
// task-shaped output. Registered keys take precedence over the shared fixture.
let registeredMockResponses: Record<string, string> = {};

export function registerMockResponses(map: Record<string, string>): void {
  registeredMockResponses = { ...registeredMockResponses, ...map };
}

export interface CompleteOptions {
  prompt: string;
  system?: string;
  maxTokens?: number;
  model?: string;
  /**
   * MODE=mock only: key into shared/fixtures/llm_responses.json so demos and
   * agents get deterministic, task-shaped responses (e.g. strict JSON).
   */
  mockKey?: string;
}

/** Run a single completion against Claude and return the text output. */
export async function complete(opts: CompleteOptions): Promise<string> {
  if (MODE === 'mock') {
    if (opts.mockKey !== undefined) {
      const registered = registeredMockResponses[opts.mockKey];
      if (registered !== undefined) return registered;
      const canned = loadFixture<Record<string, string>>('llm_responses.json');
      const hit = canned[opts.mockKey];
      if (hit !== undefined) return hit;
    }
    return `[MOCK LLM] deterministic reply for prompt: "${opts.prompt.slice(0, 80)}"`;
  }

  // TODO(LIVE): needs CLAUDE_API_KEY in .env.
  const apiKey = requireEnv('CLAUDE_API_KEY');
  return withRetry('llm.complete', async () => {
    const res = await fetch('https://api.anthropic.com/v1/messages', {
      method: 'POST',
      headers: {
        'x-api-key': apiKey,
        'anthropic-version': ANTHROPIC_VERSION,
        'content-type': 'application/json',
      },
      body: JSON.stringify({
        model: opts.model ?? DEFAULT_MODEL,
        max_tokens: opts.maxTokens ?? 1024,
        ...(opts.system !== undefined ? { system: opts.system } : {}),
        messages: [{ role: 'user', content: opts.prompt }],
      }),
    });
    if (!res.ok) {
      throw new Error(`Claude API error: HTTP ${res.status} ${await res.text()}`);
    }
    const json = (await res.json()) as { content?: { type: string; text?: string }[] };
    return (json.content ?? [])
      .map((block) => block.text ?? '')
      .join('');
  });
}
