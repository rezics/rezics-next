import { HostedPublicationPointLink } from './hosted-publication-point-link';
import { RevisionReference } from './version-reference';
import { ResourceIdentifier } from '../resource-identifier';
import { useEffect, useId, useRef, useState, useSyncExternalStore, type ReactNode } from 'react';
import { Button } from '@rezics/ui/shadcn/button';
import { Checkbox } from '@rezics/ui/shadcn/checkbox';
import { m } from '../paraglide/messages.js';
import { getLocale, type Locale } from '../paraglide/runtime.js';
import { useReaderVisit } from '../reader/lifetime';
import { AuthoringDepartureBoundary, useAuthoringDeparture } from '../threads/authoring-departure';
import type { HistoricalReaderSource } from '../threads/historical-reader-provenance';
import { hostedOpeningRevisionId, hostedOpeningVisibility, type HostedOwnedBook } from './hosted-contract';
import {
  currentReleaseExtent,
  reviewWithdrawal,
  withdrawRelease,
  type WithdrawalIntent,
  type WithdrawalReview,
} from './hosted-withdrawal';
import { manuscriptReaderCurrent } from './manuscript-editor-visit';
import { SupersededRelease, WithdrawalBook, WithdrawalDetails, withdrawalConfirmation } from './publication';
import { workbenchCopy } from './workbench-copy';

type Props = {
  owner: HostedOwnedBook;
  bookHref: string;
  source: HistoricalReaderSource;
  csrfToken: string;
  locale: Locale;
  children: ReactNode;
};

type Phase =
  | 'checking'
  | 'nonempty'
  | 'empty'
  | 'reviewing'
  | 'sending'
  | 'uncertain'
  | 'unavailable'
  | 'denied'
  | 'stale'
  | 'expired'
  | { review: WithdrawalReview }
  | { replacedPublicationId: string }
  | { revisionId: string };

/** Only mounted when the complete-tree workspace is unavailable. */
export function HostedWithdrawalEntry(props: Props) {
  const { owner, source, locale } = props;
  const { item, viewer } = owner;
  if (!item.publicationId || hostedOpeningVisibility(item) !== 'published') return props.children;
  const scope = JSON.stringify([
    viewer,
    item.catalogueId,
    hostedOpeningRevisionId(item),
    item.headRevisionId,
    item.publicationId,
    source.id,
    locale,
  ]);
  return (
    <AuthoringDepartureBoundary key={scope} sessionBound={false} navigationMessages={workbenchCopy[locale].departure}>
      <Withdrawal {...props} scope={scope} publicationId={item.publicationId} />
    </AuthoringDepartureBoundary>
  );
}

