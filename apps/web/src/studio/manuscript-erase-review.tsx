import { useCallback, useEffect, useId, useRef, useState, useSyncExternalStore } from 'react';
import { Button } from '@rezics/ui/shadcn/button';
import { Checkbox } from '@rezics/ui/shadcn/checkbox';
import { Field, FieldLabel } from '@rezics/ui/shadcn/field';
import { m } from '../paraglide/messages.js';
import { getLocale, localizeHref, type Locale } from '../paraglide/runtime.js';
import { useReaderVisit } from '../reader/lifetime';
import { useAuthoringDeparture } from '../threads/authoring-departure';
import type { HistoricalReaderSource } from '../threads/historical-reader-provenance';
import type { HostedOwnedBook } from './hosted-contract';
import { hostedOwnerBookHref } from './hosted-inventory';
import { manuscriptNative } from './manuscript-actions';
import type { ManuscriptView } from './manuscript-contract';
import { manuscriptCopy } from './manuscript-editor-copy';
import { ManuscriptReadOnly } from './manuscript-editor-history';
import { manuscriptReaderCurrent } from './manuscript-editor-visit';
import { eraseManuscriptDocument } from './manuscript-erase-action';
import { workbenchCopy } from './workbench-copy';

type Props = {
  owner: HostedOwnedBook;
  documentId: string;
  revisionId: string;
  source: HistoricalReaderSource;
  csrfToken: string;
  locale: Locale;
};

type Review =
  | { kind: 'reading' }
  | { kind: 'ready'; view: ManuscriptView }
  | { kind: 'failed'; message: string; retryRead?: boolean }
  | { kind: 'sending' }
  | { kind: 'uncertain' }
  | { kind: 'accepted' };

/** An address can request a private review. Only a new confirmation can start the command. */
export function ManuscriptEraseReview(props: Props) {
  const { owner, source, csrfToken, locale, documentId, revisionId } = props;
  const [origin] = useState(() => ({
    owner,
    source,
    csrfToken,
    current: manuscriptReaderCurrent({ source, viewer: owner.viewer, csrfToken, locale }),
  }));
  const scope = JSON.stringify([owner.item.catalogueId, documentId, revisionId, owner.viewer, locale]);
  const visit = useReaderVisit(scope, locale, getLocale);
  const current = useCallback(
    () => origin.source === source && csrfToken === origin.csrfToken && origin.current() && visit.isCurrent(),
    [origin, source, csrfToken, visit],
  );
  const admitted = useSyncExternalStore(source.subscribe, current, () => false);
  if (!admitted || owner.item.threadId !== null)
    return (
      <div className="studio-stack">
        <p role="alert">{m.studio_workspace_ended({}, { locale })}</p>
        <a className="studio-skip" href={localizeHref('/studio?books=1', { locale })}>
          {m.studio_books_reopen({}, { locale })}
        </a>
      </div>
    );
  return <ReviewDocument key={scope} {...props} owner={origin.owner} current={current} />;
}

