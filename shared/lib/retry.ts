// Resilience helpers: every live external call is wrapped in withRetry, and
// agent loops wrap adapter calls in withFallback so a single failure never
// crashes the loop.
import { warn } from './logger';

const sleep = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));

export interface RetryOptions {
  retries?: number;
  baseDelayMs?: number;
}

/** Run an async operation with exponential-backoff retries. */
export async function withRetry<T>(
  label: string,
  fn: () => Promise<T>,
  opts: RetryOptions = {}
): Promise<T> {
  const retries = opts.retries ?? 3;
  const baseDelayMs = opts.baseDelayMs ?? 300;
  let lastError: unknown;
  for (let attempt = 1; attempt <= retries; attempt++) {
    try {
      return await fn();
    } catch (err) {
      lastError = err;
      if (attempt < retries) {
        const delay = baseDelayMs * 2 ** (attempt - 1);
        warn('retry', `${label} failed (attempt ${attempt}/${retries}), retrying in ${delay}ms: ${String(err)}`);
        await sleep(delay);
      }
    }
  }
  throw lastError instanceof Error ? lastError : new Error(`${label} failed: ${String(lastError)}`);
}

/** Run an async operation; on failure log a warning and return a fallback value. */
export async function withFallback<T>(label: string, fn: () => Promise<T>, fallback: T): Promise<T> {
  try {
    return await fn();
  } catch (err) {
    warn('fallback', `${label} failed, continuing with fallback: ${String(err)}`);
    return fallback;
  }
}
