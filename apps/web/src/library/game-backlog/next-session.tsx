import { useContext, useEffect, useState } from 'react';
import { ChoiceField } from '@rezics/ui/choice-field';
import { Button } from '@rezics/ui/shadcn/button';
import { Dialog, DialogContent, DialogDescription, DialogTitle, DialogTrigger } from '@rezics/ui/shadcn/dialog';
import { Input } from '@rezics/ui/shadcn/input';
import { useOperation } from '../../kernel/exposure';
import { m } from '../../paraglide/messages.js';
import { ResourceIdentifier } from '../../resource-identifier';
import { subjectHref } from '../../subject/subject-href';
import { shelfProgress } from '../activity/progress/progress-label';
import { PersonalShelfOrigin, type ShelfOrigin } from '../shelf/personal-shelf-origin';
import { GameSelection, type PickedRelease } from './selection';
import { reviewRelease } from './review';

const link =
  'ui-touch-target inline-flex items-center gap-1 rounded-sm font-medium text-destination hover:underline focus-visible:outline-2 focus-visible:outline-ring';

function Minutes({ label, value, change }: { label: string; value: string; change: (value: string) => void }) {
  return (
    <label className="grid min-w-0 gap-1 font-medium">
      {label}
      <Input
        inputMode="numeric"
        autoComplete="off"
        placeholder="—"
        maxLength={5}
        value={value}
        onChange={(event) => {
          if (/^\d{0,5}$/.test(event.target.value)) change(event.target.value);
        }}
      />
    </label>
  );
}

function ReleasePlan({
  pick,
  peers,
  origin,
  locale,
  platform,
  budget,
}: {
  pick: PickedRelease;
  peers: string[];
  origin: ShelfOrigin;
  locale: string;
  platform: string;
  budget: string;
}) {
  const [attempt, retry] = useState(0);
  const [history, show] = useState<Awaited<ReturnType<typeof reviewRelease>>>();
  const [estimate, estimateTime] = useState('');
  const [answer, confirm] = useState({ platform, value: '' });
  if (answer.platform !== platform) confirm({ platform, value: '' });
  const access = answer.platform === platform ? answer.value : '';
  const readable = useOperation('progress_session.read');
  const copies = useOperation('copy.list');
  const current = origin.capture('library_entry.list', 'progress_session.list');
  useEffect(() => {
    const controller = new AbortController();
    const live = origin.capture('library_entry.list', 'progress_session.list');
    void reviewRelease(pick, origin, locale, controller.signal)
      .catch(() => null)
      .then((value) => {
        if (!controller.signal.aborted && live()) show(value);
      });
    return () => controller.abort();
  }, [pick, origin, locale, attempt]);
  if (!current()) return null;
  if (history === undefined) return <p role="status">{m.library_progress_discovery_loading()}</p>;
  if (!history)
    return (
      <div role="alert" className="space-y-2">
        <ResourceIdentifier label={m.library_playlog_choose()} value={pick.id} peers={peers} />
        <p>{m.library_backlog_changed()}</p>
        <Button
          variant="outline"
          className="ui-control"
          onClick={() => {
            show(undefined);
            retry(attempt + 1);
          }}
        >
          {m.library_progress_retry()}
        </Button>
      </div>
    );
  const { id, title, description } = pick;
  const left = budget !== '' && Number(estimate) > 0 ? Number(budget) - Number(estimate) : null;
  const date = new Intl.DateTimeFormat(locale, { dateStyle: 'medium' });
  return (
    <section
      className="grid min-w-0 content-start gap-2 wrap-anywhere"
      aria-label={title}
      onClickCapture={(event) => {
        if (!current()) event.preventDefault();
      }}
    >
      <div>
        <h3 className="text-base font-semibold">
          <bdi>{title}</bdi>
        </h3>
        {description && (
          <p>
            <bdi>{description}</bdi>
          </p>
        )}
        <div className="flex flex-wrap items-center gap-x-3 text-muted-foreground">
          {pick.state}
          <ResourceIdentifier label={title} value={id} peers={peers} />
        </div>
        <div className="flex flex-wrap gap-x-4">
          <a
            className={link}
            href={subjectHref({ id, label: title }, locale).href}
            target="_blank"
            rel="noopener noreferrer"
          >
            {m.library_backlog_details()} ↗
          </a>
          {copies && (
            <a
              className={link}
              href={`/${locale}/library/copies?subjectId=${id}`}
              target="_blank"
              rel="noopener noreferrer"
            >
              {m.library_copy_heading()} ↗
            </a>
          )}
        </div>
      </div>
      <div className="grid min-w-0 items-end gap-2 min-[23rem]:grid-cols-[minmax(0,1fr)_7rem]">
        <ChoiceField
          label={m.library_backlog_access()}
          value={access}
          onValueChange={(value) => confirm({ platform, value })}
          disabled={!platform}
          wrap
          items={[
            { value: '', label: m.library_backlog_unknown() },
            { value: 'yes', label: m.library_backlog_yes() },
            { value: 'no', label: m.library_backlog_no() },
          ]}
        />
        <Minutes label={m.library_backlog_plan()} value={estimate} change={estimateTime} />
      </div>
      <p role="status" className="font-medium">
        {left === null ? (
          m.library_backlog_time_unknown()
        ) : left < 0 ? (
          m.library_backlog_long()
        ) : (
          <>
            {access === 'yes' && m.library_backlog_fits() + ' · '}
            {m.library_backlog_left({ count: left })}
          </>
        )}
      </p>
      <h4 className="border-t pt-3 font-medium">{m.library_backlog_recent()}</h4>
      {!history.recent.length && (
        <p className="text-muted-foreground">{m.library_progress_discovery_empty_filtered()}</p>
      )}
      <ul className="divide-y">
        {history.recent.map((s) => {
          const state =
            s.state === 'active'
              ? m.library_progress_state_active()
              : s.state === 'completed'
                ? m.library_progress_state_completed()
                : m.library_progress_state_abandoned();
          const text =
            s.mode === 'scalar_amount' && s.amount === null
              ? m.library_progress_measure_absent()
              : shelfProgress(s, locale)?.label;
          return (
            <li key={s.id} className="flex flex-wrap items-center justify-between gap-x-2 py-1">
              <div>
                <p>
                  {state} · <span className="tabular-nums">{text}</span>
                </p>
                <div className="flex flex-wrap items-center gap-x-2 text-xs text-muted-foreground">
                  <time dateTime={s.startedAt}>{date.format(new Date(s.startedAt))}</time>
                  <ResourceIdentifier
                    label={m.library_progress_address_session()}
                    value={s.id}
                    peers={history.recent.map((row) => row.id)}
                  />
                </div>
              </div>
              {readable && s.allowedActions?.open.allowed && (
                <a className={link} href={`/${locale}/library/progress/${s.id}`}>
                  {m.library_progress_open()}
                  <span className="sr-only">
                    {title} · {state} · {s.id}
                  </span>
                </a>
              )}
            </li>
          );
        })}
      </ul>
      <a className={link + ' w-fit'} href={`/${locale}/library/progress?subjectId=${id}`}>
        {history.more ? m.library_backlog_all() : m.library_playlog()}
        <span className="sr-only">{title}</span>
      </a>
    </section>
  );
}

