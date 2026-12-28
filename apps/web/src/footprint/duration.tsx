import { useState } from 'react';
import { Input } from '@rezics/ui/shadcn/input';
import { m } from '../paraglide/messages.js';

// A day can have no measurement. An explicit zero in either field still records one.
export function DurationFields({
  seconds,
  required,
  disabled,
}: {
  seconds: number | undefined;
  required: boolean;
  disabled: boolean;
}) {
  const [minutes, setMinutes] = useState(seconds === undefined ? '' : String(Math.floor(seconds / 60)));
  const [remainder, setRemainder] = useState(seconds === undefined || seconds % 60 === 0 ? '' : String(seconds % 60));
  return (
    <div className="grid min-w-0 grid-cols-2 gap-2">
      <label className="grid min-w-0 gap-1">
        {m.footprint_review_minutes()}
        <Input
          type="number"
          name="minutes"
          min="0"
          max="44640"
          required={required && !remainder}
          value={minutes}
          onChange={(event) => setMinutes(event.target.value)}
          disabled={disabled}
        />
      </label>
      <label className="grid min-w-0 gap-1">
        {m.footprint_review_seconds()}
        <Input
          type="number"
          name="seconds"
          min="0"
          max={Number(minutes) === 44640 ? 0 : 59}
          value={remainder}
          onChange={(event) => setRemainder(event.target.value)}
          disabled={disabled}
        />
      </label>
    </div>
  );
}
