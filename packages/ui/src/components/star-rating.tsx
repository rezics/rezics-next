import { Star } from 'lucide-react';
import { startTransition, useRef, useState, type PointerEvent } from 'react';
import { cn } from '../utils.ts';

const stars = [0, 1, 2, 3, 4] as const;
const quarters = stars.length * 4;

function pointerUnits(event: PointerEvent<HTMLInputElement>) {
  const { left, width } = event.currentTarget.getBoundingClientRect();
  const fraction = (event.clientX - left) / width;
  return Math.max(0, Math.min(quarters, Math.ceil(fraction * quarters)));
}

function typedUnits(raw: string) {
  const text = raw.normalize('NFKC').trim().replace(',', '.');
  if (!/^[+-]?(?:[0-9]+(?:[.][0-9]*)?|[.][0-9]+)$/.test(text)) return null;
  const value = Number(text);
  return Number.isFinite(value) ? Math.max(0, Math.min(quarters, Math.round(value * 2))) : null;
}

function selectScore(input: HTMLInputElement | null) {
  if (!input) return;
  input.focus({ preventScroll: true });
  input.select();
}

/** The standard work scale has 20 quarter-stars. Zero is a vote and null is unrated. */
export function StarRating({
  id,
  label,
  units,
  disabled = false,
  locale,
  unrated,
  scaleLabel,
  onChange,
}: {
  id: string;
  label: string;
  units: number | null;
  disabled?: boolean;
  locale: string;
  unrated: string;
  scaleLabel: string;
  onChange: (units: number | null) => void;
}) {
  const [preview, setPreview] = useState<number | null>(null);
  const [editing, setEditing] = useState<{ text: string; original: number | null } | null>(null);
  const returnFocus = useRef(false);
  const shown = editing ? (units ?? editing.original) : disabled ? units : (preview ?? units);
  const number = new Intl.NumberFormat(locale);
  const displayed = shown === null ? '' : number.format(shown / 2);
  const maximum = number.format(10);
  const choose = (next: number) => {
    setPreview(null);
    if (!disabled && next !== units) onChange(next);
  };
  const finish = (cancel: boolean, focus: boolean) => {
    if (!editing) return;
    if (!disabled && (cancel || typedUnits(editing.text) === null)) onChange(editing.original);
    returnFocus.current = focus;
    setEditing(null);
  };
  return (
    <div className="mx-auto w-full max-w-72 space-y-2 py-1" data-slot="star-rating" dir="ltr">
      <div className="relative flex h-14 items-center rounded-lg has-focus-visible:ring-2 has-focus-visible:ring-ring">
        {stars.map((index) => {
          const fill = Math.max(0, Math.min(4, (shown ?? 0) - index * 4));
          return (
            <span key={index} aria-hidden className="flex w-1/5 justify-center">
              <span
                className={cn(
                  'relative aspect-square w-3/4 max-w-10 motion-safe:transition-transform motion-safe:duration-150 motion-safe:ease-out',
                  shown !== null && Math.ceil(shown / 4) === index + 1 && 'motion-safe:scale-115',
                )}
              >
                <Star className="size-full fill-current text-foreground opacity-20" strokeWidth={1.5} />
                <Star
                  className="absolute inset-0 size-full fill-current text-brand"
                  strokeWidth={1.5}
                  style={{ clipPath: 'inset(0 ' + (4 - fill) * 25 + '% 0 0)' }}
                />
              </span>
            </span>
          );
        })}
        <input
          id={id}
          type="range"
          name="units"
          min={0}
          max={quarters}
          step={1}
          value={units ?? 0}
          aria-label={label}
          aria-valuenow={units ?? 0}
          aria-valuetext={units === null ? unrated : number.format(units / 2) + ' / ' + maximum}
          disabled={disabled}
          className="absolute inset-0 m-0 size-full cursor-pointer touch-pan-y opacity-0 disabled:cursor-default"
          onChange={(event) => choose(event.currentTarget.valueAsNumber)}
          onKeyDown={(event) => {
            const key = event.key;
            const current = units ?? 0;
            let next: number;
            if (key === 'Home') next = 0;
            else if (key === 'End') next = quarters;
            else if (key === 'ArrowRight' || key === 'ArrowUp') next = Math.min(quarters, current + 1);
            else if (key === 'ArrowLeft' || key === 'ArrowDown') next = Math.max(0, current - 1);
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
      <div className="flex min-h-11 items-center justify-center tabular-nums">
        <span className="sr-only" id={id + '-hint'}>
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
                onChange(typedUnits(text));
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
            ref={(button) => {
              if (!button || !returnFocus.current) return;
              returnFocus.current = false;
              button.focus({ preventScroll: true });
            }}
            disabled={disabled}
            className="group/score inline-flex min-h-11 cursor-text items-baseline gap-0.5 px-3 py-1.5 focus-visible:outline-none disabled:cursor-default"
            onClick={() => {
              setPreview(null);
              setEditing({ text: units === null ? '' : number.format(units / 2), original: units });
            }}
          >
            {shown === null ? (
              <span className="self-center text-sm text-muted-foreground underline-offset-4 group-focus-visible/score:underline">
                {unrated}
              </span>
            ) : (
              <>
                <strong className="text-2xl font-semibold decoration-1 underline-offset-4 group-focus-visible/score:underline">
                  {displayed}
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
