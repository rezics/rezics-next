import { Button } from '@rezics/ui/shadcn/button';
import { ExternalLink } from 'lucide-react';
import { useEffect, useLayoutEffect, useState } from 'react';
import { readBookSubjects, type BookSubject } from '../books/book-subjects-read';
import { catalogueEntries } from '../features/catalogue/catalogue-entry';
import { literaryReturnFragment, listenForLiteraryReceipt } from '../features/catalogue/literary-return';
import { readWithin } from '../kernel/read-deadline';
import { m } from '../paraglide/messages.js';
import type { Locale } from '../paraglide/runtime.js';
import { ResourceIdentifier } from '../resource-identifier';
import { subjectHref } from '../subject/subject-href';

// Owned by the book workspace, above the editor that is replaced on a stale draft reload.
export function useManuscriptSubjectReturn(reader: string, current: () => boolean) {
  const [pending, setPending] = useState<{ ticket: string; id?: string }>();
  useLayoutEffect(() => {
    if (!pending || pending.id || !current()) return;
    return listenForLiteraryReceipt(pending.ticket, reader, (id) => {
      if (current()) setPending((active) => (active === pending ? { ...pending, id } : active));
    });
  }, [current, pending, reader]);
  return {
    pending,
    begin(anchor: HTMLAnchorElement) {
      const ticket = crypto.randomUUID();
      anchor.hash = literaryReturnFragment(ticket);
      setPending({ ticket });
    },
    dismiss: () => setPending(undefined),
  };
}

export type ManuscriptSubjectReturn = ReturnType<typeof useManuscriptSubjectReturn>;

export function OpeningSubjectReturn({
  creation,
  locale,
  current,
  onLink,
}: {
  creation: ManuscriptSubjectReturn;
  locale: Locale;
  current: () => boolean;
  onLink: (row: BookSubject) => void;
}) {
  const options = { locale };
  const id = creation.pending?.id;
  const [attempt, setAttempt] = useState(0);
  const [subject, setSubject] = useState<BookSubject | null>();
  useEffect(() => {
    if (!id || !current()) return;
    const controller = new AbortController();
    const { signal } = controller;
    void readWithin(
      (readSignal) => readBookSubjects({ data: { locale, subjectIds: [id] }, signal: readSignal }),
      signal,
      10_000,
    )
      .catch(() => [])
      .then((rows) => {
        if (!signal.aborted && current()) setSubject(rows.find((row) => row.id === id) ?? null);
      });
    return () => controller.abort();
  }, [id, current, locale, attempt]);

  if (!creation.pending)
    return (
      <a
        className="studio-skip ui-touch-target w-fit gap-1"
        href={catalogueEntries.literary({ locale }).href}
        target="_blank"
        rel="noreferrer"
        onClick={(event) => {
          if (!current()) event.preventDefault();
          else creation.begin(event.currentTarget);
        }}
      >
        {m.studio_opening_subject_create({}, options)}
        <ExternalLink aria-hidden className="size-3.5" />
        <span className="sr-only"> — {m.books_catalogue_new_tab({}, options)}</span>
      </a>
    );

  return (
    <div className="studio-action-row">
      {!id ? (
        <p className="studio-help" role="status">
          {m.studio_opening_subject_wait({}, options)}
        </p>
      ) : subject === undefined ? (
        <p role="status">{m.candidate_loading({}, options)}</p>
      ) : (
        <>
          <div className="flex min-w-0 flex-wrap items-center gap-2 wrap-anywhere" role="status">
            {subject ? (
              <>
                <span className="studio-help">{m.catalogue_create_created({}, options)}</span>
                <a className="studio-skip" href={subjectHref(subject, locale).href} target="_blank" rel="noreferrer">
                  <bdi lang={subject.lang ?? undefined}>{subject.label}</bdi>
                  <span className="sr-only"> — {m.books_catalogue_new_tab({}, options)}</span>
                </a>
              </>
            ) : (
              <span>{m.studio_opening_subject_unavailable({}, options)}</span>
            )}
            <ResourceIdentifier label={m.specialist_identity_subject_id({}, options)} value={id} locale={locale} />
          </div>
          {subject ? (
            <Button className="ui-control" type="button" onClick={() => current() && onLink(subject)}>
              {m.studio_opening_subject_link({}, options)}
            </Button>
          ) : (
            <Button
              className="ui-control"
              type="button"
              variant="outline"
              onClick={() => {
                if (!current()) return;
                setSubject(undefined);
                setAttempt((value) => value + 1);
              }}
            >
              {m.catalogue_retry_loading_result({}, options)}
            </Button>
          )}
        </>
      )}
      <Button className="ui-control" type="button" variant="ghost" onClick={creation.dismiss}>
        {id ? m.studio_opening_subject_skip({}, options) : m.action_cancel({}, options)}
      </Button>
    </div>
  );
}
