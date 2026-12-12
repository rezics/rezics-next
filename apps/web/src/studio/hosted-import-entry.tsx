import { DocumentBody } from '@rezics/editor/reader';
import { hasDocumentContent } from '@rezics/document';
import { NativeCheckbox } from '@rezics/ui/native-checkbox';
import { Button } from '@rezics/ui/shadcn/button';
import { Input } from '@rezics/ui/shadcn/input';
import { useEffect, useId, useRef, useState, useSyncExternalStore, type FormEvent } from 'react';
import { m } from '../paraglide/messages.js';
import { localizeHref, type Locale } from '../paraglide/runtime.js';
import { AuthoringDepartureBoundary, useAuthoringDeparture } from '../threads/authoring-departure';
import type { HistoricalReaderSource } from '../threads/historical-reader-provenance';
import { readStudioAuthoringAdmission } from './authoring-admission';
import { hostedOpeningVisibility, type HostedOwnedBook } from './hosted-contract';
import { hostedImportCopy } from './hosted-import-copy';
import { hostedImportTransport } from './hosted-import-actions';
import {
  HostedImportError,
  hostedImportLimits,
  previewHostedImport,
  type HostedImportChapter,
  type HostedImportNotice,
  type HostedImportPreview,
} from './hosted-import-preview';
import { HostedImportVisit } from './hosted-import-write';
import { hostedOwnerBookHref } from './hosted-inventory';
import { useStudioAuthoringAdmission } from './use-studio-authoring-admission';
import { workbenchCopy } from './workbench-copy';

type Props = {
  owner: HostedOwnedBook;
  source: HistoricalReaderSource | null;
  accountId: string | null | undefined;
  csrfToken: string | null;
  locale: Locale;
};
type ChapterRow = { id: number; chapter: HostedImportChapter; title: string; include: boolean; hasBody: boolean };
type Review = { proposal: HostedImportPreview; rows: ChapterRow[] };

export function HostedBookImportLink({ owner, locale }: Pick<Props, 'owner' | 'locale'>) {
  const privateBook = hostedOpeningVisibility(owner.item) === 'draft';
  const admission = useStudioAuthoringAdmission(privateBook ? owner.viewer.accountId : null, 'studio_book_import');
  if (admission !== 'available') return null;
  return (
    <a
      className="studio-skip"
      href={localizeHref(hostedOwnerBookHref(owner.item, owner.viewer) + '&import=1', { locale })}
    >
      {hostedImportCopy[locale].heading}
    </a>
  );
}

export function HostedBookImportEntry({ accountId, owner, source, csrfToken, locale }: Props) {
  const copy = hostedImportCopy[locale];
  const privateBook = hostedOpeningVisibility(owner.item) === 'draft' && accountId === owner.viewer.accountId;
  const admit = useStudioAuthoringAdmission(privateBook ? (accountId ?? null) : null, 'studio_book_import');
  const returnHref = localizeHref(hostedOwnerBookHref(owner.item, owner.viewer), { locale });
  const visitKey = JSON.stringify([source?.id, accountId, owner.item.catalogueId, owner.viewer.authnEpoch]);
  const [retained, setRetained] = useState<string | null>(null);
  useEffect(() => {
    if (admit === 'available') setRetained(visitKey);
    else if (admit === 'denied') setRetained(null);
  }, [admit, visitKey]);
  const mayMount = privateBook && (admit === 'available' || (admit === 'unavailable' && retained === visitKey));
  return (
    <section
      data-slot={mayMount && source && csrfToken ? 'hosted-book-import' : undefined}
      className="studio-stack mx-auto max-w-4xl p-4"
    >
      <h1>{copy.heading}</h1>
      <p>{owner.item.title}</p>
      <a className="studio-skip" href={returnHref}>
        {copy.back}
      </a>
      {mayMount && source && csrfToken ? (
        <AuthoringDepartureBoundary sessionBound={false} navigationMessages={workbenchCopy[locale].departure}>
          <HostedBookImportVisit
            key={visitKey}
            owner={owner}
            source={source}
            csrfToken={csrfToken}
            returnHref={returnHref}
            locale={locale}
          />
        </AuthoringDepartureBoundary>
      ) : (
        <p role="status">{privateBook && admit === 'unknown' ? copy.checking : copy.unavailable}</p>
      )}
    </section>
  );
}

