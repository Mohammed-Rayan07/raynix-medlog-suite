'use client';

// One hook for "call a real agent and show what it did": tracks busy state,
// surfaces bridge errors, keeps the last envelope for the trace panel, and
// pushes the run's KPI events straight into the live feed.
import { useCallback, useState } from 'react';
import { BridgeError } from './api';
import { useCockpit } from './state';
import type { RunEnvelope } from './types';

export interface AgentRunState {
  busy: boolean;
  error: string | null;
  last: RunEnvelope<unknown> | null;
  run: <T>(call: () => Promise<RunEnvelope<T>>) => Promise<RunEnvelope<T> | null>;
  clearError: () => void;
}

export function useAgentRun(): AgentRunState {
  const { mergeEvents } = useCockpit();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [last, setLast] = useState<RunEnvelope<unknown> | null>(null);

  const run = useCallback(
    async <T,>(call: () => Promise<RunEnvelope<T>>): Promise<RunEnvelope<T> | null> => {
      setBusy(true);
      setError(null);
      try {
        const envelope = await call();
        setLast(envelope as RunEnvelope<unknown>);
        mergeEvents(envelope.kpiEvents);
        return envelope;
      } catch (err: unknown) {
        setError(err instanceof BridgeError ? err.message : String(err));
        return null;
      } finally {
        setBusy(false);
      }
    },
    [mergeEvents]
  );

  return { busy, error, last, run, clearError: () => setError(null) };
}