function Withdrawal({
  owner,
  bookHref,
  source,
  csrfToken,
  locale,
  scope,
  publicationId,
  children,
}: Props & { scope: string; publicationId: string }) {
  const options = { locale };
  const id = useId();
  const visit = useReaderVisit(scope, locale, getLocale);
  const [origin] = useState(() => ({
    source,
    csrfToken,
    current: manuscriptReaderCurrent({ source, viewer: owner.viewer, csrfToken, locale }),
  }));
  const current = () =>
    origin.source === source && origin.csrfToken === csrfToken && origin.current() && visit.isCurrent();
  const active = useSyncExternalStore(source.subscribe, current, () => false);
  const [phase, setPhase] = useState<Phase>('checking');
  const [confirmed, setConfirmed] = useState(false);
  const pending = useRef<WithdrawalIntent | null>(null);
  const request = useRef<AbortController | null>(null);
  const unresolved = () => pending.current !== null && current();
  const retire = () => {
    request.current?.abort();
    pending.current = null;
  };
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
  const catalogueId = owner.item.catalogueId;
  useEffect(() => {
    if (!active) return;
    const read = new AbortController();
    void currentReleaseExtent(catalogueId, publicationId, read.signal).then((result) => {
      if (!read.signal.aborted && current()) setPhase(result);
    });
    return () => {
      read.abort();
      retire();
    };
  }, [active, catalogueId, publicationId]);

  const review = typeof phase === 'object' && 'review' in phase ? phase.review : null;
  useEffect(() => {
    if (!review) return;
    const timer = window.setTimeout(() => {
      if (!pending.current) setPhase('expired');
    }, Math.max(0, review.expiresAt - Date.now()));
    return () => window.clearTimeout(timer);
  }, [review]);

  async function prepare() {
    if (!current() || request.current || pending.current || (phase !== 'nonempty' && phase !== 'expired')) return;
    const read = new AbortController();
    request.current = read;
    setConfirmed(false);
    setPhase('reviewing');
    try {
      const result = await reviewWithdrawal(owner, read.signal);
      if (!read.signal.aborted && current()) setPhase(typeof result === 'string' ? result : { review: result });
    } finally {
      if (request.current === read) request.current = null;
    }
  }

  async function submit() {
    if (!current() || request.current) return;
    if (review && confirmed && !pending.current) {
      if (Date.now() >= review.expiresAt) return setPhase('expired');
      pending.current = { review, idempotencyKey: crypto.randomUUID(), csrfToken, locale };
    } else if (phase !== 'uncertain' || !pending.current) return;
    const write = new AbortController();
    request.current = write;
    setPhase('sending');
    try {
      const result = await withdrawRelease(pending.current, write.signal);
      if (write.signal.aborted || !current()) return;
      if (result !== 'uncertain') pending.current = null;
      setPhase(result);
    } catch {
      if (!write.signal.aborted && current()) setPhase('uncertain');
    } finally {
      if (request.current === write) request.current = null;
    }
  }

  if (!active || phase === 'denied') return <p role="alert">{m.studio_workspace_ended({}, options)}</p>;
  if (typeof phase === 'object' && 'replacedPublicationId' in phase)
    return (
      <SupersededRelease owner={owner} revision={phase.replacedPublicationId} locale={locale} bookHref={bookHref} />
    );
  return (
    <>
      {owner.item.threadId === null && (phase === 'nonempty' || phase === 'expired') ? (
        <HostedPublicationPointLink owner={owner} locale={locale} />
      ) : null}
      {!review && phase !== 'sending' && phase !== 'uncertain' ? children : null}
      {phase === 'nonempty' || phase === 'expired' ? (
        <Button className="ui-control" type="button" variant="outline" onClick={() => void prepare()}>
          {m.studio_withdraw_review({}, options)}
        </Button>
      ) : null}
      {phase === 'expired' ? <p role="alert">{m.studio_release_expired({}, options)}</p> : null}
      {phase === 'stale' ? <p role="alert">{m.studio_book_stale({}, options)}</p> : null}
      {phase === 'unavailable' ? <p role="alert">{m.studio_book_chapter_unavailable({}, options)}</p> : null}
      {phase === 'empty' ? <p role="status">{m.studio_book_history_release_empty({}, options)}</p> : null}
      {phase === 'reviewing' ? <p role="status">{m.studio_withdraw_reviewing({}, options)}</p> : null}
      {review ? (
        <section className="studio-release-review" aria-label={m.studio_withdraw_heading({}, options)}>
          <h2>{m.studio_withdraw_heading({}, options)}</h2>
          {review.opening ? (
            <WithdrawalBook
              opening={review.opening}
              catalogueId={catalogueId}
              revision={review.expectedPublicationId}
              locale={locale}
            />
          ) : (
            <p className="studio-break">
              {owner.item.title || (
                <ResourceIdentifier value={catalogueId} label={m.studio_book_catalogue({}, options)} locale={locale} />
              )}
            </p>
          )}
          <WithdrawalDetails locale={locale} revision={review.opening ? undefined : review.expectedPublicationId} />
          <p className="studio-break">
            <RevisionReference
              message={m.studio_release_structure_revision}
              value={review.expectedRevisionId}
              locale={options.locale}
            />
          </p>
          <p>{m.studio_release_expires({ expiresAt: new Date(review.expiresAt).toISOString() }, options)}</p>
          <label className="studio-confirm" htmlFor={id}>
            <Checkbox id={id} checked={confirmed} onCheckedChange={(value) => setConfirmed(value)} />
            <span className="min-w-0 wrap-anywhere">{withdrawalConfirmation(review.opening, locale)}</span>
          </label>
          <div className="studio-action-row">
            <Button className="ui-control" type="button" variant="destructive" disabled={!confirmed} onClick={() => void submit()}>
              {m.studio_withdraw_action({}, options)}
            </Button>
            <Button className="ui-control" type="button" variant="outline" onClick={() => setPhase('nonempty')}>
              {m.library_collection_move_cancel_review({}, options)}
            </Button>
          </div>
        </section>
      ) : null}
      {phase === 'sending' ? <p role="status">{m.studio_withdraw_pending({}, options)}</p> : null}
      {phase === 'uncertain' ? (
        <>
          <p className="studio-break">
            <RevisionReference
              message={m.studio_book_history_release_title}
              value={publicationId}
              locale={options.locale}
            />
          </p>
          <p role="alert">{m.studio_workspace_failure_uncertain({}, options)}</p>
          <Button className="ui-control" type="button" onClick={() => void submit()}>
            {m.studio_workspace_retry({}, options)}
          </Button>
        </>
      ) : null}
      {typeof phase === 'object' && 'revisionId' in phase ? (
        <p role="status">
          <RevisionReference message={m.studio_withdraw_receipt} value={phase.revisionId} locale={options.locale} />
        </p>
      ) : null}
    </>
  );
}