function HostedBookImportVisit({
  owner,
  source,
  csrfToken,
  returnHref,
  locale,
}: {
  owner: HostedOwnedBook;
  source: HistoricalReaderSource;
  csrfToken: string;
  returnHref: string;
  locale: Locale;
}) {
  const copy = hostedImportCopy[locale];
  // The parent keys this visit by Book, account, epoch and reader source. A loader refresh
  // can replace the owner object without ending the visit or its pending command.
  const [initialOwner] = useState(owner);
  const [origin] = useState(() => source.read());
  const isCurrent = () => {
    const now = source.read();
    return (
      now.healthy &&
      now.state === 'signed-in' &&
      now.subject === owner.viewer.accountId &&
      now.generation === origin.generation &&
      now.sourceId === origin.sourceId
    );
  };
  const visit = useRef<HostedImportVisit | null>(null);
  const [writer, setWriter] = useState<HostedImportVisit | null>(null);
  const [review, setReview] = useState<Review>();
  const [active, setActive] = useState<number>();
  const [error, setError] = useState<string>();
  const [loading, setLoading] = useState(false);
  const preview = useRef<AbortController | null>(null);
  const id = useId();
  useEffect(() => {
    const next = new HostedImportVisit({
      owner: initialOwner,
      csrfToken,
      isCurrent,
      transport: hostedImportTransport,
    });
    visit.current = next;
    setWriter(next);
    const stop = source.subscribe(() => {
      if (isCurrent()) return;
      preview.current?.abort();
      setReview(undefined);
      next.dispose();
    });
    return () => {
      stop();
      preview.current?.abort();
      next.dispose();
      if (visit.current === next) visit.current = null;
    };
  }, [initialOwner, source, csrfToken, origin]);

  async function inspect(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (visit.current?.snapshot().kind !== 'idle' || !isCurrent()) return;
    const field = event.currentTarget.elements.namedItem('chapter-files');
    if (!(field instanceof HTMLInputElement) || !field.files?.length) return;
    if (field.files.length > hostedImportLimits.chapters) return setError(copy.limit);
    const files = Array.from(field.files);
    preview.current?.abort();
    const request = new AbortController();
    preview.current = request;
    setReview(undefined);
    setError(undefined);
    setLoading(true);
    try {
      const admission = await readStudioAuthoringAdmission({
        data: { accountId: owner.viewer.accountId, feature: 'studio_book_import' },
        signal: request.signal,
      });
      if (request.signal.aborted || !isCurrent()) return;
      if (admission !== 'available') return setError(copy.unavailable);
      const proposal = await previewHostedImport(files, request.signal);
      if (request.signal.aborted || !isCurrent()) return;
      const rows = proposal.chapters.map((chapter, index) => {
        const hasBody = hasDocumentContent(chapter.document);
        return { id: index, chapter, title: chapter.title, include: hasBody, hasBody };
      });
      setReview({ proposal, rows });
      setActive(rows[0]?.id);
    } catch (reason) {
      if (!request.signal.aborted && isCurrent())
        setError(reason instanceof HostedImportError ? copy[reason.code] : copy.invalid);
    } finally {
      if (preview.current === request) {
        preview.current = null;
        if (isCurrent()) setLoading(false);
      }
    }
  }

  function updateRow(rowId: number, patch: Partial<Pick<ChapterRow, 'include' | 'title'>>) {
    setReview((current) =>
      current
        ? {
            ...current,
            rows: current.rows.map((row) => (row.id === rowId ? { ...row, ...patch } : row)),
          }
        : current,
    );
  }
  function move(rowId: number, direction: -1 | 1) {
    setReview((current) => {
      if (!current) return;
      const rows = [...current.rows];
      const at = rows.findIndex((row) => row.id === rowId);
      const other = at + direction;
      if (at < 0 || other < 0 || other >= rows.length) return current;
      [rows[at], rows[other]] = [rows[other]!, rows[at]!];
      return { ...current, rows };
    });
  }

  if (!writer) return null;
  return (
    <ImportReview
      writer={writer}
      original={owner.item.threadId === null}
      {...{ id, inspect, review, updateRow, move, active, setActive, error, loading, returnHref, locale }}
      reset={() => {
        setReview(undefined);
        setError(undefined);
      }}
    />
  );
}

