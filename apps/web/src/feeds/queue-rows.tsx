import { cn } from '@rezics/ui/utils';
import { ActivityTime, fullDateTime } from '@rezics/ui/relative-time';
import { identityPeers, shortenIdentifier } from '@rezics/ui/short-identifier';
import { Button } from '@rezics/ui/shadcn/button';
import { Checkbox } from '@rezics/ui/shadcn/checkbox';
import { Check, ListChecks, ListPlus, ListCheck, Star, Undo2 } from 'lucide-react';
import { useLayoutEffect, useRef, useState, type MouseEvent } from 'react';
import { m } from '../paraglide/messages.js';
import { getLocale } from '../paraglide/runtime.js';
import { useReaderCurrentOrigin } from '../session/reader';
import { IssueContext, usePassageStep } from './issue-context';
import type { IssueQuery } from './issue-find';
import { compareVersion, setIssuesRead, versionMark } from './issue-marks';
import type { PassagePlace } from './issue-passage';
import type { IssueRef, QueueFilter, QueueRow } from './issue-queue';
import { IssueStar } from './issue-star';
import { setIssueStar } from './issue-stars';
import { operations, Retry } from './update-read';

type Props = {
  filter: QueueFilter;
  search: IssueQuery | undefined;
  rememberPlace: (place: PassagePlace) => void;
  retryPage: () => void;
  rows: QueueRow[];
  handles: Map<string, string>;
  picks?: { items: IssueRef[]; full: boolean; toggle: (item: QueueRow) => void };
  opened?: string | undefined;
  preview?: boolean;
  onReview?: (active: boolean) => void;
  alongside?: QueueRow[] | undefined;
  open: (event: MouseEvent<HTMLAnchorElement>, item: QueueRow) => void;
};

