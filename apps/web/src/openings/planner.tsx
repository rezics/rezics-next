import type { OpeningBlocker, OpeningDetail, OpeningManagement, OpeningPlanSummary } from '@rezics/openings';
import { Button } from '@rezics/ui/shadcn/button';
import { useState, type FormEvent } from 'react';
import { m } from '../paraglide/messages.js';
import { getLocale } from '../paraglide/runtime.js';
import { Confirm } from './confirm';
import { action, activityLabel, heading, help, instant, line, money, span, Text, when, type Actions } from './shared';

type Props = Actions & { detail: OpeningDetail; organizer: OpeningManagement };

function outcome(detail: OpeningDetail, plan: OpeningPlanSummary) {
  if (plan.blockers.some((b) => b.kind === 'past')) return m.economy_membership_expired();
  if (plan.blockers.some((b) => !['minimum', 'empty', 'shortfall'].includes(b.kind)))
    return m.book_reader_step_unavailable();
  if (plan.blockers.some((b) => b.kind === 'empty')) return m.opening_empty_plan();
  if (plan.blockers.some((b) => b.kind === 'minimum')) return m.opening_min();
  return money(detail, plan.net);
}

const highlight = 'border-teal-700 bg-teal-50 text-teal-900 dark:bg-teal-950 dark:text-teal-100';

function issue(blocker: OpeningBlocker, organizer: OpeningManagement) {
  const { activities, resources } = organizer.definition;
  const label =
    activities.find((a) => a.id === blocker.activityId)?.title ??
    resources.find((r) => r.id === blocker.resourceId)?.name;
  const cause = {
    closed: m.economy_prediction_closed(),
    past: m.economy_membership_expired(),
    resource: m.book_reader_step_unavailable(),
    capacity: m.opening_capacity(),
    minimum: m.opening_min(),
    room: m.opening_room_conflict(),
    shortfall: m.opening_gap(),
    empty: m.opening_empty_plan(),
  }[blocker.kind];
  const missing =
    blocker.missing &&
    (blocker.kind === 'shortfall' ? money(organizer.definition, blocker.missing) : String(blocker.missing));
  return [label, cause, missing].filter(Boolean).join(' · ');
}

function LedgerRow({ label, value }: { label: string; value: string }) {
  return (
    <div className="flex min-w-0 items-baseline justify-between gap-2 py-1.5">
      <dt>{label}</dt>
      <dd className="text-end font-medium tabular-nums">{value}</dd>
    </div>
  );
}

function Budget({
  plan,
  organizer,
  confirmed,
}: {
  plan: OpeningPlanSummary;
  organizer: OpeningManagement;
  confirmed: boolean;
}) {
  const def = organizer.definition;
  const restrictions = plan.blockers.filter((blocker) => blocker.kind !== 'shortfall');
  return (
    <>
      <h2 className={heading}>{confirmed ? m.opening_committed() : m.opening_estimate()}</h2>
      <dl className="text-sm">
        <LedgerRow label={m.library_team_seats() + ' · ' + plan.seats} value={money(def, plan.revenue)} />
        {def.activities
          .filter((a) => plan.activityIds.includes(a.id))
          .map((a) => (
            <LedgerRow key={a.id} label={a.title} value={money(def, -a.cost)} />
          ))}
        {def.resources
          .filter((r) => plan.resourceIds.includes(r.id))
          .map((r) => (
            <LedgerRow key={r.id} label={r.name} value={money(def, -r.cost)} />
          ))}
        {plan.windowCost > 0 && <LedgerRow label={m.opening_shift()} value={money(def, -plan.windowCost)} />}
        <div
          className={
            'mt-2 flex flex-wrap justify-between gap-2 border-t pt-3 font-semibold ' +
            (plan.net < 0 ? 'text-destructive' : 'text-teal-800 dark:text-teal-200')
          }
        >
          <dt>{plan.net < 0 ? m.opening_gap() : m.opening_net()}</dt>
          <dd className="text-2xl leading-none tabular-nums">{money(def, Math.abs(plan.net))}</dd>
        </div>
      </dl>
      {!plan.optimal && <p className={help}>{m.opening_search_limit()}</p>}
      {restrictions.length > 0 && (
        <ul className="grid gap-1 text-sm text-destructive">
          {restrictions.map((blocker, i) => (
            <li key={i}>{issue(blocker, organizer)}</li>
          ))}
        </ul>
      )}
    </>
  );
}

