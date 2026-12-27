import { useId, useRef, type KeyboardEvent, type ReactNode } from 'react';
import { cx } from '../utilities/cx.ts';

/** On/off switch with a visible label (role="switch"). */
export function Toggle({ checked, onChange, label, description, disabled }: { checked: boolean; onChange: (v: boolean) => void; label: string; description?: ReactNode; disabled?: boolean }) {
  const id = useId();
  return (
    <div className="flex min-h-11 items-start justify-between gap-4 py-1">
      <div className="min-w-0">
        <label htmlFor={id} className="text-sm text-ink">
          {label}
        </label>
        {description ? <p className="mt-0.5 text-[13px] leading-snug text-muted">{description}</p> : null}
      </div>
      <button
        id={id}
        type="button"
        role="switch"
        aria-checked={checked}
        disabled={disabled}
        onClick={() => onChange(!checked)}
        className={cx(
          'relative mt-0.5 inline-flex h-7 w-12 shrink-0 items-center rounded-full border transition-colors duration-150 disabled:opacity-50',
          checked ? 'border-mint/60 bg-mint/25' : 'border-line-strong bg-surface-3',
        )}
      >
        <span aria-hidden className={cx('absolute size-5 rounded-full transition-transform duration-150 ease-civis', checked ? 'translate-x-6 bg-mint' : 'translate-x-1 bg-muted')} />
        <span className="sr-only">{checked ? 'On' : 'Off'}</span>
      </button>
    </div>
  );
}

export interface SegmentOption<T extends string> {
  readonly value: T;
  readonly label: string;
  readonly hint?: string;
}

/** Single choice as a radio group; arrow keys move between options. */
export function SegmentedControl<T extends string>({ options, value, onChange, label, className }: { options: readonly SegmentOption<T>[]; value: T; onChange: (v: T) => void; label: string; className?: string }) {
  const refs = useRef<(HTMLButtonElement | null)[]>([]);
  const onKey = (e: KeyboardEvent, i: number) => {
    const delta = e.key === 'ArrowRight' || e.key === 'ArrowDown' ? 1 : e.key === 'ArrowLeft' || e.key === 'ArrowUp' ? -1 : 0;
    if (!delta) return;
    e.preventDefault();
    const next = (i + delta + options.length) % options.length;
    const opt = options[next];
    if (opt) {
      onChange(opt.value);
      refs.current[next]?.focus();
    }
  };
  return (
    <div role="radiogroup" aria-label={label} className={cx('inline-flex rounded-[11px] border border-line bg-surface-2 p-1', className)}>
      {options.map((o, i) => {
        const selected = o.value === value;
        return (
          <button
            key={o.value}
            ref={(el) => {
              refs.current[i] = el;
            }}
            type="button"
            role="radio"
            aria-checked={selected}
            tabIndex={selected ? 0 : -1}
            title={o.hint}
            onClick={() => onChange(o.value)}
            onKeyDown={(e) => onKey(e, i)}
            className={cx('min-h-10 flex-1 rounded-[8px] px-3 text-[13px] font-medium transition-colors', selected ? 'bg-surface-3 text-ink shadow-[0_0_0_1px_var(--color-line-strong)]' : 'text-muted hover:text-ink')}
          >
            {o.label}
          </button>
        );
      })}
    </div>
  );
}

/**
 * A 0–100 value with a label. Exposed as role="meter" with the numeric value, so the bar colour
 * is never the only signal. An optional target draws a tick and is announced.
 */
export function Meter({ label, value, color = 'var(--color-mint)', target, compact = false, valueText }: { label: string; value: number; color?: string; target?: number; compact?: boolean; valueText?: string }) {
  const clamped = Math.min(100, Math.max(0, value));
  return (
    <div
      role="meter"
      aria-label={label}
      aria-valuemin={0}
      aria-valuemax={100}
      aria-valuenow={Math.round(value * 10) / 10}
      aria-valuetext={valueText ?? `${value.toFixed(1)} of 100${target !== undefined ? `, target ${target}` : ''}`}
      className={cx('relative w-full overflow-hidden rounded-full bg-white/[0.07]', compact ? 'h-1' : 'h-1.5')}
    >
      <div className="absolute inset-y-0 left-0 rounded-full transition-[width] duration-500 ease-civis" style={{ width: `${clamped}%`, background: color }} />
      {target !== undefined ? <div aria-hidden className="absolute -inset-y-px w-0.5 rounded-full bg-ink/80" style={{ left: `calc(${Math.min(100, Math.max(0, target))}% - 1px)` }} /> : null}
    </div>
  );
}
