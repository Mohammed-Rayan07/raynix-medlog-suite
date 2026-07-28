# Operations Cockpit

A local web cockpit for the suite: one tab per agent, each with a live simulator. Start it from the repo root:

```bash
npm run cockpit          # bridge + UI (http://localhost:3210)
npm run cockpit:server   # the bridge alone (127.0.0.1:4310)
```

It adds no behaviour. Every panel is the output of calling the agents' own exported functions in `MODE=mock`.

## Two processes, on purpose

```
browser ──► Next.js UI (3210) ──rewrite──► agent bridge (4310) ──► the real agents (tsx)
```

The agents and adapters are CommonJS Node code that resolves fixtures, the mock store and `.env` through `__dirname`. A bundler rewrites `__dirname`, so bundling them would break fixture loading and silently point the store somewhere else. The bridge therefore runs them under the same `tsx` runtime the demo scripts use, and the UI never imports agent code — only its types.

The bridge exits immediately unless `MODE=mock`.

## The capture envelope

Every simulator action is one real agent call, wrapped by `server/runtime.ts`:

```ts
{ result, outbound, kpiEvents, logs, latencyMs, mode }
```

- `result` — the agent function's own return value, untouched
- `outbound` — the WhatsApp/email messages the mock adapters emitted, captured by tapping `console` during the call (the mock branches log every send in a fixed format)
- `kpiEvents` — the exact delta appended to `data/kpi_events.jsonl` by this call
- `logs` — the agent's own console trace, shown in the trace drawer
- `latencyMs` — measured wall time of the agent call

Tapping the console is used rather than wrapping the adapter exports because the TypeScript runtime emits getter-only, non-configurable module exports — and nothing in `shared/` may change for the cockpit's sake.

Runs are serialized: they share one console, one JSON store and one KPI log, exactly as the demos do.

## P6 and the one-way plug-in

`registerStatusTool()` has no unregister, so a single long-lived process could never show the "before" state again. The bridge therefore never registers P6's tool — that is the honest "desk alone" — and each "plug-in on" call runs in a fresh child process (`server/child.ts` → `server/children/p6-run.ts`) that registers it, answers one message, prints its envelope and exits. P6's canned model output *is* registered in the bridge, exactly as its demo registers it before the tool, so both halves of the comparison get the same Claude output.

## Layout

```
server/            the agent bridge
  runtime.ts       capture envelope (console tap + KPI delta + latency)
  http.ts          tiny JSON router over node:http
  child.ts         fresh-process runs (P6)
  routes/          one file per agent + shared routes (health, KPI feed, artifacts)
  presets/         cockpit-local demo messages and their canned model output
lib/               API client, bilingual copy, cockpit state (language, clock, speed)
components/        channel chrome (WhatsApp, email, documents), charts, primitives
tabs/              P1–P8 simulators
```

## Adding a tab

1. A route file in `server/routes/` that calls the agent's exported functions inside `capture()`.
2. Mount it in `server/index.ts`.
3. A tab component in `tabs/` that renders `envelope.result` and `envelope.outbound` — never anything it made up itself.
4. Register it in `app/page.tsx`.

If the agent's mock adapters send email, pass the possible subjects as `subjectHints` so the console tap splits `"subject: body"` correctly.

## Honesty rules

The UI must always show which path the agent took. In `MODE=mock` the LLM answers only for messages with registered output, so presets exercise the full classify/draft path while free text takes the agent's real cautious path — the composer chip says which. Read-only panels are labelled as writing nothing. The MOCK MODE badge and the simulated clock are permanent fixtures of the shell.
