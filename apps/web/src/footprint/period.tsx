import { useState } from 'react';
import { Button } from '@rezics/ui/shadcn/button';
import { Input } from '@rezics/ui/shadcn/input';
import { m } from '../paraglide/messages.js';
import { updatedFilters, type FootprintAddress } from './model';

function monthBounds(value: string) {
  if (!/^\d{4}-(0[1-9]|1[0-2])$/.test(value) || value < '0001-01' || value > '9999-11') return;
  const fromDay = value + '-01';
  const end = new Date(fromDay + 'T00:00:00Z');
  end.setUTCMonth(end.getUTCMonth() + 1);
  return { fromDay, beforeDay: end.toISOString().slice(0, 10) };
}

// The date of a play may precede its entry by months. Suggest the occurrence on screen.
export function ActivityMonth({
  address,
  occurrence,
  disabled,
  navigate,
}: {
  address: FootprintAddress;
  occurrence: string | undefined;
  disabled: boolean;
  navigate: (address: FootprintAddress) => Promise<void>;
}) {
  const [month, setMonth] = useState((address.fromDay ?? occurrence ?? '').slice(0, 7));
  const bounds = monthBounds(month);
  const applied = bounds && address.fromDay === bounds.fromDay && address.beforeDay === bounds.beforeDay;
  async function change(range: FootprintAddress) {
    await navigate(updatedFilters(address, range));
    if (document.activeElement === document.body || document.activeElement?.id === 'main-content')
      (document.getElementById('footprint-totals') ?? document.getElementById('footprint-timeline'))?.focus();
  }
  return (
    <form
      className="flex min-w-0 flex-wrap items-center gap-2 text-sm"
      onSubmit={(event) => {
        event.preventDefault();
        if (bounds && !applied && !disabled) void change(bounds);
      }}
    >
      <Input
        className="w-40 max-w-full"
        type="month"
        min="0001-01"
        max="9999-11"
        pattern="[0-9]{4}-(0[1-9]|1[0-2])"
        placeholder="YYYY-MM"
        aria-label={m.footprint_review_month()}
        value={month}
        disabled={disabled}
        onChange={(event) => setMonth(event.target.value)}
      />
      {!applied && (
        <Button type="submit" className="ui-control" variant="outline" disabled={disabled || !bounds}>
          {m.footprint_review_month()}
        </Button>
      )}
      {(address.fromDay || address.beforeDay) && (
        <Button
          type="button"
          variant="link"
          className="ui-control px-1"
          disabled={disabled}
          onClick={() => void change({ fromDay: undefined, beforeDay: undefined })}
        >
          {m.library_diary_all_time()}
        </Button>
      )}
    </form>
  );
}