function ReviewDocument({
  owner: { item, viewer },
  documentId,
  revisionId,
  csrfToken,
  locale,
  current,
}: Props & { current: () => boolean }) {
  const { catalogueId } = item;
  const book = catalogueId === documentId;
  const options = { locale };
  const copy = manuscriptCopy[locale];
  const id = useId();
  const [review, setReview] = useState<Review>({ kind: 'reading' });
  const [request, setRequest] = useState(0);
  const [understood, setUnderstood] = useState(false);
  const write = useRef<AbortController | null>(null);
  const key = useRef<string | null>(null);
  const settled = useRef(false);
  const unresolved = () => current() && key.current !== null;
  const retire = useCallback(() => {
    write.current?.abort();
    key.current = null;
  }, []);
  useAuthoringDeparture(
    unresolved,
    unresolved,
    id,
    retire,
    retire,
    undefined,
    workbenchCopy[locale].departure,
    (location) => JSON.stringify([location.pathname, location.search]),
  );
  useEffect(() => retire, [retire]);
  useEffect(() => {
    if (!current() || key.current || settled.current) return;
    const read = new AbortController();
    const active = () => !read.signal.aborted && current();
    const failure = () => {
      if (active())
        setReview({ kind: 'failed', message: m.studio_workspace_unavailable({}, { locale }), retryRead: true });
    };
    async function open() {
      // A historical selection could still be readable after a newer draft has been saved.
      const result = await manuscriptNative.readDocument(
        { catalogueId, documentId, expectedViewer: viewer, locale },
        read.signal,
      );
      if (!active()) return;
      if (!result.ok) {
        if (result.error.kind === 'unavailable') return failure();
        return setReview({ kind: 'failed', message: result.error.message || m.studio_workspace_ended({}, { locale }) });
      }
      const view = result.value;
      if (
        view.authorId !== viewer.accountId ||
        view.catalogueId !== catalogueId ||
        view.documentId !== documentId ||
        view.revisionId !== revisionId ||
        view.headRevisionId !== revisionId ||
        item.threadId !== null ||
        (book &&
          (item.documentRevisionId !== revisionId || item.title !== view.title || item.visibility !== view.visibility))
      )
        return setReview({ kind: 'failed', message: copy.stale });
      setReview({ kind: 'ready', view });
    }
    void open().catch(failure);
    return () => read.abort();
  }, [request, current, book, catalogueId, documentId, revisionId, item, viewer, locale, copy]);

  async function send() {
    if (!current() || write.current || settled.current) return;
    if (review.kind === 'ready' && understood && !key.current) key.current = crypto.randomUUID();
    else if (review.kind !== 'uncertain' || !key.current) return;
    const request = new AbortController();
    write.current = request;
    setReview({ kind: 'sending' });
    try {
      const result = await eraseManuscriptDocument(
        {
          expectedViewer: viewer,
          catalogueId,
          documentId,
          expectedRevisionId: revisionId,
          idempotencyKey: key.current,
          locale,
        },
        request.signal,
        csrfToken,
      );
      if (request.signal.aborted || !current()) return;
      if (
        !result.ok &&
        (result.error.kind === 'uncertain' || (result.error.kind === 'unavailable' && review.kind === 'uncertain'))
      ) {
        setReview({ kind: 'uncertain' });
        return;
      }
      settled.current = true;
      key.current = null;
      setReview(
        result.ok
          ? { kind: 'accepted' }
          : {
              kind: 'failed',
              message:
                result.error.kind === 'stale' ? copy.stale : result.error.message || m.studio_workspace_ended({}, options),
            },
      );
    } catch {
      if (!request.signal.aborted && current()) setReview({ kind: 'uncertain' });
    } finally {
      if (write.current === request) write.current = null;
    }
  }

  const ready = review.kind === 'ready';
  return (
    <section className="studio-stack mx-auto w-full max-w-3xl wrap-anywhere" aria-labelledby={id}>
      <h1 id={id}>{book ? m.arc_erase_book_review({}, options) : m.arc_erase_chapter_review({}, options)}</h1>
      {review.kind === 'reading' ? <p role="status">{m.studio_workspace_reading_version({}, options)}</p> : null}
      {review.kind === 'accepted' ? <p role="status">{m.arc_erase_accepted({}, options)}</p> : null}
      {review.kind === 'failed' ? (
        <div role="alert" className="studio-stack">
          <p>{review.message}</p>
          {review.retryRead ? (
            <Button
              className="ui-control"
              type="button"
              variant="outline"
              onClick={() => {
                setReview({ kind: 'reading' });
                setRequest((previous) => previous + 1);
              }}
            >
              {m.studio_workspace_retry({}, options)}
            </Button>
          ) : null}
        </div>
      ) : null}
      {review.kind === 'ready' ? (
        <>
          <p className="font-medium">
            {copy.title} · <bdi>{item.title}</bdi>
          </p>
          <p>{book ? m.arc_erase_book_effect({}, options) : m.arc_erase_chapter_effect({}, options)}</p>
          <ManuscriptReadOnly binding={{ viewer, locale }} view={review.view} current={current} />
          <Field orientation="horizontal">
            <FieldLabel htmlFor={id + '-ack'}>
              <Checkbox id={id + '-ack'} checked={understood} onCheckedChange={setUnderstood} />
              <span>{m.arc_erase_acknowledge({}, options)}</span>
            </FieldLabel>
          </Field>
        </>
      ) : null}
      {review.kind === 'sending' ? <p role="status">{m.own_drafts_erase_sending({}, options)}</p> : null}
      {review.kind === 'uncertain' ? (
        <div className="studio-stack">
          <p role="alert">{m.studio_result_unknown({}, options)}</p>
          <Button className="ui-control" type="button" variant="destructive" onClick={() => void send()}>
            {m.author_erasure_retry({}, options)}
          </Button>
        </div>
      ) : null}
      {review.kind !== 'sending' && review.kind !== 'uncertain' ? (
        <div className="studio-action-row">
          {ready ? (
            <>
              <a className="studio-skip" href={localizeHref(hostedOwnerBookHref(item, viewer), options)}>
                {m.action_cancel({}, options)}
              </a>
              <Button
                type="button"
                variant="destructive"
                className="ui-control"
                disabled={!understood}
                onClick={() => void send()}
              >
                {book ? m.arc_erase_book_confirm({}, options) : m.arc_erase_chapter_confirm({}, options)}
              </Button>
            </>
          ) : (
            <a className="studio-skip" href={localizeHref('/studio?books=1', options)}>
              {m.studio_books_reopen({}, options)}
            </a>
          )}
        </div>
      ) : null}
    </section>
  );
}
