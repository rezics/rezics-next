import { Minus, Plus, Star } from 'lucide-react';
import { useState, type PointerEvent } from 'react';
import { Button } from '@rezics/ui/shadcn/button';
import { cn } from '../utils.ts';

const stars = [0, 1, 2, 3, 4] as const;
const quarters = stars.length * 4;

function pointerUnits(event: PointerEvent<HTMLInputElement>) {
  const { left, width } = event.currentTarget.getBoundingClientRect();
  const fraction = (event.clientX - left) / width;
  return Math.max(0, Math.min(quarters, Math.ceil(fraction * quarters)));
}

/** The standard work scale has 20 quarter-stars. Zero is a vote and null is unrated. */
export function StarRating({
  id,
  label,
  units,
  disabled = false,
  locale,
  unrated,
  decrease,
  increase,
  onChange,
}: {
  id: string;
  label: string;
  units: number | null;
  disabled?: boolean;
  locale: string;
  unrated: string;
  decrease: string;
  increase: string;
  onChange: (units: number) => void;
}) {
  const [preview, setPreview] = useState<number | null>(null);
  const shown = disabled ? units : (preview ?? units);
  const number = new Intl.NumberFormat(locale);
  const score = (value: number) => number.format(value / 2) + ' / ' + number.format(10);
  const choose = (next: number) => {
    setPreview(null);
    if (!disabled && next !== units) onChange(next);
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
          aria-valuetext={units === null ? unrated : score(units)}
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
      <div className="flex items-center justify-center gap-3">
        <Button
          type="button"
          size="icon"
          variant="outline"
          className="pointer-coarse:size-11"
          aria-label={units === null ? score(0) : decrease}
          disabled={disabled || units === 0}
          onClick={() => choose(units === null ? 0 : units - 1)}
        >
          {units === null ? number.format(0) : <Minus aria-hidden />}
        </Button>
        <output
          data-slot="rating-control-value"
          htmlFor={id}
          aria-live={preview === null ? 'polite' : 'off'}
          className="min-w-0 basis-28 text-center font-medium tabular-nums wrap-anywhere"
        >
          {shown === null ? (
            <span dir="auto" className="text-sm text-muted-foreground">
              {unrated}
            </span>
          ) : (
            <>
              <strong className="text-2xl font-semibold">{number.format(shown / 2)}</strong>
              <span className="text-sm text-muted-foreground"> / {number.format(10)}</span>
            </>
          )}
        </output>
        <Button
          type="button"
          size="icon"
          variant="outline"
          className="pointer-coarse:size-11"
          aria-label={increase}
          disabled={disabled || units === quarters}
          onClick={() => choose((units ?? 0) + 1)}
        >
          <Plus aria-hidden />
        </Button>
      </div>
    </div>
  );
}
