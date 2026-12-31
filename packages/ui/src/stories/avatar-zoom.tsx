import { artworkUrl } from '../../../../fixtures/storybook/images.ts';
import { useId, useState } from 'react';
import { useLocale } from '@rezics/ui/locale';
import { Slider } from '@rezics/ui/shadcn/slider';

const percent = { style: 'unit', unit: 'percent', unitDisplay: 'narrow' } as const;
const observatory = artworkUrl('gallery-observatory');

export function AvatarZoom({ disabled, step = 10 }: { disabled?: boolean; step?: number }) {
  const id = useId();
  const { locale } = useLocale();
  const [zoom, setZoom] = useState(150);
  const number = new Intl.NumberFormat(locale, percent);
  return (
    <div className="grid w-full max-w-80 items-center gap-4 @xl:max-w-[34rem] @xl:grid-cols-[12rem_1fr] @xl:gap-8">
      <div className="aspect-square overflow-hidden rounded-md bg-muted">
        <img
          src={observatory}
          alt="Avatar preview of a mountain observatory at dusk"
          className="size-full object-cover object-[70%_50%]"
          style={{ transform: `scale(${zoom / 100})`, transformOrigin: '70% 50%' }}
        />
      </div>
      <div className="grid gap-1 @xl:gap-2">
        <div className="flex justify-between gap-2 text-sm font-medium">
          <span id={id}>Avatar zoom</span>
          <output aria-hidden="true" className="tabular-nums">
            {number.format(zoom)}
          </output>
        </div>
        <Slider
          aria-labelledby={id}
          disabled={disabled}
          locale={locale}
          format={percent}
          min={100}
          max={300}
          step={step}
          value={[zoom]}
          onValueChange={(next) => setZoom(typeof next === 'number' ? next : next[0]!)}
        />
        <div aria-hidden="true" className="flex justify-between text-xs tabular-nums text-muted-foreground">
          <span>{number.format(100)}</span>
          <span>{number.format(300)}</span>
        </div>
      </div>
    </div>
  );
}
