// One command for the Operations Cockpit: `npm run cockpit`.
//
// Starts two processes and keeps them together:
//   1. the agent bridge  — cockpit/server under tsx, importing the REAL agents
//   2. the Next.js UI     — cockpit/, which proxies /api/agent/* to the bridge
// Ctrl-C stops both; if either dies, the other is torn down too.
import { spawn, spawnSync, type ChildProcess } from 'node:child_process';
import * as fs from 'node:fs';
import * as path from 'node:path';

const REPO_ROOT = path.resolve(__dirname, '..');
const COCKPIT_DIR = path.join(REPO_ROOT, 'cockpit');
const TSX_CLI = path.join(REPO_ROOT, 'node_modules', 'tsx', 'dist', 'cli.mjs');
const NEXT_CLI = path.join(COCKPIT_DIR, 'node_modules', 'next', 'dist', 'bin', 'next');

const BRIDGE_PORT = process.env['BRIDGE_PORT'] ?? '4310';
const UI_PORT = process.env['COCKPIT_PORT'] ?? '3210';

const children: ChildProcess[] = [];
let shuttingDown = false;

function ensureCockpitDeps(): boolean {
  if (fs.existsSync(path.join(COCKPIT_DIR, 'node_modules', 'next'))) return true;
  console.log('[cockpit] Installing cockpit UI dependencies (first run only)…');
  const install = spawnSync('npm', ['install'], {
    cwd: COCKPIT_DIR,
    stdio: 'inherit',
    shell: process.platform === 'win32',
  });
  if (install.status !== 0) {
    console.error('[cockpit] `npm install` in cockpit/ failed — run it manually and try again.');
    return false;
  }
  return true;
}

function start(name: string, args: string[], cwd: string): ChildProcess {
  // Everything is started through this Node binary (never a shell): the bridge
  // via the tsx CLI, the UI via Next's own CLI entry point.
  const child = spawn(process.execPath, args, {
    cwd,
    stdio: 'inherit',
    env: { ...process.env, BRIDGE_PORT, COCKPIT_PORT: UI_PORT },
  });
  child.on('exit', (code) => {
    if (shuttingDown) return;
    console.error(`[cockpit] ${name} exited with code ${code ?? 'null'} — shutting the cockpit down.`);
    shutdown(code ?? 1);
  });
  children.push(child);
  return child;
}

function shutdown(code: number): void {
  if (shuttingDown) return;
  shuttingDown = true;
  for (const child of children) {
    if (child.exitCode === null) child.kill();
  }
  process.exit(code);
}

function main(): void {
  if (!ensureCockpitDeps()) process.exit(1);

  console.log('');
  console.log('  Raynix Operations Cockpit');
  console.log(`  UI      →  http://localhost:${UI_PORT}`);
  console.log(`  Bridge  →  http://127.0.0.1:${BRIDGE_PORT}  (real agents, MODE=mock)`);
  console.log('');
  console.log('  Note: the cockpit shares data/mock-store/ and data/kpi_events.jsonl with the');
  console.log('  demo scripts, so avoid running `npm run demo:*` at the same time.');
  console.log('');

  start('agent bridge', [TSX_CLI, path.join('cockpit', 'server', 'index.ts')], REPO_ROOT);
  start('cockpit UI', [NEXT_CLI, 'dev', '-p', UI_PORT], COCKPIT_DIR);

  for (const signal of ['SIGINT', 'SIGTERM'] as const) {
    process.on(signal, () => shutdown(0));
  }
}

main();
