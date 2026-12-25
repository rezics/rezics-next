import { subjectVisitReturn } from './subject-visit-navigation';
import { m } from '../../paraglide/messages.js';
import { candidateSession, useCatalogueLifetime } from '../../subject/candidate-lifetime';
import { useQueryClient } from '@tanstack/react-query';
import { Button } from '@rezics/ui/shadcn/button';
import { csrfHeaders } from '../../session/browser-state';
import { confirmSubjectCandidate, readSubjectCandidates } from './curate-actions';
import { changeOwnContribution, rereadOwnContribution } from '../catalogue/contribution-lifecycle-actions';
import { editorRequest } from '../catalogue/editor-request';
import { CandidateReview, CandidateReviewEntry, CandidateReviewPanel } from '../../subject/candidate-review';
import { sessionQuery, useSession } from '../../session/query';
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
function SubjectCandidateCurationLive({ id, locale, arrival }: SubjectAddress & { arrival: Arrival }) {
  const { state } = useSession();
  if (!arrival || state === 'unknown') return null;
  const location = new URL(arrival.href, 'https://rezics.invalid');
  const params = location.searchParams;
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
          lifecycle={{
            change: (command, work) =>
              changeOwnContribution({ data: editorRequest(command, work), headers: csrfHeaders() }),
            read: (address, work) =>
              rereadOwnContribution({ data: editorRequest(address, work), headers: csrfHeaders() }),
          }}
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
  const arrival = useSubjectReviewArrival(id, locale);
  return <SessionCuration id={id} locale={locale} arrival={arrival} />;
}
