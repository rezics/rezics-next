export type Cadence = 'month' | 'year';

/** UTC anniversary, clamped to the last day of the target month. */
export function periodEnds(start: number, cadence: Cadence): number {
  const end = new Date(start);
  const day = end.getUTCDate();
  end.setUTCDate(1);
  end.setUTCMonth(end.getUTCMonth() + (cadence === 'month' ? 1 : 12) + 1, 0);
  end.setUTCDate(Math.min(day, end.getUTCDate()));
  return end.getTime();
}

/** A renewal settles just one period. Never take missed payments after that entire period elapsed. */
export function periodStatus(
  period: {
    startsAt: Date;
    endsAt: Date;
    cadence: Cadence;
    renewalConsent: boolean;
    cancelled: boolean;
  },
  now: Date,
) {
  const { startsAt, endsAt, cadence } = period;
  if (periodEnds(startsAt.getTime(), cadence) !== endsAt.getTime()) throw new Error('Invalid subscription period.');
  const nextEnd = new Date(periodEnds(endsAt.getTime(), cadence));
  const renewing = !period.cancelled && period.renewalConsent && now < nextEnd;
  return { active: now >= startsAt && now < endsAt, renewing, due: renewing && now >= endsAt, nextEnd };
}