export function QueueRows({
  rows,
  handles,
  open,
  filter,
  search,
  rememberPlace,
  retryPage,
  picks,
  opened,
  preview,
  alongside,
  onReview,
}: Props) {
  const origin = useReaderCurrentOrigin('queue-page', operations);
  const locale = getLocale();
  const date = new Intl.DateTimeFormat(locale, { dateStyle: 'medium', timeZone: 'UTC' });
  const [items, setItems] = useState(rows);
  const [selected, select] = useState<string[]>();
  const [saving, setSaving] = useState(false);
  const [failed, setFailed] = useState<{ key: string; conflict: boolean }>();
  const list = useRef<HTMLOListElement>(null);
  const trigger = useRef<HTMLButtonElement>(null);
  const focus = useRef<'start' | 'cancel' | 'done'>(null);
  const step = usePassageStep(search, rememberPlace, setItems);
  const retry = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    if (step.failed && document.activeElement === document.body) retry.current?.querySelector('button')?.focus();
  }, [step.failed]);
  const pending = saving || !!step.active;
  const reviewing = selected !== undefined || pending;
  useLayoutEffect(() => {
    if (!reviewing || !onReview) return;
    onReview(true);
    return () => onReview(false);
  }, [reviewing, onReview]);
  // Only matching titles by the same author need calendar dates. A same-day tie also needs a reference.
  const visible = alongside ? [...items, ...alongside] : items;
  const names = identityPeers(
    visible,
    (item) => item.threadId,
    (item) => [item.title, handles.get(item.accountId)],
  );
  const peers = identityPeers(
    visible,
    (item) => item.threadId,
    (item) => [item.title, handles.get(item.accountId), date.format(new Date(item.at))],
  );
  const unread = items.filter((item) => item.mark === undefined);

  useLayoutEffect(() => {
    const intent = focus.current;
    focus.current = null;
    if (intent === 'start')
      list.current?.querySelector<HTMLElement>('[role=checkbox]:not([aria-disabled=true])')?.focus();
    if (intent === 'cancel') trigger.current?.focus();
    if (intent === 'done') list.current?.querySelector<HTMLElement>('li:last-child a')?.focus({ preventScroll: true });
  }, [selected]);

  const current = () => origin.current(0);
  async function apply(
    keys: string[],
    change: { read: boolean; acknowledge?: HTMLButtonElement } | { starred: boolean; item: QueueRow },
  ) {
    if (!keys.length || pending || !current() || !origin.subject) return;
    setSaving(true);
    const ok =
      'read' in change
        ? await setIssuesRead(
            origin.subject,
            items.filter((item) => keys.includes(item.key)),
            change.read,
            current,
          )
        : await setIssueStar(origin.subject, change.item.accountId, change.item.threadId, change.starred, current);
    if (!current()) return;
    setSaving(false);
    setFailed(ok === true ? undefined : { key: keys[0]!, conflict: ok === 'conflict' });
    if (ok !== true) return;
    if ('read' in change && change.acknowledge === document.activeElement) {
      change.acknowledge.closest('li')?.querySelector('a')?.focus({ preventScroll: true });
    }
    setItems(
      items.map((item) =>
        !keys.includes(item.key)
          ? item
          : 'read' in change
            ? { ...item, mark: change.read ? versionMark(item) : undefined }
            : { ...item, starred: change.starred },
      ),
    );
    if (selected) {
      focus.current = 'done';
      select(undefined);
    }
  }

  const failure = failed?.conflict ? (
    <Retry retry={retryPage} message={m.feeds_changedissue_conflict()} />
  ) : (
    <p role="alert" className="text-sm">
      {m.feeds_queue_save_error()}
    </p>
  );

  return (
    <>
      {step.failed && (
        <div ref={retry}>
          <Retry retry={retryPage} message={m.feeds_passage_unavailable()} />
        </div>
      )}
      {filter === 'unread' && unread.length > 1 && (
        <div className="mb-2 flex flex-wrap items-center gap-2">
          <Button
            ref={trigger}
            variant="outline"
            size="sm"
            className="ui-control"
            disabled={pending}
            onClick={() => {
              setFailed(undefined);
              focus.current = selected ? 'cancel' : 'start';
              select(
                selected
                  ? undefined
                  : unread
                      .filter((item) => !item.starred && !picks?.items.some((ref) => ref.key === item.key))
                      .map((item) => item.key),
              );
            }}
          >
            {!selected && <ListChecks aria-hidden />}
            {selected ? m.action_cancel() : m.feeds_queue_select()}
          </Button>
          {selected && (
            <span className="text-sm text-muted-foreground">
              {picks?.items.length ? m.feeds_lettersdesk_except() : m.feeds_queue_except()}
            </span>
          )}
        </div>
      )}
      <ol className="divide-y border-y" ref={list}>
        {items.map((item) => {
          const picked = (picks?.items.findIndex((ref) => ref.key === item.key) ?? -1) + 1;
          const pickLabel = picked ? m.feeds_lettersdesk_remove() : m.feeds_lettersdesk_add();
          const read = item.mark !== undefined;
          const version = compareVersion(item);
          const changed = version === 'changed';
          const unknown = version === 'unknown';
          const action = read ? m.feeds_queue_mark_unread() : m.feeds_queue_mark_read();
          const ties = peers.get(item.threadId);
          const reference = ties && shortenIdentifier(item.threadId, ties);
          const author = handles.get(item.accountId);
          const day = names.has(item.threadId) ? date.format(new Date(item.at)) : null;
          const label = [item.title, author, day, reference].filter(Boolean).join(' · ');
          const title = <bdi className={read && !changed ? 'font-medium' : 'font-semibold'}>{item.title}</bdi>;
          const byline = (
            <span
              className={cn(
                'flex min-w-0 flex-wrap items-center gap-x-2 text-sm font-normal text-muted-foreground',
                day ? '@max-[34rem]/letter:col-span-full' : '@max-[21rem]/letter:col-span-full',
              )}
            >
              {author && <bdi>{author}</bdi>}
              {day ? (
                <time dateTime={item.at} title={fullDateTime(item.at, locale)}>
                  {day}
                </time>
              ) : (
                <ActivityTime value={item.at} locale={locale} inspect={!selected} />
              )}
              {(preview || filter === 'all' || filter === 'starred') && (
                <span className={read ? undefined : 'font-semibold text-foreground'}>
                  {read ? m.feeds_queue_read() : m.feeds_queue_unread()}
                </span>
              )}
              {reference && <bdi className="max-w-full">{reference}</bdi>}
            </span>
          );
          return (
            <li key={item.key} className="@container/letter min-w-0 py-2 wrap-anywhere">
              {opened === item.key && (
                <p className="mb-1 text-sm font-medium text-primary">{m.feeds_lettersdesk_opened()}</p>
              )}
              {selected ? (
                <label className="flex min-h-11 items-center gap-3">
                  <Checkbox
                    checked={selected.includes(item.key)}
                    disabled={pending || read}
                    onCheckedChange={(checked) =>
                      select(checked ? [...selected, item.key] : selected.filter((key) => key !== item.key))
                    }
                  />
                  <span className="grid min-w-0 flex-1 gap-1">
                    {title}
                    {byline}
                  </span>
                  {picked > 0 && <ListCheck className="size-4" aria-label={m.feeds_lettersdesk_title()} />}
                  {item.starred && <Star className="size-4" fill="currentColor" aria-label={m.feeds_queue_starred()} />}
                  {read && <span className="text-sm">{m.feeds_queue_read()}</span>}
                </label>
              ) : (
                <div className="grid min-w-0 grid-cols-[minmax(0,1fr)_auto] items-center gap-x-2">
                  <h2 className="col-span-full min-w-0 text-base leading-snug @min-[34rem]/letter:col-span-1">
                    <a
                      className="flex w-fit scroll-m-20 items-center hover:underline pointer-coarse:min-h-11"
                      aria-label={label}
                      href={item.href}
                      data-history-return-key={item.key}
                      onClick={(event) => open(event, item)}
                    >
                      {title}
                    </a>
                  </h2>
                  {byline}
                  <div className="col-start-2 ms-auto flex max-w-[72cqw] items-center justify-end gap-1 @min-[34rem]/letter:row-span-2 @min-[34rem]/letter:row-start-1">
                    {picks && (
                      <Button
                        className="ui-control shrink @max-[34rem]/letter:px-1.5"
                        size="sm"
                        variant={picked ? 'secondary' : 'ghost'}
                        disabled={pending || (!picked && picks.full)}
                        title={pickLabel}
                        aria-label={pickLabel + ' · ' + label}
                        aria-pressed={!!picked}
                        onClick={() => picks.toggle(item)}
                      >
                        <span className="@min-[21rem]/letter:@max-[34rem]/letter:hidden">
                          {picked ? <ListCheck aria-hidden /> : <ListPlus aria-hidden />}
                        </span>
                        <span className="@max-[21rem]/letter:sr-only">{m.feeds_lettersdesk_title()}</span>
                        {picked || ''}
                      </Button>
                    )}
                    <IssueStar
                      title={label}
                      pending={pending}
                      starred={item.starred}
                      change={() => void apply([item.key], { item, starred: !item.starred })}
                    />
                    <Button
                      variant="outline"
                      size="sm"
                      className="ui-control shrink @max-[34rem]/letter:px-1.5"
                      disabled={pending}
                      focusableWhenDisabled
                      aria-label={action + ' · ' + label}
                      title={action}
                      onClick={() => void apply([item.key], { read: !read })}
                    >
                      {read ? (
                        <Undo2 aria-hidden className="@max-[34rem]/letter:hidden" />
                      ) : (
                        <Check aria-hidden className="@max-[34rem]/letter:hidden" />
                      )}
                      {action}
                    </Button>
                  </div>
                </div>
              )}
              {!selected && (changed || unknown || (read && filter === 'changed')) && (
                <p role="status" className="mt-1 text-sm font-medium">
                  {changed
                    ? m.feeds_changedissue_badge()
                    : unknown
                      ? m.feeds_changedissue_unknown()
                      : m.feeds_changedissue_done()}
                </p>
              )}
              {(preview || search?.phrase || filter === 'changed' || changed) && (
                <IssueContext
                  item={item}
                  label={label}
                  active={step.active === item.key}
                  paused={step.paused}
                  disabled={pending || !!selected}
                  move={(position) => step.move(item, position)}
                />
              )}
              {!selected && (changed || (unknown && versionMark(item) !== true)) && (
                <Button
                  variant="secondary"
                  size="sm"
                  className="ui-control mt-2 max-w-full whitespace-normal"
                  disabled={pending}
                  focusableWhenDisabled
                  aria-label={m.feeds_changedissue_ack() + ' · ' + label}
                  onClick={(event) => void apply([item.key], { read: true, acknowledge: event.currentTarget })}
                >
                  <Check aria-hidden />
                  {m.feeds_changedissue_ack()}
                </Button>
              )}
              {!selected && failed?.key === item.key && failure}
            </li>
          );
        })}
      </ol>
      {selected && (
        <div className="my-3 flex flex-wrap items-center justify-end gap-2">
          {failed && failure}
          <Button variant="outline" className="ui-control" disabled={pending} onClick={() => trigger.current?.click()}>
            {m.action_cancel()}
          </Button>
          <Button
            className="ui-control"
            disabled={pending || !selected.length}
            onClick={() => void apply(selected, { read: true })}
          >
            {m.feeds_queue_apply({ count: selected.length })}
          </Button>
        </div>
      )}
    </>
  );
}
