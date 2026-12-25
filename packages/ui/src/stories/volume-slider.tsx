import { useId, useState } from 'react';
import { useLocale } from '@rezics/ui/locale';
import { Slider } from '@rezics/ui/shadcn/slider';

export function Volume({
  disabled,
  orientation,
  label = 'Volume',
  muted = 'Muted',
}: {
  disabled?: boolean;
  orientation?: 'vertical' | 'horizontal';
  label?: string;
  muted?: string;
}) {
  const id = useId();
  const { locale } = useLocale();
  const [volume, setVolume] = useState(40);
  const text =
    volume === 0
      ? muted
      : new Intl.NumberFormat(locale, { style: 'unit', unit: 'percent', unitDisplay: 'narrow' }).format(volume);
  const vertical = orientation === 'vertical';
  return (
    <div className={vertical ? 'grid w-fit justify-items-center gap-3' : 'grid w-full max-w-sm gap-3'}>
      <div className="flex w-full justify-between gap-2 text-sm font-medium">
        <span id={id}>{label}</span>
        <output aria-hidden="true" className="tabular-nums">
          {text}
        </output>
      </div>
      <div className={vertical ? 'h-48' : undefined}>
        <Slider
          aria-labelledby={id}
          disabled={disabled}
          orientation={orientation}
          thumbProps={{ 'aria-valuetext': text }}
          value={[volume]}
          onValueChange={(next) => setVolume(typeof next === 'number' ? next : next[0]!)}
        />
      </div>
    </div>
  );
}
