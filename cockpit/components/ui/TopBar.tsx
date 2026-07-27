'use client';

// Top bar: identity, the MOCK MODE badge, the (visual) Mock/Live switch, the
// simulated clock, animation speed, and the AR/EN toggle.
import { Activity, Clock, FlaskConical, Gauge, Languages } from 'lucide-react';
import type { ReactNode } from 'react';
import { t } from '../../lib/i18n';
import { useCockpit } from '../../lib/state';
import { Chip, Dot, Segmented, Tooltip } from './primitives';

/** Named moments in the fixture universe that make time-based logic visible. */
export const CLOCK_MOMENTS: { iso: string; label: { en: string; ar: string } }[] = [
  { iso: '2026-07-12T07:00:00Z', label: { en: '12 Jul · 07:00 — morning', ar: '١٢ يوليو · ٠٧:٠٠ — الصباح' } },
  { iso: '2026-07-12T08:00:00Z', label: { en: '12 Jul · 08:00 — check-in round', ar: '١٢ يوليو · ٠٨:٠٠ — جولة المتابعة' } },
  { iso: '2026-07-12T09:30:00Z', label: { en: '12 Jul · 09:30 — late morning', ar: '١٢ يوليو · ٠٩:٣٠ — قبل الظهر' } },
  { iso: '2026-07-13T02:00:00Z', label: { en: '13 Jul · 02:00 — 4h to recall deadline', ar: '١٣ يوليو · ٠٢:٠٠ — ٤ ساعات للموعد' } },
  { iso: '2026-07-13T07:00:00Z', label: { en: '13 Jul · 07:00 — recall deadline passed', ar: '١٣ يوليو · ٠٧:٠٠ — انتهى الموعد' } },
  { iso: '2026-07-13T10:00:00Z', label: { en: '13 Jul · 10:00 — desk follow-ups due', ar: '١٣ يوليو · ١٠:٠٠ — متابعات المكتب' } },
  { iso: '2026-07-31T05:00:00Z', label: { en: '31 Jul · 05:00 — month-end', ar: '٣١ يوليو · ٠٥:٠٠ — نهاية الشهر' } },
];

export function TopBar(): ReactNode {
  const { lang, setLang, speed, setSpeed, clock, setClock, health, bridgeError } = useCockpit();

  return (
    <header className="sticky top-0 z-40 border-b border-line bg-page/80 backdrop-blur-xl">
      <div className="mx-auto flex max-w-[1800px] flex-wrap items-center gap-x-4 gap-y-2 px-5 py-3">
        <div className="flex min-w-0 items-center gap-3">
          <span className="grid size-9 shrink-0 place-items-center rounded-xl bg-gradient-to-br from-accent/30 to-accent-2/10 ring-1 ring-accent/40">
            <Activity className="size-4.5 text-accent" strokeWidth={2.4} />
          </span>
          <div className="min-w-0">
            <h1 className="truncate text-sm font-semibold tracking-tight text-ink sm:text-[15px]">
              {t(lang, 'suiteTitle')}
            </h1>
            <p className="truncate text-start text-[11px] text-muted" dir="ltr">
              8 agents · {health?.mode === 'mock' ? 'MODE=mock' : `MODE=${health?.mode ?? '…'}`} ·{' '}
              {health === null ? '—' : `${health.kpiEvents} KPI events logged`}
            </p>
          </div>
        </div>

        <Tooltip label={t(lang, 'mockTooltip')}>
          <Chip tone="warn" className="cursor-help gap-2 px-2.5 py-1">
            <Dot tone="warn" pulse />
            <FlaskConical className="size-3.5" />
            {t(lang, 'mockBadge')}
          </Chip>
        </Tooltip>

        <div className="ms-auto flex flex-wrap items-center gap-x-3 gap-y-2">
          {bridgeError !== null && (
            <Chip tone="crit" className="max-w-80 truncate" >
              {t(lang, 'bridgeDown')}
            </Chip>
          )}

          {/* Mock/Live: visual only. Live is disabled by design. */}
          <Tooltip label={t(lang, 'liveDisabled')} side="bottom">
            <span className="inline-flex items-center gap-2">
              <Segmented
                size="sm"
                value="mock"
                onChange={() => undefined}
                disabledValues={['live']}
                options={[
                  { value: 'mock', label: t(lang, 'mock') },
                  { value: 'live', label: t(lang, 'live'), title: t(lang, 'liveDisabled') },
                ]}
              />
            </span>
          </Tooltip>

          <Tooltip label={t(lang, 'simClockTooltip')}>
            <label className="inline-flex cursor-help items-center gap-2 rounded-xl border border-line bg-white/[0.03] px-2 py-1">
              <Clock className="size-3.5 text-muted" />
              <span className="sr-only">{t(lang, 'simClock')}</span>
              <select
                value={clock}
                onChange={(event) => setClock(event.target.value)}
                className="max-w-56 cursor-pointer bg-transparent text-[11px] text-ink-dim outline-none"
              >
                {CLOCK_MOMENTS.map((moment) => (
                  <option key={moment.iso} value={moment.iso} className="bg-panel text-ink">
                    {moment.label[lang]}
                  </option>
                ))}
                {CLOCK_MOMENTS.every((moment) => moment.iso !== clock) && (
                  <option value={clock} className="bg-panel text-ink">
                    {clock}
                  </option>
                )}
              </select>
            </label>
          </Tooltip>

          <span className="inline-flex items-center gap-1.5">
            <Gauge className="size-3.5 text-muted" />
            <Segmented
              size="sm"
              value={speed}
              onChange={setSpeed}
              options={[
                { value: 0.5, label: '0.5×' },
                { value: 1, label: '1×' },
                { value: 2, label: '2×' },
                { value: 4, label: '4×' },
              ]}
            />
          </span>

          <span className="inline-flex items-center gap-1.5">
            <Languages className="size-3.5 text-muted" />
            <Segmented
              size="sm"
              value={lang}
              onChange={setLang}
              options={[
                { value: 'en', label: 'EN' },
                { value: 'ar', label: 'ع' },
              ]}
            />
          </span>
        </div>
      </div>
    </header>
  );
}