export function NextSession({ locale }: { locale: string }) {
  const selection = useContext(GameSelection);
  const origin = useContext(PersonalShelfOrigin);
  const [platform, setPlatform] = useState('');
  const [budget, setBudget] = useState('');
  if (!origin || !selection?.picks.length) return null;
  const { picks } = selection;
  return (
    <div className="flex max-w-full flex-wrap items-center gap-x-2">
      <Dialog>
        <DialogTrigger render={<Button className="ui-control" />}>
          {m.library_backlog_title()} ({picks.length}/2)
        </DialogTrigger>
        <DialogContent className="max-h-[90dvh] grid-rows-[auto_minmax(0,1fr)] gap-4 p-4 sm:max-w-3xl sm:p-6">
          <DialogTitle className="pe-10 text-lg font-semibold">{m.library_backlog_title()}</DialogTitle>
          <div className="grid min-w-0 gap-4 overflow-y-auto p-1">
            <DialogDescription>{m.library_backlog_hint()}</DialogDescription>
            <div className="grid min-w-0 grid-cols-2 items-end gap-3">
              <label className="grid min-w-0 gap-1 font-medium">
                {m.library_backlog_device()}
                <Input
                  value={platform}
                  maxLength={80}
                  autoComplete="off"
                  onChange={(event) => setPlatform(event.target.value)}
                />
              </label>
              <Minutes label={m.library_backlog_budget()} value={budget} change={setBudget} />
            </div>
            <div
              className={
                picks.length > 1
                  ? 'grid min-w-0 gap-5 divide-y sm:grid-cols-2 sm:divide-x sm:divide-y-0 [&>section]:first:pb-3 sm:[&>section]:first:pe-5'
                  : 'grid min-w-0'
              }
            >
              {picks.map((pick) => (
                <ReleasePlan
                  key={pick.id}
                  pick={pick}
                  locale={locale}
                  origin={origin}
                  platform={platform.trim()}
                  budget={budget}
                  peers={picks.map((item) => item.id)}
                />
              ))}
            </div>
          </div>
        </DialogContent>
      </Dialog>
      <Button variant="ghost" className="ui-control" onClick={selection.clear}>
        {m.library_selection_clear()}
      </Button>
    </div>
  );
}
