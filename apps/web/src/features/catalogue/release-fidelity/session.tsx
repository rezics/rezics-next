import { CorrectionSubject, type CorrectionSubjectIdentity } from '../correction-subject';
import { SpecialistSignIn } from '../specialist-profile';
import { specialistPage, specialistLink } from '../specialist-layout';
import { candidateSession } from '../../../subject/candidate-lifetime';
import { editorRequest } from '../editor-request';
import { useCatalogueLifetime } from '../../../subject/candidate-lifetime';
import type { ReactNode } from 'react';
import { useSession } from '../../../session/query';
import { csrfHeaders } from '../../../session/browser-state';
import { m } from '../../../paraglide/messages.js';
import { candidateContext } from '../../../subject/candidates';
import { useCatalogueTargetSearch } from '../relation-editor-search';
import { readSubjectRelationEditor, proposeSubjectRelation, confirmSubjectRelation } from '../relation-editor-actions';
import { readCorrection } from '../statement-editor-actions';
import { submitFactCorrection } from '../subject-facts-actions';
import { readSubjectCandidates, confirmSubjectCandidate } from '../../pages/subject-candidate-actions';
import { readSubjectReleaseFidelity } from './actions';
import { ReleaseFidelityPage } from './view';

export const ReleaseFidelitySession = candidateSession(ReleaseFidelitySessionLive);

function ReleaseFidelitySessionLive({
  id,
  identity,
  locale,
  context,
  realm,
  initialReview,
  returnTo,
  acquisition,
}: {
  id: string;
  identity?: CorrectionSubjectIdentity | undefined;
  locale: string;
  context?: string | undefined;
  realm?: string | undefined;
  returnTo?: string | undefined;
  acquisition?: ReactNode;
  initialReview?: { property: string; candidate: string } | undefined;
}) {
  const editorWork = useCatalogueLifetime('transport');
  const { state } = useSession();
  const search = useCatalogueTargetSearch(locale);
  const selectedContext = context ?? candidateContext;
  if (realm || !/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(selectedContext))
    return <p role="status">{m.relation_context({}, { locale: locale as never })}</p>;
  if (state !== 'signed-in') {
    const o = { locale: locale as never };
    return (
      <article className={specialistPage}>
        {identity && identity.id === id ? (
          <CorrectionSubject heading="h1" identity={{ ...identity, type: m.release_fidelity_title({}, o) }} />
        ) : (
          <h1 className="text-xl font-semibold">{m.release_fidelity_title({}, o)}</h1>
        )}
        {acquisition}
        {state === 'signed-out' ? (
          <SpecialistSignIn
            locale={locale}
            label={initialReview ? m.candidate_entry({}, o) : m.release_fidelity_current_edit({}, o)}
          />
        ) : (
          <p role="status">{state === 'unavailable' ? m.candidate_unavailable({}, o) : m.candidate_loading({}, o)}</p>
        )}
        {returnTo && (
          <a className={specialistLink} href={returnTo}>
            {m.release_fidelity_return({}, o)}
          </a>
        )}
      </article>
    );
  }
  return (
    <ReleaseFidelityPage
      id={id}
      context={selectedContext}
      locale={locale}
      search={search}
      initialReview={initialReview}
      returnTo={returnTo}
      acquisition={acquisition}
      transport={{
        read: (stream, cursor, detail, session, returning) =>
          readSubjectReleaseFidelity({
            data: editorRequest(
              { id, context: selectedContext, stream, cursor, detail, session, returning },
              editorWork,
            ),
            headers: csrfHeaders(),
          }),
        facts: {
          read: () => readCorrection({ data: editorRequest({ id }, editorWork), headers: csrfHeaders() }),
          propose: (data) => submitFactCorrection({ data: editorRequest(data, editorWork), headers: csrfHeaders() }),
        },
        relation: (holder, relationContext = selectedContext) => ({
          read: (slot, cursor, session) =>
            readSubjectRelationEditor({
              data: editorRequest({ id: holder, context: relationContext, slot, cursor, session }, editorWork),
              headers: csrfHeaders(),
            }),
          propose: (data) => proposeSubjectRelation({ data: editorRequest(data, editorWork), headers: csrfHeaders() }),
          confirm: (data) => confirmSubjectRelation({ data: editorRequest(data, editorWork), headers: csrfHeaders() }),
        }),
        review: (_property, initialSession) => ({
          read: async (property, cursor, session = initialSession, work) => {
            if (!work?.live()) return { ok: false, reason: 'denied' };
            return readSubjectCandidates({
              data: { expectedReader: work.reader, id, property, cursor, session },
              headers: csrfHeaders(),
            });
          },
          confirm: async (command, work) => {
            if (!work?.live()) return { ok: false, reason: 'denied' };
            return confirmSubjectCandidate({ data: command, headers: csrfHeaders() });
          },
        }),
      }}
    />
  );
}
