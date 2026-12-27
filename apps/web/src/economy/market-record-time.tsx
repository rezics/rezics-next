// Spot returns microseconds. Date and Intl keep only the first three fractional digits.
export function marketRecordTime(time: string, locale: string, timeZone?: string) {
  const fraction = /\.(\d+)/.exec(time)?.[1];
  const formatter = new Intl.DateTimeFormat(locale, {
    year: 'numeric',
    month: 'short',
    day: 'numeric',
    hour: 'numeric',
    minute: '2-digit',
    second: '2-digit',
    ...(fraction && { fractionalSecondDigits: 3 as const }),
    timeZoneName: 'shortOffset',
    ...(timeZone ? { timeZone } : {}),
  });
  return formatter
    .formatToParts(new Date(time))
    .map(({ type, value }) => (type === 'fractionalSecond' ? value + (fraction?.slice(3) ?? '') : value))
    .join('');
}

export function MarketRecordTime({ time, locale, timeZone }: { time: string; locale: string; timeZone?: string }) {
  return (
    <time className="tabular-nums" dateTime={time}>
      {marketRecordTime(time, locale, timeZone)}
    </time>
  );
}
