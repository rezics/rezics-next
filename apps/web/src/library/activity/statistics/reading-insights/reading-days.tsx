import { useEffect, useId, useMemo, useRef, useState } from 'react';
import { isReadingDay, ReadingDayError, type ReadingDayChange, type ReadingStreak } from '@rezics/client/reading-days';
import { Button } from '@rezics/ui/shadcn/button';
import { Input } from '@rezics/ui/shadcn/input';
import { m } from '../../../../paraglide/messages.js';
import { getLocale } from '../../../../paraglide/runtime.js';
import { CataloguePageNavigation } from '../../../../search/catalogue-page-navigation';
import { DocumentMenu } from '../../../../features/document-menu';
import { LibraryDisclosureSummary } from '../../../disclosure-summary';
import type { ReadingDaysApi } from './day-api';

type Intent = { change: ReadingDayChange; key: string };
type Read = { date?: string; result?: 'applied' | 'changed'; previous?: ReadingDayChange };
type Screen =
  | { kind: 'loading'; examined: string }
  | { kind: 'ready'; version: number; value: ReadingStreak; date: string; message: string }
  | { kind: 'saving' }
  | { kind: 'denied' }
  | { kind: 'retry'; intent: Intent; uncertain: boolean }
  | { kind: 'failed'; read: Read; reason: ReadingDayError['reason'] };

export function ReadingDays({ api }: { api: ReadingDaysApi }) {
  const source = useRef({ api, version: 0 });
  if (source.current.api !== api) source.current = { api, version: source.current.version + 1 };
  if (!api.current()) return null;
  return <DayVisit key={JSON.stringify([source.current.version, api.zone, getLocale()])} api={api} />;
}

function updateLabel({ from, to }: ReadingDayChange) {
  if (from === null) return m.library_reading_days_add() + ' · ' + to;
  if (to === null) return m.library_reading_days_remove() + ' · ' + from;
  return m.library_reading_days_move() + ' · ' + from + ' → ' + to;
}

function confirmation(value: ReadingStreak, { result, previous }: Read) {
  if (!previous) return '';
  // A journal date can remain after removing the independent check-in.
  const { from, to } = previous;
  const matches = (!from || !value.daysByDate.get(from)?.revision) && (!to || value.daysByDate.get(to)?.revision);
  return result === 'applied' && matches
    ? m.library_reading_days_saved({ date: to ?? from! })
    : m.library_reading_days_changed();
}

function status(screen: Screen) {
  switch (screen.kind) {
    case 'loading':
      return m.library_reading_days_loading({ count: screen.examined });
    case 'saving':
      return m.library_reading_days_saving();
    case 'ready':
      return screen.message;
    case 'denied':
      return m.library_reading_days_denied();
    case 'retry':
      return screen.uncertain ? m.library_yearly_goal_uncertain() : m.library_reading_days_unavailable();
    case 'failed':
      if (screen.read.result === 'applied') return m.library_reading_days_accepted();
      if (screen.reason === 'denied') return m.library_insights_denied();
      return screen.reason === 'changed' ? m.library_portrait_stale() : m.library_reading_days_failed();
  }
}

