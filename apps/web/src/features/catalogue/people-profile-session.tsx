import { profileAdvice } from './profile-correction';
import { loadProfileCorrectionActions } from './profile-correction-actions';
import { editorRequest } from './editor-request';
import { useCatalogueLifetime } from '../../subject/candidate-lifetime';
import { candidateSession } from '../../subject/candidate-lifetime';
import { useCallback } from 'react';
import { useSession } from '../../session/query';
import { csrfHeaders } from '../../threads/composer';
import { readSubjectCandidates, confirmSubjectCandidate } from '../pages/curate-actions';
import { readCatalogueCreateEligibility, readCreatedCatalogueSubject } from './create-subject-actions';
import { submitFactCorrection } from './subject-facts-actions';
import { RelationEditorSession } from './relation-editor-session';
import { relationTargetSearch } from './relation-editor-search';
import { loadPeopleProfile, createCataloguePeopleProfile } from './people-profile-actions';
import { PeopleProfileEditor } from './people-profile-view';
import type { PeopleAddress } from './people-profile';
import type { PeopleCurrentVisitOrigin } from './people-current-visit';

function PeopleProfileSessionLive({
  id,
  work,
  locale,
  creditHandoffToken,
  origin,
  returnHref,
  returnAfterSignIn,
}: PeopleAddress & {
  locale: string;
  creditHandoffToken?: string;
  address?: string;
  origin?: PeopleCurrentVisitOrigin;
  returnHref?: string;
  returnAfterSignIn?: string;
  context?: string;
  realm?: string;
}) {
  const editorWork = useCatalogueLifetime('transport');
  const { state } = useSession();
  const search = useCallback(
    (text: string, signal: AbortSignal) => relationTargetSearch(text, signal, locale),
    [locale],
  );
  return (
    <PeopleProfileEditor
      {...(id ? { id } : {})}
      {...(work !== undefined ? { work } : {})}
      {...(creditHandoffToken ? { creditHandoffToken } : {})}
      handoffReader={editorWork.reader}
      handoffReaderLive={editorWork.live}
      locale={locale}
      {...(origin ? { currentVisit: origin } : {})}
      {...(returnHref ? { returnHref } : {})}
      {...(returnAfterSignIn ? { returnAfterSignIn } : {})}
      session={state}
      transport={{
        load: async () => {
          const read = await loadPeopleProfile({
            data: { ...(id ? { id } : {}), ...(work !== undefined ? { work } : {}) },
          });
          if (!read.ok || !read.public) return read;
          const advice = await profileAdvice(editorWork, state, id, read.public.subject, (data) =>
            loadProfileCorrectionActions({ data, headers: csrfHeaders() }),
          );
          return { ...read, ...advice };
        },
        eligibility: () => readCatalogueCreateEligibility(),
        create: (data) =>
          createCataloguePeopleProfile({ data: editorRequest(data, editorWork), headers: csrfHeaders() }),
        read: (data) => readCreatedCatalogueSubject({ data }),
      }}
      propose={(data) => submitFactCorrection({ data: editorRequest(data, editorWork), headers: csrfHeaders() })}
      review={(_property, initialSession) => {
        return {
          read: async (property, cursor, session = initialSession, work, slot) => {
            if (!work?.live()) return { ok: false, reason: 'denied' };
            const result = await readSubjectCandidates({
              data: { expectedReader: work.reader, id: id!, property, cursor, session, slot },
              headers: csrfHeaders(),
            });
            return result;
          },
          confirm: async (command, work) => {
            if (!work?.live()) return { ok: false, reason: 'denied' };
            const result = await confirmSubjectCandidate({ data: command, headers: csrfHeaders() });
            return result;
          },
        };
      }}
      search={search}
      relations={id ? <RelationEditorSession id={id} locale={locale} /> : undefined}
      onNavigate={(href) => window.location.assign(href)}
    />
  );
}

export const PeopleProfileSession = candidateSession(PeopleProfileSessionLive);
