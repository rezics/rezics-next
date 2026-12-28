import { useEffect, useState } from 'react';
import { formatJournalDate, parseJournalDateText } from '@rezics/progress';
import { EntityPicker, type EntityPickerSubject } from '@rezics/ui/entity-picker';
import { Button } from '@rezics/ui/shadcn/button';
import { Input } from '@rezics/ui/shadcn/input';
import { m } from '../../../../paraglide/messages.js';
import { ResourceIdentifier } from '../../../../resource-identifier';
import { coverSrc } from '../../../../media/cover-src';
import { searchSubjectChoices } from '../../../../subject/choice-search';
import { LibraryDisclosureSummary } from '../../../disclosure-summary';
import { ViewingVersions } from '../../progress/film-viewings';
import { readCurrentViewerProgressIndex } from '../../progress/progress-server';
import type { ProgressIndex } from '../../progress/progress-reads';
import { pickerSubject } from '../../progress/progress-picker';
import { viewingJournal, type Reader, type Selection } from './adoption';
import type { Ticket } from './diary-file';

async function films(text: string, signal: AbortSignal) {
  const choices = await searchSubjectChoices(text, signal, 'schema:Movie');
  return choices.filter((row) => row.type === 'schema:Movie');
}

export function Reference({ item }: { item: EntityPickerSubject }) {
  return (
    <div className="flex flex-wrap items-center gap-x-2">
      <bdi className="font-medium">{item.title}</bdi>
      {item.year && <span>{item.year}</span>}
      <ResourceIdentifier label={item.title} value={item.id} />
    </div>
  );
}

function Earlier({ row, reader }: { row: ProgressIndex['sessions'][number]; reader: Reader }) {
  const [date, setDate] = useState<string>();
  const [busy, setBusy] = useState(false);
  async function inspect() {
    if (busy || !reader.current()) return;
    setBusy(true);
    const journal = await viewingJournal(reader, row.id).catch(() => null);
    if (!reader.current()) return;
    setBusy(false);
    setDate(journal ? formatJournalDate(journal.finishDate) || m.library_diary_reported_not_reported() : '');
  }
  return (
    <li className="flex flex-wrap items-center justify-between gap-x-3 py-1">
      <div className="flex flex-wrap items-center gap-x-2">
        <bdi>
          {row.versionSubject
            ? pickerSubject(row.versionSubject).title
            : row.versionSubjectId
              ? m.library_diary_film_unavailable()
              : m.library_diary_film_none()}
        </bdi>
        <ResourceIdentifier value={row.id} label={m.library_progress_address_session()} />
      </div>
      {date ? (
        <span role="status">{date}</span>
      ) : (
        <Button variant="ghost" className="ui-control" disabled={busy} onClick={inspect}>
          {date === '' ? m.library_progress_retry() : m.library_diary_film_date()}
        </Button>
      )}
    </li>
  );
}

