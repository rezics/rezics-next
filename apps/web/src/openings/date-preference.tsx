import { ChoiceField } from '@rezics/ui/choice-field';
import { useState } from 'react';
import { m } from '../paraglide/messages.js';
import { grid, help, instant, localInput, Text, value } from './shared';

type Scope = 'any' | 'month' | 'range';
type Bounds = { from?: number | undefined; until?: number | undefined };

// Create local limits independently. A calendar month can cross a year or a
// daylight-saving transition. The form translates each bound in its own zone.
function monthBounds(month: string) {
  const [year, n] = month.split('-').map(Number);
  if (!year || year < 1970 || !n || n > 12 || (year === 9999 && n === 12)) return { from: '', until: '' };
  const next = n === 12 ? year + 1 + '-01' : year + '-' + String(n + 1).padStart(2, '0');
  return { from: month + '-01T00:00', until: next + '-01T00:00' };
}

export function readDatePreference(data: FormData, zone: string): Bounds | null {
  const from = value(data, 'from') ? instant(data, 'from', zone) : undefined;
  const until = value(data, 'until') ? instant(data, 'until', zone) : undefined;
  if (
    (data.has('month') && (from === undefined || until === undefined)) ||
    (from !== undefined && !Number.isFinite(from)) ||
    (until !== undefined && !Number.isFinite(until)) ||
    (from !== undefined && until !== undefined && from >= until)
  )
    return null;
  return { ...(from === undefined ? {} : { from }), ...(until === undefined ? {} : { until }) };
}

export function DatePreference({
  initial,
  zone,
  editableZone = false,
  disabled,
  changed,
}: {
  initial: Bounds | undefined;
  zone: string;
  editableZone?: boolean;
  disabled: boolean;
  changed: () => void;
}) {
  const [range, setRange] = useState(() => ({
    from: localInput(initial?.from, zone),
    until: localInput(initial?.until, zone),
  }));
  const [month, setMonth] = useState(() => range.from.slice(0, 7));
  const limits = monthBounds(month);
  const [scope, setScope] = useState<Scope>(() =>
    !range.from && !range.until
      ? 'any'
      : range.from === limits.from && range.until === limits.until
        ? 'month'
        : 'range',
  );
  return (
    <div className="grid min-w-0 gap-3">
      <div className={grid}>
        <ChoiceField<Scope>
          label={m.opening_availability() + (editableZone ? '' : ' · ' + zone)}
          value={scope}
          disabled={disabled}
          wrap
          items={[
            { value: 'any', label: m.opening_any_time() },
            { value: 'month', label: m.opening_whole_month() },
            { value: 'range', label: m.opening_custom_range() },
          ]}
          onValueChange={(value) => {
            setScope(value);
            changed();
          }}
        />
        {scope === 'month' && (
          <>
            <Text
              type="month"
              name="month"
              min="1970-01"
              max="9999-11"
              pattern="[0-9]{4}-(0[1-9]|1[0-2])"
              placeholder="YYYY-MM"
              label={m.opening_choose_month()}
              defaultValue={month}
              onChange={(event) => setMonth(event.currentTarget.value)}
            />
            <input type="hidden" name="from" value={limits.from} />
            <input type="hidden" name="until" value={limits.until} />
          </>
        )}
      </div>
      {scope === 'month' && <p className={help}>{m.opening_month_help()}</p>}
      {scope === 'range' && (
        <>
          <div className={grid}>
            {(['from', 'until'] as const).map((key) => (
              <Text
                key={key}
                name={key}
                label={key === 'from' ? m.opening_start() : m.opening_end()}
                type="datetime-local"
                required={false}
                defaultValue={range[key]}
                onChange={(event) => setRange({ ...range, [key]: event.currentTarget.value })}
              />
            ))}
          </div>
          <p className={help}>{m.opening_interval()}</p>
        </>
      )}
    </div>
  );
}
