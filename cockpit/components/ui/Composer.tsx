'use client';

// The simulator composer: pick a preset or type your own, choose the channel,
// the outlet and (for presets) the language, then hand it to the real agent.
//
// The honesty chips matter: in MODE=mock the LLM answers only for messages that
// have canned output registered, so a preset runs the agent's full
// classify-and-draft path, while free text makes the agent fall back to its
// real human-handoff behaviour. The UI says which is happening, every time.
import clsx from 'clsx';
import { Send, Sparkles, UserRoundCheck } from 'lucide-react';
import type { ReactNode } from 'react';
import { t } from '../../lib/i18n';
import { useCockpit } from '../../lib/state';
import type { Channel, Preset } from '../../lib/types';
import { Button, Chip, SectionLabel, Segmented, Tooltip } from './primitives';

export function LlmChip({ fixture }: { fixture: boolean }): ReactNode {
  const { lang } = useCockpit();
  return (
    <Tooltip label={fixture ? t(lang, 'llmFixtureTip') : t(lang, 'cautiousPathTip')}>
      <Chip tone={fixture ? 'info' : 'warn'} className="cursor-help">
        {fixture ? <Sparkles className="size-3" /> : <UserRoundCheck className="size-3" />}
        {fixture ? t(lang, 'llmFixture') : t(lang, 'cautiousPath')}
      </Chip>
    </Tooltip>
  );
}

export function Composer({
  presets,
  selectedPresetId,
  onSelectPreset,
  text,
  onTextChange,
  channel,
  onChannelChange,
  channels = ['whatsapp', 'email'],
  outlets,
  outlet,
  onOutletChange,
  onSend,
  busy,
  sendLabel,
}: {
  presets: Preset[];
  selectedPresetId: string | null;
  onSelectPreset: (preset: Preset | null) => void;
  text: string;
  onTextChange: (text: string) => void;
  channel: Channel;
  onChannelChange: (channel: Channel) => void;
  channels?: Channel[];
  outlets?: string[];
  outlet?: string;
  onOutletChange?: (outlet: string) => void;
  onSend: () => void;
  busy: boolean;
  sendLabel?: string;
}): ReactNode {
  const { lang } = useCockpit();
  const selected = presets.find((preset) => preset.id === selectedPresetId) ?? null;

  return (
    <div className="space-y-3">
      <div>
        <SectionLabel>{t(lang, 'preset')}</SectionLabel>
        <div className="flex flex-wrap gap-1.5">
          {presets.map((preset) => {
            const active = preset.id === selectedPresetId;
            return (
              <button
                key={preset.id}
                type="button"
                onClick={() => onSelectPreset(preset)}
                className={clsx(
                  'flex items-center gap-1.5 rounded-xl border px-2.5 py-1.5 text-[11px] transition-all duration-150',
                  active
                    ? 'border-accent/50 bg-accent/12 text-accent'
                    : 'border-line bg-white/[0.02] text-ink-dim hover:border-accent/30 hover:text-ink'
                )}
              >
                <span className="rounded bg-white/8 px-1 py-px font-mono text-[9px] uppercase">
                  {preset.language}
                </span>
                {preset.label[lang]}
              </button>
            );
          })}
          <button
            type="button"
            onClick={() => onSelectPreset(null)}
            className={clsx(
              'rounded-xl border px-2.5 py-1.5 text-[11px] transition-all duration-150',
              selectedPresetId === null
                ? 'border-warn/50 bg-warn/10 text-warn'
                : 'border-line bg-white/[0.02] text-ink-dim hover:border-warn/40'
            )}
          >
            {t(lang, 'custom')}
          </button>
        </div>
      </div>

      {selected?.note !== undefined && (
        <p className="text-[11px] leading-relaxed text-muted">{selected.note[lang]}</p>
      )}

      <div className="relative">
        <textarea
          value={text}
          onChange={(event) => {
            onTextChange(event.target.value);
          }}
          rows={3}
          dir="auto"
          placeholder={lang === 'en' ? 'Write a customer message…' : 'اكتب رسالة عميل…'}
          className="scroll-slim w-full resize-y rounded-xl border border-line bg-white/[0.03] px-3 py-2.5 text-[13px] leading-relaxed text-ink placeholder:text-muted/70 focus:border-accent/45 focus:outline-none"
        />
        <span className="absolute end-2.5 bottom-2.5">
          <LlmChip fixture={selected !== null && selected.body === text && selected.llmFixture} />
        </span>
      </div>

      <div className="flex flex-wrap items-center gap-2">
        {channels.length > 1 && (
          <Segmented
            size="sm"
            value={channel}
            onChange={onChannelChange}
            options={channels.map((value) => ({
              value,
              label: value === 'whatsapp' ? t(lang, 'whatsapp') : t(lang, 'email'),
            }))}
          />
        )}

        {outlets !== undefined && outlets.length > 0 && (
          <label className="inline-flex items-center gap-2 rounded-xl border border-line bg-white/[0.03] px-2 py-1.5">
            <span className="text-[10px] tracking-wide text-muted uppercase">{t(lang, 'outlet')}</span>
            <select
              value={outlet}
              onChange={(event) => onOutletChange?.(event.target.value)}
              className="max-w-52 cursor-pointer bg-transparent text-[11px] text-ink-dim outline-none"
              dir="auto"
            >
              {outlets.map((name) => (
                <option key={name} value={name} className="bg-panel text-ink">
                  {name}
                </option>
              ))}
            </select>
          </label>
        )}

        <Button onClick={onSend} busy={busy} disabled={text.trim() === ''} className="ms-auto">
          <Send className="size-3.5" />
          {busy ? t(lang, 'running') : (sendLabel ?? t(lang, 'send'))}
        </Button>
      </div>
    </div>
  );
}