export function Match({
  row,
  reader,
  initial,
  suggestion,
  reuse,
  review,
}: {
  row: Ticket;
  reader: Reader;
  initial: Selection | undefined;
  suggestion: string | undefined;
  reuse: { number: number; movie: EntityPickerSubject } | undefined;
  review: (selection: Selection) => void;
}) {
  const [movie, choose] = useState(initial?.movie);
  const [version, setVersion] = useState(initial?.version);
  const [date, setDate] = useState(initial?.date ?? suggestion ?? row.watched);
  const [request, requestPage] = useState<{ cursor?: string }>({});
  const [prior, setPrior] = useState<ProgressIndex | null>();
  const invalid = !!date && !parseJournalDateText(date);
  const mismatch = !!movie?.year && !!row.year && movie.year !== Number(row.year);
  useEffect(() => {
    if (!movie || mismatch || !reader.current()) return;
    const controller = new AbortController();
    const current = () => !controller.signal.aborted && reader.current();
    void readCurrentViewerProgressIndex({
      data: { subjectId: movie.id, state: 'completed', ...request },
      signal: controller.signal,
    })
      .then(({ page, viewer }) => {
        if (!current()) return;
        const supported = page.progressChoices?.some(
          (choice) =>
            choice.mode === 'scalar_amount' &&
            choice.units.some((unit) => unit.id === 'minute' && unit.total !== 'required'),
        );
        setPrior(
          viewer === reader.viewer &&
            page.viewerState === 'signed_in' &&
            !page.addressIssue &&
            !page.staleContinuation &&
            page.subjectId === movie.id &&
            page.selectedSubject?.id === movie.id &&
            page.selectedSubject.type === 'schema:Movie' &&
            page.state === 'completed' &&
            supported
            ? page
            : null,
        );
      })
      .catch(() => {
        if (current()) setPrior(null);
      });
    return () => controller.abort();
  }, [movie, request, reader, mismatch]);
  function load(cursor?: string) {
    setPrior(undefined);
    requestPage(cursor ? { cursor } : {});
  }
  return (
    <div className="grid min-w-0 gap-4">
      {!movie && reuse && (
        <div className="space-y-1">
          <Reference item={reuse.movie} />
          <Button
            className="ui-control"
            variant="outline"
            onClick={() => {
              choose(reuse.movie);
              setVersion(undefined);
              load();
            }}
          >
            {m.library_film_queue_reuse({ number: reuse.number })}
          </Button>
        </div>
      )}
      <EntityPicker
        inlineResults
        label={m.library_diary_transfer_movie()}
        placeholder={m.library_diary_transfer_movie()}
        src={coverSrc}
        search={films}
        canSearchAll={searchSubjectChoices.canSearchAll}
        searchPage={(text, signal, cursor) => searchSubjectChoices.page(text, signal, cursor, 'schema:Movie')}
        value={movie ? [movie] : []}
        suggestedSearch={{ query: row.name, label: m.library_diary_transfer_search() }}
        onValueChange={([next]) => {
          choose(next);
          setVersion(undefined);
          load();
        }}
      />
      {mismatch && (
        <p role="alert" className="text-destructive">
          {m.library_diary_transfer_year()}
        </p>
      )}
      {movie &&
        !mismatch &&
        !prior &&
        (prior === null ? (
          <div role="alert">
            {m.library_progress_unavailable()}{' '}
            <Button className="ui-control" variant="outline" onClick={() => load()}>
              {m.library_progress_retry()}
            </Button>
          </div>
        ) : (
          <p role="status">{m.library_progress_discovery_loading()}</p>
        ))}
      {movie && prior && (
        <>
          {prior.sessions.length ? (
            <details>
              <LibraryDisclosureSummary>{m.library_diary_transfer_prior()}</LibraryDisclosureSummary>
              <ul className="divide-y">
                {prior.sessions.map((session) => (
                  <Earlier key={session.id} reader={reader} row={session} />
                ))}
              </ul>
              {prior.next && (
                <Button className="ui-control" variant="outline" onClick={() => load(prior.next!)}>
                  {m.library_diary_next()}
                </Button>
              )}
            </details>
          ) : (
            <p className="text-muted-foreground">{m.library_progress_discovery_empty_filtered()}</p>
          )}
          <div className="grid min-w-0 gap-2">
            <ViewingVersions
              sessions={prior.sessions}
              subjectId={movie.id}
              selected={version}
              disabled={false}
              choose={([next]) => setVersion(next)}
            />
            {!version && (
              <details>
                <LibraryDisclosureSummary>{m.library_progress_version()}</LibraryDisclosureSummary>
                <EntityPicker
                  inlineResults
                  placeholder={m.library_progress_version()}
                  label={m.library_progress_version()}
                  src={coverSrc}
                  search={searchSubjectChoices}
                  value={[]}
                  onValueChange={([next]) => setVersion(next)}
                />
                <p className="text-muted-foreground">{m.library_progress_version_scope()}</p>
              </details>
            )}
            {version && <p className="text-muted-foreground">{m.library_progress_version_scope()}</p>}
          </div>
          <label className="grid gap-1">
            {m.library_diary_film_date()}
            <Input
              className="ui-control max-w-52"
              value={date}
              placeholder="YYYY-MM-DD"
              aria-invalid={invalid}
              onChange={(event) => setDate(event.target.value)}
            />
            <span className={invalid ? 'text-destructive' : 'text-muted-foreground'}>
              {invalid ? m.library_occurrence_date_invalid() : m.library_occurrence_date_help()}
            </span>
          </label>
          <Button
            className="ui-control justify-self-start"
            disabled={invalid || mismatch || movie.id === version?.id}
            onClick={() => review({ movie, version, date })}
          >
            {m.library_diary_transfer_review()}
          </Button>
        </>
      )}
    </div>
  );
}