function DayVisit({ api }: { api: ReadingDaysApi }) {
  const [screen, show] = useState<Screen>({ kind: 'loading', examined: '0' });
  const task = useRef<AbortController | null>(null);
  const version = useRef(0);
  const heading = useRef<HTMLHeadingElement>(null);
  const title = useId();

  async function run(request: Read | Intent) {
    if (task.current || !api.current()) return;
    const controller = new AbortController();
    task.current = controller;
    const { signal } = controller;
    const current = () => !signal.aborted && api.current();
    let read: Read;
    try {
      if ('change' in request) {
        show({ kind: 'saving' });
        const { change, key } = request;
        let result: Awaited<ReturnType<ReadingDaysApi['write']>>;
        try {
          result = await api.write(change, key, signal);
        } catch {
          result = 'uncertain';
        }
        if (!current()) return;
        if (result === 'denied') return show({ kind: 'denied' });
        if (result === 'uncertain' || result === 'unavailable')
          return show({ kind: 'retry', intent: request, uncertain: result === 'uncertain' });
        read = {
          result,
          previous: change,
          date: result === 'applied' ? (change.to ?? change.from!) : (change.from ?? change.to!),
        };
      } else read = request;
      const progress = (examined: string) => {
        if (current() && task.current === controller) show({ kind: 'loading', examined });
      };
      progress('0');
      try {
        const value = await api.read(signal, progress);
        if (!current()) return;
        if (value.zone !== api.zone) return show({ kind: 'failed', read, reason: 'changed' });
        const date =
          read.date && (read.date <= value.today || value.daysByDate.get(read.date)?.revision)
            ? read.date
            : value.today;
        show({ kind: 'ready', version: ++version.current, value, date, message: confirmation(value, read) });
      } catch (error) {
        if (current())
          show({ kind: 'failed', read, reason: error instanceof ReadingDayError ? error.reason : 'unavailable' });
      }
    } finally {
      if (task.current === controller) task.current = null;
    }
  }

  useEffect(() => {
    let mounted = true;
    void Promise.resolve().then(() => {
      if (mounted) void run({});
    });
    return () => {
      mounted = false;
      task.current?.abort();
    };
  }, [api]);

  function dispatch(request: Read | Intent) {
    if (task.current || !api.current()) return;
    heading.current?.focus({ preventScroll: true });
    void run(request);
  }

  if (!api.current()) return null;
  return (
    <section className="@container/days min-w-0 space-y-3 border-b py-4 text-sm" aria-labelledby={title}>
      <h2 ref={heading} id={title} tabIndex={-1} className="text-xl font-semibold">
        {m.library_reading_days_title()}
      </h2>
      <p role="status" className="empty:sr-only">
        {status(screen)}
      </p>
      {screen.kind === 'retry' && (
        <div className="flex flex-wrap items-center gap-2">
          <bdi>{updateLabel(screen.intent.change)}</bdi>
          <Button type="button" className="ui-control" onClick={() => dispatch(screen.intent)}>
            {m.library_yearly_goal_retry_exact()}
          </Button>
          {!screen.uncertain && (
            <Button
              type="button"
              className="ui-control"
              variant="outline"
              onClick={() => dispatch({ date: screen.intent.change.from ?? screen.intent.change.to! })}
            >
              {m.action_cancel()}
            </Button>
          )}
        </div>
      )}
      {(screen.kind === 'failed' || screen.kind === 'denied') && (
        <Button
          type="button"
          className="ui-control"
          variant="outline"
          onClick={() => dispatch(screen.kind === 'failed' ? screen.read : {})}
        >
          {m.library_reading_days_refresh()}
        </Button>
      )}
      {screen.kind === 'ready' && (
        <DayEditor
          key={screen.version}
          value={screen.value}
          initial={screen.date}
          refresh={(date) => dispatch({ date })}
          save={(change) => dispatch({ change: Object.freeze(change), key: crypto.randomUUID() })}
        />
      )}
    </section>
  );
}

