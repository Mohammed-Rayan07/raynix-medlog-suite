// Running an agent call in a fresh process.
//
// P6 plugs itself into the desk with registerStatusTool(), and that is a
// one-way door: there is no unregister, so a single long-lived bridge could
// never show the "before" state again once it had shown "after".
//
// So the bridge process deliberately never registers P6 — that is the honest
// "before" — and every tool-registered call runs in a child process that
// registers the plug-in on startup, does one thing, prints its envelope and
// exits. Child runs are queued with the in-process ones because they share the
// same JSON store, KPI log and generated artefacts.
import { spawn } from 'node:child_process';
import * as path from 'node:path';
import { HttpError } from './http';
import { serialize, type RunEnvelope } from './runtime';

const REPO_ROOT = path.resolve(__dirname, '../..');
const TSX_CLI = path.join(REPO_ROOT, 'node_modules', 'tsx', 'dist', 'cli.mjs');

/** Marker the child prints its JSON envelope on, so agent logs stay readable. */
export const ENVELOPE_MARKER = '__COCKPIT_ENVELOPE__';

const CHILD_TIMEOUT_MS = 30_000;

/**
 * Run `script` (a path relative to the repo root) in a fresh tsx process,
 * passing `payload` as JSON on argv, and return the RunEnvelope it printed.
 */
export function runInChild<T>(script: string, payload: unknown): Promise<RunEnvelope<T>> {
  return serialize(
    () =>
      new Promise<RunEnvelope<T>>((resolve, reject) => {
        const child = spawn(
          process.execPath,
          [TSX_CLI, path.join(REPO_ROOT, script), JSON.stringify(payload)],
          { cwd: REPO_ROOT, env: process.env, stdio: ['ignore', 'pipe', 'pipe'] }
        );

        let stdout = '';
        let stderr = '';
        child.stdout.on('data', (chunk: Buffer) => {
          stdout += chunk.toString('utf8');
        });
        child.stderr.on('data', (chunk: Buffer) => {
          stderr += chunk.toString('utf8');
        });

        const timer = setTimeout(() => {
          child.kill();
          reject(new HttpError(504, `Child run timed out after ${CHILD_TIMEOUT_MS} ms: ${script}`));
        }, CHILD_TIMEOUT_MS);

        child.on('error', (err) => {
          clearTimeout(timer);
          reject(new HttpError(500, `Could not start the child run: ${String(err)}`));
        });

        child.on('close', (code) => {
          clearTimeout(timer);
          const line = stdout
            .split('\n')
            .reverse()
            .find((candidate) => candidate.startsWith(ENVELOPE_MARKER));
          if (line === undefined) {
            reject(
              new HttpError(
                500,
                `Child run produced no envelope (exit ${code ?? 'null'}): ${(stderr || stdout).slice(-400)}`
              )
            );
            return;
          }
          try {
            resolve(JSON.parse(line.slice(ENVELOPE_MARKER.length)) as RunEnvelope<T>);
          } catch (err) {
            reject(new HttpError(500, `Child envelope was not valid JSON: ${String(err)}`));
          }
        });
      })
  );
}