function ImportReview({
  writer,
  original,
  id,
  inspect,
  review,
  updateRow,
  move,
  active,
  setActive,
  error,
  loading,
  reset,
  returnHref,
  locale,
}: {
  writer: HostedImportVisit;
  original: boolean;
  id: string;
  inspect: (event: FormEvent<HTMLFormElement>) => Promise<void>;
  review: Review | undefined;
  updateRow: (rowId: number, patch: Partial<Pick<ChapterRow, 'include' | 'title'>>) => void;
  move: (rowId: number, direction: -1 | 1) => void;
  active: number | undefined;
  setActive: (value: number) => void;
  error: string | undefined;
  loading: boolean;
  reset: () => void;
  returnHref: string;
  locale: Locale;
}) {
  const copy = hostedImportCopy[locale];
  const state = useSyncExternalStore(writer.subscribe, writer.snapshot, writer.snapshot);
  const writing = state.kind === 'preparing' || state.kind === 'creating' || state.kind === 'placing';
  const recovery = state.kind === 'more' || (state.kind === 'failed' && state.recovery !== 'none');
  const editable = state.kind === 'idle';
  const selected = review?.rows.filter(({ include }) => include) ?? [];
  const visible = review?.rows.find((row) => row.id === active);
  const canStart =
    selected.length > 0 && selected.every(({ title }) => title.trim() && [...title.trim()].length <= 256);
  useAuthoringDeparture(Boolean(review && editable), writing || recovery, id);
  return (
    <>
      <form className="studio-stack" onSubmit={(event) => void inspect(event)}>
        <label htmlFor={id}>{copy.files}</label>
        <Input
          id={id}
          name="chapter-files"
          type="file"
          accept=".epub,.md,.markdown"
          multiple
          required
          disabled={!editable || loading}
          onChange={reset}
        />
        <Button type="submit" className="ui-control w-fit" variant="outline" disabled={!editable || loading}>
          {loading ? copy.reading : copy.preview}
        </Button>
      </form>
      {error ? <p role="alert">{error}</p> : null}
      {state.kind === 'ended' ? <p role="status">{copy.unavailable}</p> : null}
      {review && state.kind !== 'ended' ? (
        <section className="studio-stack">
          <h2>{review.proposal.title ?? copy.mapping}</h2>
          {review.proposal.language ? (
            <p>
              {copy.bookLanguage} {review.proposal.language}
            </p>
          ) : null}
          <ImportNotices locale={locale} notices={review.proposal.notices} />
          <ol className="studio-stack">
            {review.rows.map((row, index) => (
              <li key={row.id} data-slot="hosted-import-chapter" className="studio-stack rounded-md border p-3">
                <label className="studio-action-row">
                  <NativeCheckbox
                    checked={row.include}
                    disabled={!editable || !row.hasBody}
                    onChange={(event) => updateRow(row.id, { include: event.target.checked })}
                  />
                  <span className="break-all">{row.chapter.source}</span>
                </label>
                <label htmlFor={`${id}-title-${row.id}`}>{copy.title}</label>
                <Input
                  id={`${id}-title-${row.id}`}
                  value={row.title}
                  maxLength={512}
                  disabled={!editable || !row.hasBody}
                  onChange={(event) => updateRow(row.id, { title: event.target.value })}
                />
                {row.chapter.language ? (
                  <p>
                    {copy.chapterLanguage} {row.chapter.language}
                  </p>
                ) : null}
                {!row.hasBody ? <p>{copy.empty}</p> : null}
                <ImportNotices locale={locale} notices={row.chapter.notices} />
                <div className="studio-action-row">
                  <Button
                    className="ui-control-sm"
                    variant="outline"
                    size="sm"
                    disabled={!editable || index === 0}
                    onClick={() => move(row.id, -1)}
                  >
                    {copy.earlier}
                  </Button>
                  <Button
                    className="ui-control-sm"
                    variant="outline"
                    size="sm"
                    disabled={!editable || index === review.rows.length - 1}
                    onClick={() => move(row.id, 1)}
                  >
                    {copy.later}
                  </Button>
                  <Button
                    className="ui-control-sm"
                    variant="outline"
                    size="sm"
                    aria-pressed={active === row.id}
                    onClick={() => setActive(row.id)}
                  >
                    {copy.show}
                  </Button>
                </div>
              </li>
            ))}
          </ol>
          {visible ? (
            <section aria-label={copy.chapterPreview}>
              <h3>{visible.title}</h3>
              <DocumentBody document={visible.chapter.document} locale={locale} />
            </section>
          ) : null}
          <p className="studio-help" id={`${id}-destination`}>
            {original ? copy.original : copy.discussion}
          </p>
          {editable ? (
            <Button
              className="ui-control w-fit"
              aria-describedby={`${id}-destination`}
              disabled={!canStart}
              onClick={() =>
                void writer.start(selected.map(({ title, chapter }) => ({ title, document: chapter.document })))
              }
            >
              {copy.submit}
            </Button>
          ) : null}
        </section>
      ) : null}
      {writing || state.kind === 'failed' || state.kind === 'more' ? (
        <p role="status">{copy.progress(state.completed, state.total)}</p>
      ) : null}
      {state.kind === 'more' ? (
        <div className="studio-stack">
          <p role="status" id={`${id}-outline`}>
            {m.arc_import_outline_more({}, { locale })}
          </p>
          <Button
            className="ui-control"
            variant="outline"
            aria-describedby={`${id}-outline`}
            onClick={() => void writer.continueAtCurrentHead()}
          >
            {m.studio_book_history_outline_next({}, { locale })}
          </Button>
        </div>
      ) : null}
      {state.kind === 'failed' ? (
        <div className="studio-stack">
          <p role="alert">
            {state.error.kind === 'uncertain'
              ? copy.uncertain
              : state.error.kind === 'stale'
                ? copy.stale
                : state.error.kind === 'unavailable'
                  ? copy.unavailable
                  : copy.rejected}
          </p>
          {state.recovery === 'retry' ? (
            <Button className="ui-control" variant="outline" onClick={() => void writer.retry()}>
              {copy.retry}
            </Button>
          ) : null}
          {state.recovery === 'refresh' ? (
            <Button className="ui-control" variant="outline" onClick={() => void writer.continueAtCurrentHead()}>
              {copy.resume}
            </Button>
          ) : null}
        </div>
      ) : null}
      {state.kind === 'ready' ? (
        <p role="status">
          {copy.complete(state.completed, state.total)}{' '}
          <a className="studio-skip" href={returnHref}>
            {copy.review}
          </a>
        </p>
      ) : null}
    </>
  );
}

function ImportNotices({ notices, locale }: { locale: Locale; notices: readonly HostedImportNotice[] }) {
  if (!notices.length) return null;
  return (
    <ul className="list-disc pl-5">
      {notices.map((notice) => (
        <li key={JSON.stringify(notice)}>
          {hostedImportCopy[locale][notice.kind]} <span className="break-all">{notice.value}</span>
        </li>
      ))}
    </ul>
  );
}
