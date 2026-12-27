import type { OpeningDefinition, OpeningPlanSummary } from '@rezics/openings';
import { Button } from '@rezics/ui/shadcn/button';
import { Check } from 'lucide-react';
import { useMemo, useState } from 'react';
import { action, activityLabel, heading, help, line, money, span, when } from '../openings/shared';
import { m } from '../paraglide/messages.js';
import { getLocale } from '../paraglide/runtime.js';
import { forecast, type Simulation, type Stage } from './scenario';

function blocked(plan: OpeningPlanSummary) {
  return plan.blockers.some((b) => b.kind !== 'shortfall');
}

function Ledger({ supply, plan }: { supply: OpeningDefinition; plan: OpeningPlanSummary }) {
  const price = (amount: number) => money(supply, amount);
  const rows = supply.activities.flatMap((activity) => {
    const line = plan.lines.find((l) => l.activityId === activity.id);
    return line ? [{ ...line, activity }] : [];
  });
  const issues = plan.blockers.flatMap((b) => {
    switch (b.kind) {
      case 'closed':
        return [m.economy_prediction_closed()];
      case 'past':
        return [m.economy_membership_expired()];
      case 'room':
        return [m.opening_room_conflict()];
      case 'resource':
        return [supply.resources.find((r) => r.id === b.resourceId)!.name + ' · ' + m.book_reader_step_unavailable()];
      case 'capacity':
        return [m.opening_capacity() + ' · ' + b.missing];
      case 'minimum': {
        const { activity, seats } = rows.find((r) => r.activityId === b.activityId)!;
        return [activity.room + ' · ' + m.opening_min() + ' · ' + seats + ' / ' + activity.min];
      }
      case 'empty':
        return [m.opening_empty_plan()];
      case 'shortfall':
        return [];
    }
  });
  return (
    <aside className="grid min-w-0 gap-3 rounded-2xl bg-muted/55 p-4 tabular-nums @xl:p-5">
      <div className={line + ' justify-between'}>
        <h3 className={heading}>{plan.net < 0 ? m.opening_gap() : m.opening_net()}</h3>
        <strong className={'text-2xl ' + (plan.feasible ? 'text-primary' : 'text-destructive')}>
          {price(Math.abs(plan.net))}
        </strong>
      </div>
      <dl className="grid min-w-0 gap-2 text-sm">
        <div className={line + ' justify-between font-medium'}>
          <dt>
            {m.library_team_seats()} · {plan.seats}
          </dt>
          <dd>{price(plan.revenue)}</dd>
        </div>
        {rows.map(({ activity: a }) => (
          <div className={line + ' justify-between'} key={a.id}>
            <dt>
              {a.room} · {m.opening_cost()}
            </dt>
            <dd>{price(-a.cost || 0)}</dd>
          </div>
        ))}
        <div className={line + ' justify-between'}>
          <dt>{m.opening_shift()}</dt>
          <dd>{price(-plan.windowCost || 0)}</dd>
        </div>
      </dl>
      {!!issues.length && (
        <ul className="grid gap-1 text-sm text-destructive">
          {issues.map((issue, i) => (
            <li key={i}>{issue}</li>
          ))}
        </ul>
      )}
      {!plan.optimal && <p className={help}>{m.opening_search_limit()}</p>}
      {rows.map(({ activity: a, seats, revenue }) => (
        <div key={a.id} className="grid min-w-0 gap-1 border-t pt-3">
          <div className={line + ' justify-between text-sm font-semibold'}>
            <span>{a.title}</span>
            <span>{price(revenue)}</span>
          </div>
          <p className={help}>
            {a.version} · {a.room} · {seats} × {price(a.price)}
            {revenue > seats * a.price && ' + ' + price(revenue - seats * a.price) + ' (' + m.opening_lab_extra() + ')'}
          </p>
          <div aria-hidden className="relative my-1 h-1.5 rounded-full bg-foreground/10">
            <div className="h-full rounded-full bg-primary" style={{ width: (seats / a.capacity) * 100 + '%' }} />
            <div
              className="absolute -top-0.5 h-2.5 w-px bg-foreground"
              style={{ left: (a.min / a.capacity) * 100 + '%' }}
            />
          </div>
          <p className={help}>
            {m.opening_min()} {a.min} · {m.opening_capacity()} {a.capacity}
          </p>
        </div>
      ))}
    </aside>
  );
}

