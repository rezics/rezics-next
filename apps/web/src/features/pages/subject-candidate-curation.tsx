import { subjectVisitReturn } from './subject-visit-navigation';
import { m } from '../../paraglide/messages.js';
import { candidateSession, useCatalogueLifetime } from '../../subject/candidate-lifetime';
import { useLocation } from '@tanstack/react-router';
import { useQueryClient } from '@tanstack/react-query';
import { Button, buttonVariants } from '@rezics/ui/shadcn/button';
import { csrfHeaders } from '../../session/browser-state';
import { confirmSubjectCandidate, readSubjectCandidates } from './curate-actions';
import { changeOwnContribution, rereadOwnContribution } from '../catalogue/contribution-lifecycle-actions';
import { editorRequest } from '../catalogue/editor-request';
import { CandidateReview } from '../../subject/candidate-review';
import { sessionQuery, useSession } from '../../session/query';
import { websiteSignInHref } from '../../session/return-target';
import { useSubjectReviewArrival } from './subject-review-arrival';

type SubjectAddress = { id: string; locale: string };
type Arrival = ReturnType<typeof useSubjectReviewArrival>;

function ReviewSessionRetry({ locale, arrival }: { locale: string; arrival: NonNullable<Arrival> }) {
  const client = useQueryClient();
  const lifetime = useCatalogueLifetime('subject-review-session');
  const o = { locale: locale as never };
  return (
    <>
      <p role="status">{m.shell_account_unavailable({}, o)}</p>
      <Button
        ref={arrival.setControl}
        variant="outline"
        className="max-md:min-h-11 pointer-coarse:min-h-11"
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
function SubjectCandidateCurationLive({ id, locale, arrival }: SubjectAddress & { arrival: Arrival }) {
  const { state } = useSession();
  const location = useLocation();
  const params = new URLSearchParams(location.searchStr);
  const field = params.get('candidateField') ?? undefined;
  const statement = params.get('sourceStatement');
  const sourceReturn = subjectVisitReturn(params.get('via'), locale);
  const correction =
    sourceReturn?.endsWith('/sources#subject-sources-heading') &&
    statement &&
    /^[0-9a-f-]{36}$/i.test(statement) &&
    field
      ? `${location.pathname.replace(/\/details$/, '/edit')}?${new URLSearchParams({ property: field, statement, returnTo: 'sources' })}`
      : undefined;
  const initialProperty = field && field.length <= 256 ? field : undefined;
  if (state !== 'signed-in') {
    if (!arrival || state === 'unknown') return null;
    const o = { locale: locale as never };
    return (
      <section className="min-w-0 space-y-3 wrap-anywhere" aria-label={m.candidate_title({}, o)}>
        <h2 className="text-xl font-semibold">{m.candidate_title({}, o)}</h2>
        {state === 'signed-out' ? (
          <a
            ref={arrival.setControl}
            className={buttonVariants({
              variant: 'outline',
              className: 'h-auto min-h-9 max-w-full whitespace-normal max-md:min-h-11 pointer-coarse:min-h-11',
            })}
            href={websiteSignInHref(arrival.href)}
          >
            {m.rwreviewanchor_sign_in({}, o)}
          </a>
        ) : (
          <ReviewSessionRetry locale={locale} arrival={arrival} />
        )}
      </section>
    );
  }
  return (
    <div className="space-y-4">
      {correction && (
        <a className="inline-flex items-center underline" href={correction}>
          {m.correction_title()}
        </a>
      )}
      <CandidateReview
        key={`${id}:${locale}:${initialProperty ?? ''}`}
        entryRef={arrival?.setControl}
        initialProperty={initialProperty}
        {...(sourceReturn ? { returnHref: sourceReturn, returnLabel: m.subject_sources() } : {})}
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
        lifecycle={{
          change: (command, work) =>
            changeOwnContribution({ data: editorRequest(command, work), headers: csrfHeaders() }),
          read: (address, work) =>
            rereadOwnContribution({ data: editorRequest(address, work), headers: csrfHeaders() }),
        }}
      />
    </div>
  );
}

const SessionCuration = candidateSession(SubjectCandidateCurationLive);

export function SubjectCandidateCuration({ id, locale }: SubjectAddress) {
  const arrival = useSubjectReviewArrival(id, locale);
  return <SessionCuration id={id} locale={locale} arrival={arrival} />;
}
