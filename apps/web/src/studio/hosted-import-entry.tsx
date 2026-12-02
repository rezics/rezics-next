import { DocumentBody } from '@rezics/editor/reader';
import { hasDocumentContent } from '@rezics/document';
import { NativeCheckbox } from '@rezics/ui/native-checkbox';
import { Button } from '@rezics/ui/shadcn/button';
import { Input } from '@rezics/ui/shadcn/input';
import { useEffect, useId, useRef, useState, useSyncExternalStore, type FormEvent } from 'react';
import { localizeHref, type Locale } from '../paraglide/runtime.js';
import { AuthoringDepartureBoundary, useAuthoringDeparture } from '../threads/authoring-departure';
import type { HistoricalReaderSource } from '../threads/historical-reader-provenance';
import { readStudioAuthoringAdmission } from './authoring-admission';
import type { HostedOwnedBook } from './hosted-contract';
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

const heading = 'Import Book chapters';
type Props = {
  owner: HostedOwnedBook;
  source: HistoricalReaderSource | null;
  accountId: string | null | undefined;
  csrfToken: string | null;
  locale: Locale;
};
type ChapterRow = { id: number; chapter: HostedImportChapter; title: string; include: boolean; hasBody: boolean };
type Review = { proposal: HostedImportPreview; rows: ChapterRow[] };

const errors = {
  unsupported: 'Choose one EPUB or one or more Markdown chapter files.',
  invalid: 'The selected files could not be read as chapters.',
  limit: 'The selected files exceed the chapter or document size limits.',
};
const noticeLabels = {
  media: 'Media omitted from the draft',
  language: 'Language needs review',
  link: 'Link needs review',
  markup: 'Formatting needs review',
};

export function HostedBookImportLink({ owner, locale }: Pick<Props, 'owner' | 'locale'>) {
  const privateBook = owner.item.postVisibility === 'draft';
  const admission = useStudioAuthoringAdmission(privateBook ? owner.viewer.accountId : null, 'studio_book_import');
  if (admission !== 'available') return null;
  return (
    <a
      className="studio-skip"
      href={localizeHref(hostedOwnerBookHref(owner.item, owner.viewer) + '&import=1', { locale })}
    >
      {heading}
    </a>
  );
}

