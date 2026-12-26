/** Only operational facts needed by the comparison and its permitted destinations. */
export type Filing = {
  id: string;
  target: 'board' | 'thread' | 'post';
  createdAt: string;
  outcome: 'actioned' | 'dismissed' | 'withdrawn' | null;
  resolvedAt: string | null;
};
export type Publication = {
  id: string;
  createdAt: string;
  change: 'release' | 'withdrawal' | 'unclassified';
};
export type Days = '7' | '28';
export type RealmActivity = {
  kind: 'realm';
  id: string;
  title: string;
  observedAt: string;
  filings: Filing[];
  more: boolean;
  pending: { count: number; more: boolean; oldest: Pick<Filing, 'id' | 'createdAt'> | null };
};
export type BookSummary = { id: string; title: string | null; createdAt: string };
export type BookActivity = BookSummary & {
  kind: 'book';
  observedAt: string;
  changes: Publication[];
  more: boolean;
};
export type Activity = RealmActivity | BookActivity;
export type Measure = 'filed' | 'pending' | 'resolved' | 'changes' | 'releases' | 'withdrawals';
export type Count = { value: number; partial: boolean };
export type Period = { from: number; until: number };
export type Event =
  | { kind: 'filing' | 'resolution'; at: string; report: Filing }
  | { kind: 'publication'; at: string; revision: Publication };

const day = 86_400_000;

export function periods(observedAt: string, days: Days) {
  const until = Math.floor(Date.parse(observedAt) / day) * day;
  const duration = Number(days) * day;
  const from = until - duration;
  return { current: { from, until }, previous: { from: from - duration, until: from } };
}

export function inPeriod(at: string, period: Period) {
  const instant = Date.parse(at);
  return instant >= period.from && instant < period.until;
}

function summarize(activity: Activity, period: Period) {
  const events: Event[] = [];
  const measures = new Map<Measure, Count>();
  const add = (name: Measure, value: number, partial = activity.more) => measures.set(name, { value, partial });
  if (activity.kind === 'realm') {
    let filed = 0;
    let pending = 0;
    let resolved = 0;
    for (const report of activity.filings) {
      if (inPeriod(report.createdAt, period)) {
        filed++;
        if (report.outcome === null) pending++;
        events.push({ kind: 'filing', at: report.createdAt, report });
      }
      // A withdrawal is a reporter action. Count moderator decisions on their own dates.
      if (
        (report.outcome === 'actioned' || report.outcome === 'dismissed') &&
        report.resolvedAt &&
        inPeriod(report.resolvedAt, period)
      ) {
        resolved++;
        events.push({ kind: 'resolution', at: report.resolvedAt, report });
      }
    }
    add('filed', filed);
    add('pending', pending);
    add('resolved', resolved);
  } else {
    const changes = activity.changes.filter((change) => inPeriod(change.createdAt, period));
    const partial = activity.more || changes.some((change) => change.change === 'unclassified');
    add('changes', changes.length);
    add('releases', changes.filter((change) => change.change === 'release').length, partial);
    add('withdrawals', changes.filter((change) => change.change === 'withdrawal').length, partial);
    for (const revision of changes) events.push({ kind: 'publication', at: revision.createdAt, revision });
  }
  events.sort((a, b) => Date.parse(b.at) - Date.parse(a.at));
  return { period, measures, events };
}

export function comparison(activity: Activity, days: Days) {
  const { current, previous } = periods(activity.observedAt, days);
  return { current: summarize(activity, current), previous: summarize(activity, previous) };
}

export type Series = Publication['change'] | 'filing' | 'resolution';

export function series(event: Event): Series {
  return event.kind === 'publication' ? event.revision.change : event.kind;
}

/** Each segment represents dated events, never distinct cases or a measure such as pending now. */
export function dailyActivity({ period, events }: ReturnType<typeof summarize>) {
  const days = Array.from({ length: (period.until - period.from) / day }, (_, index) => ({
    from: period.from + index * day,
    until: period.from + (index + 1) * day,
    events: [] as Event[],
    segments: new Map<Series, number>(),
  }));
  for (const event of events) {
    const bucket = days[Math.floor((Date.parse(event.at) - period.from) / day)]!;
    const key = series(event);
    bucket.events.push(event);
    bucket.segments.set(key, (bucket.segments.get(key) ?? 0) + 1);
  }
  return days;
}
