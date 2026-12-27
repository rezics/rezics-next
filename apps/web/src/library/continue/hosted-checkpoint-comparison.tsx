import { identityPeers, shortenIdentifier } from '@rezics/ui/short-identifier';
import { subjectViewHref } from '../../subject/subject-href';
import { Button } from '@rezics/ui/shadcn/button';
import { useLayoutEffect, useState, type MouseEvent } from 'react';
import { m } from '../../paraglide/messages.js';
import type { Locale } from '../../paraglide/runtime.js';
import type { HostedCheckpointItem } from './hosted-checkpoint-source';
import type { CheckpointUpdate } from './hosted-checkpoint-update';

export type AvailableChapter = Extract<HostedCheckpointItem, { availability: 'available' }>;
export type CheckChapter = (item: AvailableChapter, signal: AbortSignal) => Promise<CheckpointUpdate>;

/** A single expanded row owns the request. Its result is never part of the shelf cache or browser history. */
export function HostedCheckpointComparison({
  check,
  item,
  locale,
  openChapter,
  refresh,
  focusTrigger,
}: {
  check: CheckChapter;
  item: AvailableChapter;
  locale: Locale;
  openChapter?: ((event: MouseEvent<HTMLAnchorElement>) => void) | undefined;
  refresh: (event: MouseEvent<HTMLButtonElement>) => void;
  focusTrigger: () => void;
}) {
  const [attempt, setAttempt] = useState(0);
  const [result, setResult] = useState<CheckpointUpdate>();
  useLayoutEffect(() => {
    const controller = new AbortController();
    const { signal } = controller;
    void check(item, signal).then(
      (value) => {
        if (!signal.aborted) setResult(value);
      },
      () => {
        if (!signal.aborted) setResult({ state: 'unavailable' });
      },
    );
    return () => controller.abort();
  }, [item, check, attempt]);

  const options = { locale };
  const language = item.bodyLanguage ?? item.resolvedLanguage;
  const link = {
    'data-history-return-key': item.subjectId,
    hrefLang: language,
    onClick: openChapter,
    className:
      'ui-control-sm grid w-fit max-w-full items-center rounded-sm text-destination underline-offset-4 focus-visible:outline-2 focus-visible:outline-ring',
  };
  if (!result) return <p aria-busy="true">{m.gaprelease_checking({}, options)}</p>;
  if (result.state !== 'ready') {
    const retry = result.state === 'unavailable' || result.state === 'changed';
    return (
      <>
        <p>
          {retry
            ? m.gapedition_error({}, options)
            : result.state === 'stale'
              ? m.library_hosted_save_changed({}, options)
              : result.state === 'language'
                ? m.library_hosted_language_missing({}, options)
                : m.gapedition_missing({}, options)}
        </p>
        {retry ? (
          <Button
            type="button"
            className="ui-control-sm"
            variant="outline"
            size="sm"
            onClick={(event) => {
              if (event.detail === 0) focusTrigger();
              setResult(undefined);
              setAttempt((value) => value + 1);
            }}
          >
            {m.gaprelease_retry({}, options)}
          </Button>
        ) : result.state === 'stale' ? (
          <Button type="button" className="ui-control-sm" variant="outline" size="sm" onClick={refresh}>
            {m.library_hosted_refresh({}, options)}
          </Button>
        ) : null}
      </>
    );
  }
  const { chapter, next } = result;
  const books = next.state === 'end' ? (next.books ?? []) : [];
  const peers = identityPeers(
    books,
    (book) => book.id,
    (book) => [book.kind, book.label],
  );
  return (
    <>
      <p>
        {chapter.state === 'current'
          ? m.library_hosted_current({}, options)
          : chapter.state === 'same'
            ? m.library_hosted_same({}, options)
            : m.library_hosted_revised({}, options)}{' '}
        {next.state === 'end'
          ? m.gaprelease_end({}, options)
          : next.state === 'unavailable'
            ? m.gaprelease_next_unavailable({}, options)
            : next.state === 'available' && next.change === 'appended'
              ? m.gaprelease_after_end({}, options)
              : next.state === 'available' && next.change === 'different'
                ? m.gaprelease_next_changed({}, options)
                : null}
      </p>
      {chapter.state !== 'current' ? (
        <a {...link} href={chapter.href}>
          <span className="underline">{m.gapedition_open({}, options)}</span>
        </a>
      ) : null}
      {books.map((book) => {
        const tied = peers.get(book.id);
        const series = book.kind === 'series';
        return (
          <a
            key={book.id}
            className={link.className}
            data-history-return-key={item.subjectId}
            href={subjectViewHref(book, locale, series ? 'contents' : 'editions')}
            onClick={openChapter}
          >
            <span className="min-w-0 wrap-anywhere">
              <span className="text-muted-foreground">
                {series ? m.work_franchise_kind_book_series({}, options) : m.library_hosted_sequel({}, options)} ·{' '}
              </span>
              <bdi className="underline" lang={book.language}>
                {book.label}
              </bdi>
              {tied && <bdi dir="ltr"> {shortenIdentifier(book.id, tied)}</bdi>}
              {' · '}
              {series ? m.subject_contents({}, options) : m.subject_editions({}, options)}
            </span>
          </a>
        );
      })}
      {next.state === 'available' ? (
        <a {...link} href={next.href}>
          <span className="min-w-0">
            <span className="text-muted-foreground">{m.book_reader_next({}, options)} · </span>
            <bdi className="underline" lang={language}>
              {next.title}
            </bdi>
          </span>
        </a>
      ) : null}
    </>
  );
}