export function HostedBookImportEntry({ accountId, owner, source, csrfToken, locale }: Props) {
  const privateBook = owner.item.postVisibility === 'draft' && accountId === owner.viewer.accountId;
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
      <h1>{heading}</h1>
      <p>{owner.item.title}</p>
      <a className="studio-skip" href={returnHref}>
        Return to the Book draft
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
        <p role="status">
          {privateBook && admit === 'unknown' ? 'Checking import access…' : 'Chapter import is unavailable.'}
        </p>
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
    const next = new HostedImportVisit({ owner, csrfToken, isCurrent, transport: hostedImportTransport });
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
  }, [owner, source, csrfToken, origin]);

  async function inspect(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (visit.current?.snapshot().kind !== 'idle' || !isCurrent()) return;
    const field = event.currentTarget.elements.namedItem('chapter-files');
    if (!(field instanceof HTMLInputElement) || !field.files?.length) return;
    if (field.files.length > hostedImportLimits.chapters) return setError(errors.limit);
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
      if (admission !== 'available') return setError('Chapter import is unavailable.');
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
        setError(reason instanceof HostedImportError ? errors[reason.code] : errors.invalid);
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
  const state = useSyncExternalStore(writer.subscribe, writer.snapshot, writer.snapshot);
  const writing = state.kind === 'preparing' || state.kind === 'creating' || state.kind === 'placing';
  const recovery = state.kind === 'failed' && state.recovery !== 'none';
  const denied = state.kind === 'failed' && state.error.kind === 'denied';
  const editable = state.kind === 'idle';
  const selected = review?.rows.filter(({ include }) => include) ?? [];
  const visible = review?.rows.find((row) => row.id === active);
  const canStart =
    selected.length > 0 && selected.every(({ title }) => title.trim() && [...title.trim()].length <= 256);
  useAuthoringDeparture(Boolean(review && editable), writing || recovery, id);
  return (
    <>
      <form className="studio-stack" onSubmit={(event) => void inspect(event)}>
        <label htmlFor={id}>EPUB or chapter Markdown files</label>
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
        <Button type="submit" className="w-fit" variant="outline" disabled={!editable || loading}>
          {loading ? 'Reading files…' : 'Preview chapters'}
        </Button>
      </form>
      {error ? <p role="alert">{error}</p> : null}
      {review && state.kind !== 'ended' && !denied ? (
        <section className="studio-stack">
          <h2>{review.proposal.title ?? 'Chapter mapping'}</h2>
          {review.proposal.language ? <p>{`Detected Book language ${review.proposal.language}`}</p> : null}
          <ImportNotices notices={review.proposal.notices} />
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
                <label htmlFor={`${id}-title-${row.id}`}>Chapter title</label>
                <Input
                  id={`${id}-title-${row.id}`}
                  value={row.title}
                  maxLength={512}
                  disabled={!editable || !row.hasBody}
                  onChange={(event) => updateRow(row.id, { title: event.target.value })}
                />
                {row.chapter.language ? <p>{`Detected chapter language ${row.chapter.language}`}</p> : null}
                {!row.hasBody ? <p>This source has no importable chapter text.</p> : null}
                <ImportNotices notices={row.chapter.notices} />
                <div className="studio-action-row">
                  <Button
                    variant="outline"
                    size="sm"
                    disabled={!editable || index === 0}
                    onClick={() => move(row.id, -1)}
                  >
                    Move earlier
                  </Button>
                  <Button
                    variant="outline"
                    size="sm"
                    disabled={!editable || index === review.rows.length - 1}
                    onClick={() => move(row.id, 1)}
                  >
                    Move later
                  </Button>
                  <Button
                    variant="outline"
                    size="sm"
                    aria-pressed={active === row.id}
                    onClick={() => setActive(row.id)}
                  >
                    Preview this chapter
                  </Button>
                </div>
              </li>
            ))}
          </ol>
          {visible ? (
            <section aria-label="Chapter preview">
              <h3>{visible.title}</h3>
              <DocumentBody document={visible.chapter.document} locale={locale} />
            </section>
          ) : null}
          {editable ? (
            <Button
              className="w-fit"
              disabled={!canStart}
              onClick={() =>
                void writer.start(selected.map(({ title, chapter }) => ({ title, document: chapter.document })))
              }
            >
              Import selected chapters
            </Button>
          ) : null}
          <p className="studio-help">
            Chapters are added to the private Book in the order shown. Review the Book in Studio before publishing.
          </p>
        </section>
      ) : null}
      {writing || state.kind === 'failed' ? (
        <p role="status">{`${state.completed} of ${state.total} chapters added`}</p>
      ) : null}
      {state.kind === 'failed' ? (
        <div className="studio-stack">
          <p role="alert">{state.error.message}</p>
          {state.recovery === 'retry' ? (
            <Button variant="outline" onClick={() => void writer.retry()}>
              Retry import
            </Button>
          ) : null}
          {state.recovery === 'refresh' ? (
            <Button variant="outline" onClick={() => void writer.continueAtCurrentHead()}>
              Continue from current draft
            </Button>
          ) : null}
        </div>
      ) : null}
      {state.kind === 'ready' ? (
        <p role="status">
          {`${state.completed} of ${state.total} chapters added to the private Book. `}
          <a className="studio-skip" href={returnHref}>
            Review the Book draft
          </a>
        </p>
      ) : null}
    </>
  );
}

function ImportNotices({ notices }: { notices: readonly HostedImportNotice[] }) {
  if (!notices.length) return null;
  return (
    <ul className="list-disc pl-5">
      {notices.map((notice) => (
        <li key={JSON.stringify(notice)}>
          {noticeLabels[notice.kind]} <span className="break-all">{notice.value}</span>
        </li>
      ))}
    </ul>
  );
}