function Ask({ detail, plan, locked, send }: Pick<Props, 'detail' | 'locked' | 'send'> & { plan: OpeningPlanSummary }) {
  const [error, setError] = useState(false);
  const { id, version, round, timezone } = detail;
  const selected = detail.windows.find((w) => w.id === plan.windowId)!;
  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const deadline = instant(new FormData(event.currentTarget), 'deadline', timezone);
    if (!(deadline > Date.now() && deadline < selected.start)) return setError(true);
    setError(false);
    send(
      round
        ? {
            kind: 'invite',
            id,
            version,
            roundId: round.roundId,
            windowId: plan.windowId,
            activityIds: plan.activityIds,
            deadline,
          }
        : { kind: 'poll', id, version, deadline },
    );
  }
  return (
    <form onSubmit={submit} className="grid gap-2">
      <Text type="datetime-local" name="deadline" label={m.opening_deadline() + ' · ' + timezone} disabled={locked} />
      {error && <p role="alert">{m.opening_bad_deadline()}</p>}
      <Button type="submit" disabled={locked} className={action}>
        {round ? m.opening_invite() : m.opening_ask()}
      </Button>
    </form>
  );
}

export function Planner({ detail, organizer, send, locked }: Props) {
  const { id, version, round, timezone, phase } = detail;
  const { best, windows, definition, requestCount, responseCount, invitedCount, confirmedCount } = organizer;
  const [selection, setSelection] = useState<{ windowId: string; activityId?: string }>();
  const frozen = phase === 'confirm';
  const day = new Intl.DateTimeFormat(getLocale(), { timeZone: timezone, month: 'short', day: 'numeric' });
  const time = new Intl.DateTimeFormat(getLocale(), { timeZone: timezone, timeStyle: 'short' });
  const comparison = windows.find((w) => w.windowId === (selection?.windowId ?? best?.windowId)) ?? windows[0];
  const plan = frozen
    ? best
    : (comparison?.singles.find((p) => p.activityIds[0] === selection?.activityId) ?? comparison?.best);
  const selected = detail.windows.find((w) => w.id === plan?.windowId);
  const rows = comparison?.best
    ? [
        comparison.best,
        ...comparison.singles.filter(
          (p) => comparison.best?.activityIds.length !== 1 || p.activityIds[0] !== comparison.best.activityIds[0],
        ),
      ]
    : [];
  const terms = [
    detail.title,
    detail.venue,
    selected && span(selected, timezone) + ' · ' + timezone,
    ...(plan?.lines ?? []).map((l) => {
      const a = definition.activities.find((a) => a.id === l.activityId)!;
      return [
        activityLabel(detail.activities, a),
        m.opening_floor() + ' ' + money(detail, a.price),
        m.library_team_seats() + ' ' + l.seats,
        money(detail, l.revenue),
      ].join(' · ');
    }),
    plan && m.opening_net() + ' · ' + money(detail, plan.net) + ' · ' + detail.currency,
  ]
    .filter(Boolean)
    .join('\n');
  return (
    <>
      <div className={line + ' text-sm'}>
        <span>
          {m.opening_parties()} <strong>{requestCount}</strong>
        </span>
        {round && (
          <span>
            {m.opening_replies()} <strong>{responseCount}</strong>
          </span>
        )}
        {frozen && (
          <span>
            {m.economy_funding_confirmed()}{' '}
            <strong>
              {confirmedCount} / {invitedCount}
            </strong>
          </span>
        )}
        {round && (
          <span className="text-muted-foreground">
            {m.opening_deadline()} · {when(round.deadline, timezone)}
          </span>
        )}
      </div>
      {definition.automatic && (!round || round.automatic) && (
        <p className={help}>
          {m.opening_auto_status({
            poll: String(definition.automatic.pollHours),
            confirm: String(definition.automatic.confirmHours),
          })}
        </p>
      )}
      {!selected || !plan ? (
        !!detail.windows.length && <p className={help}>{m.opening_empty_plan()}</p>
      ) : (
        <div className="grid min-w-0 items-start gap-5 @3xl:grid-cols-[1.65fr_minmax(18rem,1fr)] @3xl:grid-rows-[auto_1fr]">
          <div className="grid min-w-0 content-start gap-3">
            {!frozen && (
              <>
                <h2 className={heading}>{m.opening_windows()}</h2>
                <div className="grid min-w-0 grid-cols-[repeat(auto-fit,minmax(min(100%,6.5rem),1fr))] gap-2">
                  {windows.map((option) => {
                    const w = detail.windows.find((w) => w.id === option.windowId)!;
                    const active = selected.id === w.id;
                    const summary = option.best;
                    return (
                      <Button
                        key={w.id}
                        variant="outline"
                        aria-pressed={active}
                        aria-label={span(w, timezone) + (summary ? ' · ' + outcome(detail, summary) : '')}
                        className={
                          'grid h-auto min-w-0 justify-stretch gap-1 rounded-xl p-2 text-start whitespace-normal @3xl:p-3 ' +
                          (active ? highlight : '')
                        }
                        onClick={() => setSelection({ windowId: w.id })}
                      >
                        <span className="grid @3xl:flex @3xl:flex-wrap @3xl:items-baseline @3xl:gap-x-2">
                          <strong>{day.format(w.start)}</strong>
                          <span className="text-xs">{time.format(w.start)}</span>
                        </span>
                        <span className="text-sm tabular-nums">{summary ? outcome(detail, summary) : '—'}</span>
                      </Button>
                    );
                  })}
                </div>
              </>
            )}
            <h3 className="text-sm font-medium">{span(selected, timezone)}</h3>
            <div className="divide-y border-y">
              {plan.lines.map((l) => {
                const a = definition.activities.find((a) => a.id === l.activityId)!;
                return (
                  <div
                    key={a.id}
                    className="grid min-w-0 grid-cols-[minmax(0,1fr)_auto] items-center gap-x-3 gap-y-1 py-4"
                  >
                    <strong>{a.title}</strong>
                    <strong className="text-end tabular-nums">{money(detail, l.revenue)}</strong>
                    <p className={help}>
                      {a.version} · {a.room}
                    </p>
                    <p className={help + ' text-end tabular-nums'}>
                      {m.opening_floor()} {money(detail, a.price)}
                    </p>
                    <div aria-hidden className="relative col-span-2 mt-2 h-1.5 rounded-full bg-muted">
                      <div
                        className="h-full rounded-full bg-teal-700 dark:bg-teal-400"
                        style={{ width: Math.min(100, (l.seats / a.capacity) * 100) + '%' }}
                      />
                      <div
                        className="absolute -top-0.5 h-2.5 w-px bg-foreground"
                        style={{ left: (a.min / a.capacity) * 100 + '%' }}
                      />
                    </div>
                    <p className={help + ' col-span-2'}>
                      {m.library_team_seats()} {l.seats} / {a.capacity} · {m.opening_min()} {a.min}
                    </p>
                  </div>
                );
              })}
            </div>
          </div>
          {!frozen && (
            <div className="order-last grid min-w-0 gap-1 text-sm @3xl:col-start-1 @3xl:row-start-2">
              <h3 className="font-medium">{m.board_compare_action()}</h3>
              {rows.map((option) => (
                <Button
                  key={option.activityIds.join()}
                  variant="ghost"
                  aria-pressed={option.activityIds.join() === plan.activityIds.join()}
                  className={
                    action +
                    ' justify-between rounded-lg text-start ' +
                    (option.activityIds.join() === plan.activityIds.join() ? highlight : '')
                  }
                  onClick={() =>
                    setSelection({
                      windowId: selected.id,
                      ...(option.activityIds.length === 1 ? { activityId: option.activityIds[0]! } : {}),
                    })
                  }
                >
                  <span>
                    {option.activityIds.map((id) => definition.activities.find((a) => a.id === id)?.room).join(' + ')}
                  </span>
                  <span className="tabular-nums">{outcome(detail, option)}</span>
                </Button>
              ))}
              <dl className="px-3 text-muted-foreground">
                <LedgerRow label={m.opening_wait_option()} value={money(detail, 0)} />
              </dl>
            </div>
          )}
          <aside className="grid min-w-0 gap-4 rounded-2xl border bg-card p-4 text-card-foreground sm:p-5 @3xl:col-start-2 @3xl:row-span-2 @3xl:row-start-1">
            <Budget plan={plan} organizer={organizer} confirmed={frozen} />
            {frozen && round
              ? plan.feasible && (
                  <Confirm
                    key={JSON.stringify([id, version, round.roundId, plan.lines])}
                    disabled={locked}
                    label={m.opening_book()}
                    description={terms + '\n' + m.opening_commitment()}
                    onConfirm={() => send({ kind: 'book', id, version, roundId: round.roundId, lines: plan.lines })}
                  />
                )
              : (round ? plan.feasible : !!best) && (
                  <Ask
                    key={round?.roundId ?? 'poll'}
                    detail={detail}
                    plan={round ? plan : best!}
                    locked={locked}
                    send={send}
                  />
                )}
            {round && (
              <Confirm
                destructive
                disabled={locked}
                label={m.opening_release()}
                description={detail.title + '\n' + m.opening_release_help()}
                onConfirm={() => send({ kind: 'release', id, version, roundId: round.roundId })}
              />
            )}
          </aside>
        </div>
      )}
    </>
  );
}
