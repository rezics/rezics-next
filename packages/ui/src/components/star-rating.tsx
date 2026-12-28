import { Star } from 'lucide-react';
import { startTransition, useRef, useState, type PointerEvent } from 'react';
import { cn } from '../utils.ts';

type Scale = Readonly<{ min: number; max: number; displayStep: number }>;
const standard: Scale = { min: 0, max: 20, displayStep: 1 };

function snap(value: number, { min, max, displayStep }: Scale, round = Math.round) {
  return Math.max(min, Math.min(max, min + round((value - min) / displayStep) * displayStep));
}

function typedUnits(raw: string, scale: Scale, unitsPerPoint: number) {
  const text = raw.normalize('NFKC').trim().replace(',', '.');
  if (!/^[+-]?(?:[0-9]+(?:[.][0-9]*)?|[.][0-9]+)$/.test(text)) return null;
  const value = Number(text);
  return Number.isFinite(value) ? snap(value * unitsPerPoint, scale) : null;
}

function selectScore(input: HTMLInputElement | null) {
  if (!input) return;
  input.focus({ preventScroll: true });
  input.select();
}

/** Standard scores use 20 quarter-stars. A custom question displays its own units, even on a 0–20 scale. */
export function StarRating({
  id,
  label,
  units,
  disabled = false,
  locale,
  unrated,
  scaleLabel,
  literalScale,
  onChange,
}: {
  id: string;
  label: string;
  units: number | null;
  disabled?: boolean;
  locale: string;
  unrated: string;
  scaleLabel: string;
  /** Validated integer bounds and step for a question whose displayed points equal its stored units. */
  literalScale?: Scale;
  onChange: (units: number | null) => void;
}) {
  const [preview, setPreview] = useState<number | null>(null);
  const [editing, setEditing] = useState<{ text: string; original: number | null } | null>(null);
  const returnFocus = useRef(false);
  const shown = editing ? (units ?? editing.original) : disabled ? units : (preview ?? units);
  const scale = literalScale ?? standard;
  const { min, max, displayStep } = scale;
  const unitsPerPoint = literalScale ? 1 : 2;
  const number = new Intl.NumberFormat(locale);
  const format = (value: number) => number.format(value / unitsPerPoint);
  const maximum = format(max);
  // Give each positive choice equal space. A scale of 1, 4, 7, 10 has four whole-star targets.
  const beforeFirst = min === 0 ? 0 : min - displayStep;
  const span = max - beforeFirst;
  const starCount = Math.min(5, span / displayStep);
  const filled = shown === null ? 0 : ((shown - beforeFirst) / span) * starCount;
  // Zero gets a full touch target on custom scales. It belongs to the same slider as the stars.
  const zero = !!literalScale && min === 0;
  const pointerUnits = (event: PointerEvent<HTMLInputElement>) => {
    const { left, width } = event.currentTarget.getBoundingClientRect();
    const fraction = (event.clientX - left) / width;
    const position = zero ? (fraction * (starCount + 1) - 1) / starCount : fraction;
    return snap(beforeFirst + position * span, scale, Math.ceil);
  };
  const choose = (next: number) => {
    setPreview(null);
    if (!disabled && next !== units) onChange(next);
  };
  const finish = (cancel: boolean, focus: boolean) => {
    if (!editing) return;
    if (!disabled && (cancel || typedUnits(editing.text, scale, unitsPerPoint) === null)) onChange(editing.original);
    returnFocus.current = focus;
    setEditing(null);
  };
  return (
    <div className="mx-auto w-full max-w-72 space-y-2 py-1" data-slot="star-rating" dir="ltr">
      <div className="relative flex h-14 items-center rounded-lg has-focus-visible:ring-2 has-focus-visible:ring-ring">
        {zero && (
          <span aria-hidden className="flex min-w-0 flex-1 justify-center">
            <span
              className={cn(
                'flex aspect-square w-3/4 max-w-10 items-center justify-center rounded-full border-2 text-xl font-semibold',
                shown === 0 ? 'border-brand bg-brand/10 text-brand' : 'border-muted-foreground text-muted-foreground',
              )}
            >
              {number.format(0)}
            </span>
          </span>
        )}
        {Array.from({ length: starCount }, (_, index) => {
          const fill = Math.max(0, Math.min(1, filled - index));
          return (
            <span key={index} aria-hidden className="flex min-w-0 flex-1 justify-center">
              <span
                className={cn(
                  'relative aspect-square w-3/4 max-w-10 motion-safe:transition-transform motion-safe:duration-150 motion-safe:ease-out',
                  Math.ceil(filled) === index + 1 && 'motion-safe:scale-115',
                )}
              >
                <Star className="size-full fill-current text-muted-foreground" fillOpacity={0.12} strokeWidth={1.5} />
                <Star
                  className="absolute inset-0 size-full fill-current text-brand"
                  strokeWidth={1.5}
                  style={{ clipPath: 'inset(0 ' + (1 - fill) * 100 + '% 0 0)' }}
                />
              </span>
            </span>
          );
        })}
        <input
          id={id}
          type="range"
          name="units"
          min={min}
          max={max}
          step={displayStep}
          value={units ?? min}
          aria-label={label}
          aria-describedby={id + '-hint'}
          aria-valuenow={units ?? min}
          aria-valuetext={units === null ? unrated : format(units) + ' / ' + maximum}
          disabled={disabled}
          className="absolute inset-0 m-0 size-full cursor-pointer touch-pan-y opacity-0 disabled:cursor-default"
          onChange={(event) => choose(event.currentTarget.valueAsNumber)}
          onKeyDown={(event) => {
            const key = event.key;
            const current = units ?? beforeFirst;
            let next: number;
            if (key === 'Home') next = min;
            else if (key === 'End') next = max;
            else if (key === 'ArrowRight' || key === 'ArrowUp') next = Math.min(max, current + displayStep);
            else if (key === 'ArrowLeft' || key === 'ArrowDown') next = Math.max(min, current - displayStep);
            else return;
            event.preventDefault();
            choose(next);
          }}
          onPointerDown={(event) => {
            if (disabled || !event.isPrimary || event.button !== 0) return;
            // Use the full row, independent of browser thumb insets. A vertical scroll cancels the preview.
            event.preventDefault();
            event.currentTarget.focus({ preventScroll: true });
            event.currentTarget.setPointerCapture(event.pointerId);
            setPreview(pointerUnits(event));
          }}
          onPointerMove={(event) => {
            if (
              !disabled &&
              (event.currentTarget.hasPointerCapture(event.pointerId) ||
                (event.pointerType === 'mouse' && event.buttons === 0))
            )
              setPreview(pointerUnits(event));
          }}
          onPointerUp={(event) => {
            if (event.currentTarget.hasPointerCapture(event.pointerId)) choose(pointerUnits(event));
          }}
          onPointerLeave={(event) => {
            if (!event.currentTarget.hasPointerCapture(event.pointerId)) setPreview(null);
          }}
          onPointerCancel={() => setPreview(null)}
          onLostPointerCapture={() => setPreview(null)}
          onBlur={() => setPreview(null)}
        />
      </div>
      <div
        className={cn(
          'flex min-h-11 flex-wrap items-center gap-x-2 tabular-nums',
          literalScale ? 'justify-between' : 'justify-center',
        )}
      >
        <span className={literalScale ? 'text-sm text-muted-foreground' : 'sr-only'} id={id + '-hint'}>
          {scaleLabel}
        </span>
        {editing && !disabled ? (
          <label className="inline-flex min-h-11 cursor-text items-baseline gap-0.5 py-1.5">
            <input
              ref={selectScore}
              type="text"
              inputMode="decimal"
              autoComplete="off"
              aria-label={label}
              aria-describedby={id + '-hint'}
              className="w-auto max-w-32 min-w-[1ch] appearance-none field-sizing-content border-0 bg-transparent p-0 text-end text-2xl font-semibold outline-none focus:ring-0"
              size={Math.max(1, editing.text.length)}
              value={editing.text}
              onChange={(event) => {
                const text = event.currentTarget.value;
                setEditing({ ...editing, text });
                // Keep Save in sync so a click can finish the edit and save in one motion.
                onChange(typedUnits(text, scale, unitsPerPoint));
              }}
              // Leave the input mounted while the dialog hands focus to the next control.
              onBlur={() => startTransition(() => finish(false, false))}
              onKeyDown={(event) => {
                if (event.nativeEvent.isComposing || (event.key !== 'Enter' && event.key !== 'Escape')) return;
                event.preventDefault();
                event.stopPropagation();
                finish(event.key === 'Escape', true);
              }}
            />
            <span aria-hidden className="text-sm text-muted-foreground">
              /{maximum}
            </span>
          </label>
        ) : (
          <button
            type="button"
            data-slot="rating-control-value"
            aria-describedby={id + '-hint'}
            ref={(button) => {
              if (!button || !returnFocus.current) return;
              returnFocus.current = false;
              button.focus({ preventScroll: true });
            }}
            disabled={disabled}
            className="group/score inline-flex min-h-11 cursor-text items-baseline gap-0.5 px-3 py-1.5 focus-visible:outline-none disabled:cursor-default"
            onClick={() => {
              setPreview(null);
              setEditing({ text: units === null ? '' : format(units), original: units });
            }}
          >
            {shown === null ? (
              <span className="self-center text-sm text-muted-foreground underline-offset-4 group-focus-visible/score:underline">
                {unrated}
              </span>
            ) : (
              <>
                <strong className="text-2xl font-semibold decoration-1 underline-offset-4 group-focus-visible/score:underline">
                  {format(shown)}
                </strong>
                <span className="text-sm text-muted-foreground">/{maximum}</span>
              </>
            )}
          </button>
        )}
      </div>
    </div>
  );
}
