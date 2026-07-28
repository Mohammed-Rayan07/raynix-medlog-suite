// The agent bridge: a loopback JSON API in front of the REAL agents.
//
// Why a separate process instead of Next.js API routes: every agent and adapter
// in this repo is CommonJS Node code that resolves fixtures, the mock store and
// .env through __dirname. A bundler rewrites __dirname, so bundling them would
// break fixture loading and silently point the store somewhere else. Here they
// run under the same tsx runtime the demo scripts use — identical behaviour, no
// drift. The Next app proxies /api/agent/* to this port.
//
// Run:  npm run cockpit:server     (or via npm run cockpit, which starts both)
import * as http from 'node:http';
import { MODE } from '../../shared/config/env';
import { registerDeskMockLlm } from '../../agents/01-complaint-delivery-desk/index';
import { registerInvoiceMockLlm } from '../../agents/02-invoice-matching/index';
import { registerReportMockLlm } from '../../agents/03-report-builder/index';
import { registerCheckinMockLlm } from '../../agents/04-driver-checkin/index';
import { loadAgentFixture as loadLiveStatusFixture } from '../../agents/06-live-status/config';
import * as llm from '../../shared/adapters/llm';
import { createRequestListener, type Route } from './http';
import { p1MockLlm } from './presets/p1';
import { p2MockLlm } from './presets/p2';
import { p4MockLlm } from './presets/p4';
import { p6MockLlm } from './presets/p6';
import { commonRoutes } from './routes/common';
import { p1Routes } from './routes/p1';
import { p2Routes } from './routes/p2';
import { p3Routes } from './routes/p3';
import { p4Routes } from './routes/p4';
import { p5Routes } from './routes/p5';
import { p6Routes } from './routes/p6';
import { p7Routes } from './routes/p7';
import { p8Routes } from './routes/p8';

const PORT = Number(process.env['BRIDGE_PORT'] ?? 4310);

const routes: Route[] = [
  ...commonRoutes,
  ...p1Routes,
  ...p2Routes,
  ...p3Routes,
  ...p4Routes,
  ...p5Routes,
  ...p6Routes,
  ...p7Routes,
  ...p8Routes,
];

function main(): void {
  // Hard safety rail: the cockpit is a synthetic-data demo. It refuses to drive
  // the agents against live credentials, whatever .env says.
  if (MODE !== 'mock') {
    console.error(
      `[bridge] Refusing to start: MODE=${MODE}. The cockpit only runs against synthetic data — set MODE=mock in .env.`
    );
    process.exit(1);
  }

  // Each agent's canned Claude outputs for its own fixtures, registered through
  // the adapter's public registerMockResponses API — the same call every demo
  // makes. P6 is deliberately NOT registered here: its plug-in registration is
  // one-way, so its before/after story runs in a fresh child process.
  registerDeskMockLlm();
  registerInvoiceMockLlm();
  registerReportMockLlm();
  registerCheckinMockLlm();

  // P6's canned model output is registered here, but its status TOOL is not:
  // registerStatusTool() is one-way, so this process stays the honest "before"
  // (a desk with no live data source) and every "after" call runs in a fresh
  // child process. Registering the model output separately is exactly what the
  // P6 demo does, so both halves of the comparison get the same Claude output.
  llm.registerMockResponses(loadLiveStatusFixture<Record<string, string>>('llm_responses.json'));

  // The cockpit's own presets, registered through the same public API: canned
  // model output for cockpit-local demo messages. Agent logic is untouched.
  llm.registerMockResponses({ ...p1MockLlm, ...p2MockLlm, ...p4MockLlm, ...p6MockLlm });

  const server = http.createServer(createRequestListener(routes));
  server.listen(PORT, '127.0.0.1', () => {
    console.log(`[bridge] Agent bridge listening on http://127.0.0.1:${PORT} (MODE=${MODE})`);
    console.log(`[bridge] ${routes.length} routes mounted.`);
  });
}

main();
