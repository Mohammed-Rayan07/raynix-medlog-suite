// Central environment/config loader. Every adapter reads MODE and its
// credentials from here — never from process.env directly, and never hardcoded.
import * as path from 'node:path';
import * as dotenv from 'dotenv';
import type { Mode } from '../types/index';

// Load the repo-root .env regardless of the caller's working directory.
dotenv.config({ path: path.resolve(__dirname, '../../.env'), quiet: true });

/** The global mock|live toggle. Anything other than "live" is treated as mock. */
export const MODE: Mode = process.env.MODE === 'live' ? 'live' : 'mock';

export const isMock: boolean = MODE === 'mock';

/** Read an optional env var, with a fallback when unset or blank. */
export function optionalEnv(key: string, fallback = ''): string {
  const value = process.env[key];
  return value === undefined || value === '' ? fallback : value;
}

/**
 * Read an env var that live mode requires. Fails loudly with a pointer to
 * .env so a missing credential is a clear message, not a cryptic API error.
 */
export function requireEnv(key: string): string {
  const value = process.env[key];
  if (value === undefined || value === '') {
    throw new Error(
      `Missing env var ${key} — required in MODE=live. Fill it in .env (see .env.example for the full connect-later checklist).`
    );
  }
  return value;
}
