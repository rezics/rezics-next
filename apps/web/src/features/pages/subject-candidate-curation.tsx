import { useCallback, useLayoutEffect, useState } from 'react';
import { m } from '../../paraglide/messages.js';
import { candidateSession, useCatalogueLifetime } from '../../subject/candidate-lifetime';
import { useQueryClient } from '@tanstack/react-query';
import { Button } from '@rezics/ui/shadcn/button';
import { csrfHeaders } from '../../session/browser-state';
import { confirmSubjectCandidate, readSubjectCandidates } from './subject-candidate-actions';
import { ownContribution } from '../catalogue/own-contribution';
import { CandidateReview, CandidateReviewEntry, CandidateReviewPanel } from '../../subject/candidate-review';
import { sessionQuery, useSession } from '../../session/query';
import { useSubjectReviewArrival } from './subject-review-arrival';

type SubjectAddress = { id: string; locale: string };
type Arrival = NonNullable<ReturnType<typeof useSubjectReviewArrival>['arrival']>;

function ReviewSessionRetry({ locale, arrival }: { locale: string; arrival: Arrival }) {
  const client = useQueryClient();
  const lifetime = useCatalogueLifetime('subject-review-session');
  const o = { locale: locale as never };
  return (
    <>
      <p role="status">{m.shell_account_unavailable({}, o)}</p>
      <Button
        ref={arrival.setControl}
        variant="outline"
        className="ui-control"
        onClick={() => {
          if (!lifetime.active() || client.getQueryState(sessionQuery.queryKey)?.fetchStatus === 'fetching') return;
          void client.fetchQuery({ ...sessionQuery, staleTime: 0 }).catch(() => {});
        }}
      >
        {m.catalogue_create_retry({}, o)}
      </Button>
    </>
  );
}

/** The subject's private curation region shares the existing prepared BFF transport. */
function SubjectCandidateCurationLive({
  id,
  locale,
  arrival: requested,
  onContributionPendingChange,
  onClose,
}: SubjectAddress & {
  arrival: Arrival | undefined;
  onContributionPendingChange: (pending: boolean) => void;
  onClose: () => void;
}) {
  const { state } = useSession();
  // Only the session generation that received the original entry can continue it at another anchor.
  const [initial] = useState(requested);
  useLayoutEffect(() => onClose, [onClose]);
  const arrival = requested ?? (state === 'signed-in' ? initial : undefined);
  if (!arrival || state === 'unknown') return null;
  const { initialProperty, sourceReturn, correction } = arrival;
  const source = sourceReturn
    ? { returnHref: sourceReturn, returnLabel: m.subject_sources({}, { locale: locale as never }) }
    : {};
  return (
    <div className="space-y-4">
      {correction && (
        <a className="inline-flex items-center underline" href={correction}>
          {m.correction_title()}
        </a>
      )}
      {state === 'signed-in' ? (
        <CandidateReview
          key={`${id}:${locale}:${initialProperty ?? ''}`}
          entryRef={arrival.setControl}
          initialProperty={initialProperty}
          onClose={onClose}
          onContributionPendingChange={onContributionPendingChange}
          {...source}
          id={id}
          locale={locale}
          transport={{
            read: (property, cursor, session, work) =>
              !work?.live()
                ? Promise.resolve({ ok: false, reason: 'denied' })
                : readSubjectCandidates({
                    data: { id, property, cursor, session, expectedReader: work.reader },
                    headers: csrfHeaders(),
                  }),
            confirm: (data, work) =>
              !work?.live()
                ? Promise.resolve({ ok: false, reason: 'denied' })
                : confirmSubjectCandidate({ data, headers: csrfHeaders() }),
          }}
          lifecycle={ownContribution}
        />
      ) : (
        <CandidateReviewPanel locale={locale} {...source}>
          {state === 'signed-out' ? (
            <CandidateReviewEntry locale={locale} entryRef={arrival.setControl} signInTo={arrival.href} />
          ) : (
            <ReviewSessionRetry locale={locale} arrival={arrival} />
          )}
        </CandidateReviewPanel>
      )}
    </div>
  );
}

const SessionCuration = candidateSession(SubjectCandidateCurationLive);

export function SubjectCandidateCuration({ id, locale }: SubjectAddress) {
  const { address, arrival } = useSubjectReviewArrival(id, locale);
  const [submission, setSubmission] = useState<{ address: string; pending: boolean }>();
  const onClose = useCallback(() => setSubmission(undefined), []);
  const onContributionPendingChange = useCallback(
    (pending: boolean) => {
      setSubmission((current) => (pending ? { address, pending } : current && { ...current, pending }));
    },
    [address],
  );
  // An unresolved contribution can outlive the entry fragment. Keep its result and focus target
  // until Close or re-entry. A settled review still follows ordinary anchors on the next visit.
  const retained = submission && submission.address === address && (submission.pending || !arrival);
  if (submission && !retained) setSubmission(undefined);
  if (!arrival && !retained) return null;
  return (
    <SessionCuration
      key={address}
      id={id}
      locale={locale}
      arrival={arrival}
      onContributionPendingChange={onContributionPendingChange}
      onClose={onClose}
    />
  );
}
