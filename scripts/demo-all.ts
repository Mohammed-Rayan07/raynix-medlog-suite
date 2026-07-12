// Final sweep — runs every unit's demo (Step 0 + P1–P8) in priority order,
// each in its own process exactly as `npm run demo:*` would, and summarizes.
// Keeps going after a failure so one red demo doesn't hide the rest.
// Run with: npm run demo:all
import { spawnSync } from 'node:child_process';
import * as path from 'node:path';

const DEMOS: { name: string; script: string }[] = [
  { name: 'Step 0 — shared foundation', script: 'scripts/demo-foundation.ts' },
  { name: 'P1 — Complaint & Delivery Desk', script: 'agents/01-complaint-delivery-desk/demo.ts' },
  { name: 'P2 — Invoice Matching', script: 'agents/02-invoice-matching/demo.ts' },
  { name: 'P3 — Report Builder', script: 'agents/03-report-builder/demo.ts' },
  { name: 'P4 — Driver Check-in & Delay', script: 'agents/04-driver-checkin/demo.ts' },
  { name: 'P5 — Stock-Out Early-Warning', script: 'agents/05-stockout-warning/demo.ts' },
  { name: 'P6 — Live Stock & Delivery Status', script: 'agents/06-live-status/demo.ts' },
  { name: 'P7 — Pre-Audit Prep', script: 'agents/07-preaudit-prep/demo.ts' },
  { name: 'P8 — Recall & Ack Tracker', script: 'agents/08-recall-tracker/demo.ts' },
];

const repoRoot = path.resolve(__dirname, '..');
const tsxCli = path.join(repoRoot, 'node_modules', 'tsx', 'dist', 'cli.mjs');

const results: { name: string; ok: boolean; seconds: number }[] = [];

for (const demo of DEMOS) {
  console.log(`\n${'█'.repeat(64)}`);
  console.log(`█ ${demo.name}`);
  console.log('█'.repeat(64));
  const started = Date.now();
  const run = spawnSync(process.execPath, [tsxCli, demo.script], {
    cwd: repoRoot,
    stdio: 'inherit',
  });
  results.push({ name: demo.name, ok: run.status === 0, seconds: (Date.now() - started) / 1000 });
}

console.log(`\n${'═'.repeat(64)}`);
console.log('FINAL SWEEP SUMMARY');
console.log('═'.repeat(64));
for (const r of results) {
  console.log(`  ${r.ok ? '✅' : '❌'} ${r.name.padEnd(36)} ${r.seconds.toFixed(1)}s`);
}
const failedCount = results.filter((r) => !r.ok).length;
if (failedCount === 0) {
  console.log(`\n✅ ALL ${results.length} DEMOS GREEN — the whole suite runs end-to-end in MODE=mock.`);
} else {
  console.error(`\n❌ ${failedCount} of ${results.length} demo(s) failed.`);
}
process.exit(failedCount === 0 ? 0 : 1);
