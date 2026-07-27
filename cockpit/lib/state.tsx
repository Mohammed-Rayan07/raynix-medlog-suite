'use client';

// Cockpit-wide state: language (+ RTL), simulation speed, the simulated clock,
// bridge health, and the live KPI event stream that mirrors what the agents'
// logger actually appended.
import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from 'react';
import { api, BridgeError } from './api';
import { isRtl } from './i18n';
import type { Health, KpiEvent, Language } from './types';

const MAX_FEED = 250;
const POLL_MS = 1500;

export interface CockpitContextValue {
  lang: Language;
  setLang: (lang: Language) => void;
  rtl: boolean;
  /** Animation speed multiplier — presentation only, never the agent call. */
  speed: number;
  setSpeed: (speed: number) => void;
  /** ISO timestamp handed to the agents as "now". */
  clock: string;
  setClock: (iso: string) => void;
  health: Health | null;
  bridgeError: string | null;
  events: KpiEvent[];
  mergeEvents: (events: KpiEvent[]) => void;
  refreshEvents: () => Promise<void>;
  /** Speed-scaled delay for staged reveals. */
  pause: (ms: number) => Promise<void>;
}

const CockpitContext = createContext<CockpitContextValue | null>(null);

export function CockpitProvider({ children }: { children: ReactNode }): ReactNode {
  const [lang, setLang] = useState<Language>('en');
  const [speed, setSpeed] = useState(1);
  const [clock, setClock] = useState('2026-07-12T07:00:00Z');
  const [health, setHealth] = useState<Health | null>(null);
  const [bridgeError, setBridgeError] = useState<string | null>(null);
  const [events, setEvents] = useState<KpiEvent[]>([]);
  const cursor = useRef(0);

  // Reflect language on <html> so RTL, fonts and logical properties all follow.
  useEffect(() => {
    document.documentElement.lang = lang;
    document.documentElement.dir = isRtl(lang) ? 'rtl' : 'ltr';
  }, [lang]);

  useEffect(() => {
    let alive = true;
    api
      .health()
      .then((h) => {
        if (!alive) return;
        setHealth(h);
        setBridgeError(null);
        setClock(h.defaultClock);
        cursor.current = h.kpiEvents;
      })
      .catch((err: unknown) => {
        if (alive) setBridgeError(err instanceof BridgeError ? err.message : String(err));
      });
    return () => {
      alive = false;
    };
  }, []);

  const mergeEvents = useCallback((incoming: KpiEvent[]) => {
    if (incoming.length === 0) return;
    setEvents((current) => {
      const seen = new Set(current.map((e) => e.id));
      const fresh = incoming.filter((e) => !seen.has(e.id));
      if (fresh.length === 0) return current;
      return [...current, ...fresh].slice(-MAX_FEED);
    });
  }, []);

  const refreshEvents = useCallback(async () => {
    try {
      const { total, events: fresh } = await api.kpiEvents(cursor.current);
      // A tab reset truncates the log; rewind rather than miss everything after.
      cursor.current = total < cursor.current ? total : cursor.current + fresh.length;
      mergeEvents(fresh);
      setBridgeError(null);
    } catch (err: unknown) {
      setBridgeError(err instanceof BridgeError ? err.message : String(err));
    }
  }, [mergeEvents]);

  useEffect(() => {
    const timer = setInterval(() => {
      void refreshEvents();
    }, POLL_MS);
    return () => clearInterval(timer);
  }, [refreshEvents]);

  const pause = useCallback(
    (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, Math.max(0, ms / speed))),
    [speed]
  );

  const value = useMemo<CockpitContextValue>(
    () => ({
      lang,
      setLang,
      rtl: isRtl(lang),
      speed,
      setSpeed,
      clock,
      setClock,
      health,
      bridgeError,
      events,
      mergeEvents,
      refreshEvents,
      pause,
    }),
    [lang, speed, clock, health, bridgeError, events, mergeEvents, refreshEvents, pause]
  );

  return <CockpitContext.Provider value={value}>{children}</CockpitContext.Provider>;
}

export function useCockpit(): CockpitContextValue {
  const ctx = useContext(CockpitContext);
  if (ctx === null) throw new Error('useCockpit must be used inside <CockpitProvider>');
  return ctx;
}