function DayEditor({
  value,
  initial,
  refresh,
  save,
}: {
  value: ReadingStreak;
  initial: string;
  refresh: (date: string) => void;
  save: (change: ReadingDayChange) => void;
}) {
  const [date, select] = useState(initial);
  const [mode, edit] = useState<'view' | 'move' | 'remove'>('view');
  const [target, setTarget] = useState('');
  const [browsing, browse] = useState(false);
  const input = useRef<HTMLInputElement>(null);
  const destination = useRef<HTMLInputElement>(null);
  const cancel = useRef<HTMLButtonElement>(null);
  const notice = useId();
  const day = value.daysByDate.get(date);
  const revision = day?.revision ?? null;
  const { today, zone } = value;
  const valid = (text: string) => isReadingDay(text) && text <= today;
  // A change of time zone can put an existing check-in ahead of today.
  const future = revision !== null && date > today;
  const duplicate = !!value.daysByDate.get(target)?.revision;
  const invalid = !!target && !valid(target);
  const evidence = [
    day?.started && m.library_reading_days_started(),
    day?.finished && m.library_reading_days_finished(),
    revision && m.library_reading_days_checked(),
  ]
    .filter(Boolean)
    .join(' · ');

  useEffect(() => {
    if (mode === 'move') destination.current?.focus();
    if (mode === 'remove') cancel.current?.focus();
  }, [mode]);

  function pick(next: string) {
    select(next);
    edit('view');
    setTarget('');
    input.current?.focus();
  }

  return (
    <div className="grid min-w-0 items-start gap-3 @min-[48rem]/days:grid-cols-2 @min-[48rem]/days:gap-8">
      <div className="min-w-0 space-y-3">
        <p className="text-muted-foreground">
          {m.library_diary_period_all_time()} · {m.library_reading_days_today({ date: today, zone })}
        </p>
        <dl className="grid grid-cols-3 gap-3 tabular-nums">
          {(
            [
              [m.library_reading_days_current(), value.current],
              [m.library_reading_days_longest(), value.longest],
              [m.library_reading_days_total(), value.days],
            ] as const
          ).map(([label, number], index) => (
            <div key={label} className="grid content-start">
              <dt className="text-muted-foreground">{label}</dt>
              <dd className="row-start-1 text-2xl font-semibold">{number}</dd>
              {index === 0 && value.through && (
                <dd className="text-xs text-muted-foreground">
                  {m.library_reading_days_through({ date: value.through })}
                </dd>
              )}
            </div>
          ))}
        </dl>
        <div className="flex flex-wrap items-start gap-x-4">
          <DocumentMenu interactive title={m.library_reading_days_about()}>
            <p className="max-w-prose text-muted-foreground">{m.library_reading_days_source()}</p>
          </DocumentMenu>
          <Button
            type="button"
            className="ui-control px-0"
            variant="link"
            disabled={mode !== 'view'}
            onClick={() => refresh(date)}
          >
            {m.library_reading_days_refresh()}
          </Button>
        </div>
      </div>
      <div className="min-w-0 space-y-2">
        <div className="flex flex-wrap items-end gap-2">
          <label className="grid min-w-0 gap-1 font-medium">
            {m.library_reading_days_date()}
            <Input
              ref={input}
              type="date"
              value={date}
              min="0001-01-01"
              max={future ? date : today}
              className="ui-control w-44 max-w-full"
              aria-invalid={!valid(date) && !future}
              aria-describedby={notice}
              onChange={(e) => {
                select(e.target.value);
                edit('view');
                setTarget('');
              }}
            />
          </label>
          {value.canEdit &&
            mode === 'view' &&
            (revision ? (
              <div className="flex min-w-0 flex-wrap gap-2">
                <Button type="button" className="ui-control" variant="outline" onClick={() => edit('move')}>
                  {m.library_reading_days_move()}
                </Button>
                <Button type="button" className="ui-control" variant="ghost" onClick={() => edit('remove')}>
                  {m.library_reading_days_remove()}
                </Button>
              </div>
            ) : (
              <Button
                type="button"
                className="ui-control"
                disabled={!valid(date)}
                onClick={() => save({ from: null, to: date, revision: null, zone })}
              >
                {m.library_reading_days_add()}
              </Button>
            ))}
        </div>
        <p id={notice} role="status" className="text-muted-foreground">
          {future
            ? m.library_reading_days_future()
            : !valid(date)
              ? m.library_reading_days_invalid()
              : evidence || m.library_reading_days_none()}
        </p>
        {!value.canEdit && <p>{m.library_reading_days_readonly()}</p>}
        {value.canEdit && revision && mode !== 'view' && (
          <form
            className="space-y-2"
            onKeyDown={(e) => {
              if (e.key === 'Escape' && !e.nativeEvent.isComposing) {
                e.preventDefault();
                pick(date);
              }
            }}
            onSubmit={(e) => {
              e.preventDefault();
              if (mode === 'move' && (!valid(target) || duplicate)) return;
              save({ from: date, to: mode === 'move' ? target : null, revision, zone });
            }}
          >
            {mode === 'move' ? (
              <>
                <label className="grid w-fit min-w-0 gap-1 font-medium">
                  {m.library_reading_days_new_date()}
                  <Input
                    ref={destination}
                    type="date"
                    required
                    min="0001-01-01"
                    max={today}
                    value={target}
                    className="ui-control w-44 max-w-full"
                    aria-invalid={invalid || duplicate}
                    onChange={(e) => setTarget(e.target.value)}
                  />
                </label>
                {(invalid || duplicate) && (
                  <p role="alert">
                    {duplicate ? m.library_reading_days_duplicate() : m.library_reading_days_invalid()}
                  </p>
                )}
              </>
            ) : (
              <p>{m.library_reading_days_prompt({ date })}</p>
            )}
            {!future && (day?.started || day?.finished) && <p>{m.library_reading_days_retained({ date })}</p>}
            <div className="flex flex-wrap gap-2">
              <Button
                type="submit"
                className="ui-control"
                variant={mode === 'move' ? 'default' : 'destructive'}
                disabled={mode === 'move' && (!valid(target) || duplicate)}
              >
                {mode === 'move' ? m.library_reading_days_save_move() : m.library_reading_days_confirm()}
              </Button>
              <Button ref={cancel} type="button" variant="outline" className="ui-control" onClick={() => pick(date)}>
                {m.action_cancel()}
              </Button>
            </div>
          </form>
        )}
        {mode === 'view' && (
          <details open={browsing} onToggle={(e) => browse(e.currentTarget.open)}>
            <LibraryDisclosureSummary>{m.library_reading_days_history()}</LibraryDisclosureSummary>
            {browsing && <CheckIns value={value} date={date} pick={pick} />}
          </details>
        )}
      </div>
    </div>
  );
}

function CheckIns({ value, date, pick }: { value: ReadingStreak; date: string; pick: (date: string) => void }) {
  const dates = useMemo(() => {
    const all: string[] = [];
    for (const [key, source] of value.daysByDate) if (source.revision) all.push(key);
    return all.sort().reverse();
  }, [value]);
  const [page, go] = useState(1);
  const pages = Math.ceil(dates.length / 8);
  if (!dates.length) return <p className="text-muted-foreground">{m.library_reading_days_empty()}</p>;
  return (
    <div className="space-y-2">
      <div className="grid grid-cols-2 gap-1 @min-[28rem]/days:grid-cols-3">
        {dates.slice((page - 1) * 8, page * 8).map((item) => (
          <Button
            key={item}
            type="button"
            variant={date === item ? 'secondary' : 'ghost'}
            className="ui-control px-1 tabular-nums"
            aria-pressed={item === date}
            onClick={() => pick(item)}
          >
            {item}
          </Button>
        ))}
      </div>
      <CataloguePageNavigation
        page={page}
        pages={pages}
        onPageChange={go}
        labels={{
          navigation: m.library_reading_days_history(),
          previous: m.library_label_previous_page(),
          next: m.library_next_page(),
          page: (n) => String(n),
        }}
      />
    </div>
  );
}