export function Comparison({ model }: { model: Simulation }) {
  const [stage, setStage] = useState<Stage>('available');
  const [date, setDate] = useState<string>();
  const [option, setOption] = useState<string>();
  const { definition, windows, recommended, counts } = useMemo(() => forecast(model, stage), [model, stage]);
  const { timezone } = definition;
  const selected =
    windows.find((r) => r.window.id === date) ??
    windows.find((r) => r.window.id === recommended?.windowId) ??
    windows[0]!;
  const options = useMemo(() => selected.options(), [selected]);
  const plan = options.find((p) => p.activityIds.join() === option) ?? selected.candidate!;
  const seats = useMemo(() => counts(plan), [counts, plan]);
  const stages = [
    ['interest', m.opening_lab_interest()],
    ['available', m.opening_lab_available()],
    ['confirmed', m.opening_lab_confirmed()],
  ] as const;
  const short = new Intl.DateTimeFormat(getLocale(), {
    timeZone: timezone,
    month: 'short',
    day: 'numeric',
    weekday: 'short',
  });
  const time = new Intl.DateTimeFormat(getLocale(), { timeZone: timezone, timeStyle: 'short' });
  const signed = (amount: number) => (amount > 0 ? '+' : '') + money(definition, amount);
  return (
    <section className="grid min-w-0 gap-4">
      <div className={line + ' justify-between'}>
        <div className="grid w-full min-w-0 grid-cols-3 items-stretch rounded-xl bg-muted p-1 @xl:w-auto">
          {stages.map(([key, label]) => (
            <Button
              key={key}
              variant="ghost"
              aria-pressed={stage === key}
              className={
                action +
                ' min-w-0 flex-col gap-0.5 rounded-lg px-2 aria-pressed:bg-background aria-pressed:text-primary aria-pressed:shadow-sm'
              }
              onClick={() => setStage(key)}
            >
              <span>{label}</span>
              <strong className="text-base tabular-nums">{seats[key]}</strong>
            </Button>
          ))}
        </div>
        <p role="status" className="text-sm font-medium tabular-nums">
          {m.opening_lab_suggested()} ·{' '}
          {recommended?.feasible
            ? when(windows.find((r) => r.window.id === recommended.windowId)!.window.start, timezone) +
              ' · ' +
              signed(recommended.net)
            : m.opening_lab_wait()}
        </p>
      </div>
      {stage === 'confirmed' && <p className={help}>{m.opening_lab_pinned()}</p>}
      <div className="grid min-w-0 items-start gap-5 @3xl:grid-cols-[minmax(0,1.4fr)_minmax(18rem,1fr)]">
        <div className="grid min-w-0 content-start gap-3">
          <h2 className={heading}>{m.opening_windows()}</h2>
          <div className="grid min-w-0 grid-cols-[repeat(auto-fit,minmax(min(100%,6.4rem),1fr))] gap-2 @xl:grid-cols-[repeat(auto-fit,minmax(min(100%,8.5rem),1fr))]">
            {windows.map(({ window: w, candidate }) => (
              <Button
                key={w.id}
                variant="outline"
                className="grid h-auto min-w-0 content-start justify-stretch gap-0.5 rounded-xl p-2 text-start text-xs whitespace-normal aria-pressed:border-primary aria-pressed:bg-primary/5 @xl:p-3 @xl:text-sm"
                title={span(w, timezone)}
                aria-pressed={selected.window.id === w.id}
                onClick={() => {
                  setDate(w.id);
                  setOption(undefined);
                }}
              >
                <span className="font-semibold">{short.format(w.start)}</span>
                <span className="text-xs text-muted-foreground">{time.format(w.start)}</span>
                <span className="mt-1 font-medium tabular-nums">
                  {recommended?.feasible && recommended.windowId === w.id && (
                    <Check aria-hidden className="me-1 inline size-4 text-primary" />
                  )}
                  {candidate && signed(candidate.net)}
                </span>
                {(!candidate || blocked(candidate)) && (
                  <span className="text-xs text-muted-foreground">{m.opening_lab_blocked()}</span>
                )}
              </Button>
            ))}
          </div>
          <p className={help}>
            {span(selected.window, timezone)} · {timezone}
          </p>
          <div className="grid min-w-0 gap-1 border-y py-2 text-sm tabular-nums">
            {options.map((p) => {
              const key = p.activityIds.join();
              const rooms = definition.activities
                .filter((a) => p.activityIds.includes(a.id))
                .map((a) =>
                  definition.activities.some((other) => other.id !== a.id && other.room === a.room)
                    ? activityLabel(definition.activities, a)
                    : a.room,
                );
              return (
                <Button
                  key={key}
                  variant="ghost"
                  aria-pressed={key === plan.activityIds.join()}
                  className={
                    action +
                    ' flex-wrap justify-between gap-x-3 rounded-lg text-start aria-pressed:bg-primary/10 aria-pressed:text-primary'
                  }
                  onClick={() => setOption(key)}
                >
                  <span>
                    {rooms.length > 1 && m.opening_lab_shared() + ' · '}
                    {rooms.join(' + ')}
                  </span>
                  <span>
                    {blocked(p) && <span className="text-xs font-normal">{m.opening_lab_blocked()} · </span>}
                    {signed(p.net)}
                  </span>
                </Button>
              );
            })}
            <div className={line + ' justify-between px-3 py-2 text-muted-foreground'}>
              <span>{m.opening_lab_wait()}</span>
              <span>{money(definition, 0)}</span>
            </div>
          </div>
          <p className={help}>{m.opening_lab_once()}</p>
        </div>
        <Ledger supply={definition} plan={plan} />
      </div>
    </section>
  );
}
