import { Button } from '@rezics/ui/shadcn/button';
import { CheckIcon } from 'lucide-react';
import type { MouseEvent } from 'react';
import { m } from '../paraglide/messages.js';
import type { Days } from './activity';
import { dayLabel } from './format';

type Props = {
  days: Days;
  controls: string;
  busy?: boolean;
  onDays: (days: Days, event: MouseEvent) => void;
};

export function DurationSelector({ days, controls, busy = false, onDays }: Props) {
  return (
    <div className="flex flex-wrap gap-1 rounded-full bg-muted p-1" role="group" aria-label={m.rw_insights_periods()}>
      {(['7', '28'] as const).map((value) => (
        <Button
          key={value}
          type="button"
          aria-pressed={days === value}
          aria-controls={controls}
          disabled={busy}
          focusableWhenDisabled
          className="h-auto min-h-10 max-w-full whitespace-normal pointer-coarse:min-h-11"
          variant={days === value ? 'default' : 'ghost'}
          onClick={(event) => {
            if (!busy && days !== value) onDays(value, event);
          }}
        >
          {dayLabel(Number(value))}
        </Button>
      ))}
    </div>
  );
}

export function windowLabel(window: 'current' | 'previous') {
  return window === 'current' ? m.rw_activity_recent() : m.rw_insights_previous();
}

export function PeriodLabel({ period, selected }: { period: 'current' | 'previous'; selected: boolean }) {
  return (
    <span className="flex max-w-full items-center gap-1 wrap-anywhere">
      {windowLabel(period)}
      <CheckIcon aria-hidden className={'size-4 shrink-0' + (selected ? '' : ' invisible')} />
    </span>
  );
}
