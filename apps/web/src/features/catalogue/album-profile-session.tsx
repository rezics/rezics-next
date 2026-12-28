import { editorRequest } from './editor-request';
import { useCatalogueLifetime } from '../../subject/candidate-lifetime';
import { candidateSession } from '../../subject/candidate-lifetime';
import { useMemo } from 'react';
import { useLocation, useRouter } from '@tanstack/react-router';
import { useSession } from '../../session/query';
import { csrfHeaders } from '../../session/browser-state';
import { readCatalogueCreateEligibility, readCreatedCatalogueSubject } from './create-subject-actions';
import { createCatalogueAlbum, loadAlbumProfile } from './album-profile-actions';
import { AlbumProfile, type AlbumEditors } from './album-profile-view';
import { useCatalogueTargetSearch } from './relation-editor-search';
import { readSubjectRelationEditor, proposeSubjectRelation, confirmSubjectRelation } from './relation-editor-actions';
import {
  readPublicCorrection,
  readCorrection,
  readCorrectionReview,
  confirmCorrection,
} from './statement-editor-actions';
import { submitFactCorrection } from './subject-facts-actions';
import type { AlbumTransport } from './album-profile';

function AlbumProfileSessionLive({
  id,
  locale,
  currentVisit = false,
}: {
  id?: string;
  locale: string;
  /** A named Global transition obtains current correction reading and advice on mount. */
  currentVisit?: boolean;
}) {
  const editorWork = useCatalogueLifetime('transport');
  const { state } = useSession();
  const router = useRouter();
  const address = useLocation({ select: (location) => location.publicHref });
  const search = useCatalogueTargetSearch(locale);
  const transport = useMemo<AlbumTransport>(
    () => ({
      load: async () => {
        if (!id || !currentVisit) return loadAlbumProfile({ data: id });
        const correction =
          state === 'signed-out'
            ? await readPublicCorrection({ data: { id } })
            : await readCorrection({
                data: editorRequest({ id }, editorWork),
                headers: csrfHeaders(),
              });
        return correction.ok
          ? { ok: true, release: correction.release, public: correction.public, correction }
          : correction;
      },
      create: (data) => createCatalogueAlbum({ data: editorRequest(data, editorWork), headers: csrfHeaders() }),
      read: (data: string) => readCreatedCatalogueSubject({ data }),
      eligibility: () => readCatalogueCreateEligibility(),
    }),
    [id, currentVisit, editorWork, state],
  );
  const editors = useMemo<AlbumEditors | undefined>(
    () =>
      id
        ? {
            facts: {
              read: () =>
                state === 'signed-out'
                  ? readPublicCorrection({ data: { id } })
                  : readCorrection({ data: editorRequest({ id }, editorWork), headers: csrfHeaders() }),
              propose: (data) =>
                submitFactCorrection({ data: editorRequest(data, editorWork), headers: csrfHeaders() }),
            },
            review: (property, initialSession) => {
              return {
                read: async (_property, cursor, session = initialSession, work) => {
                  if (!work?.live()) return { ok: false, reason: 'denied' };
                  const result = await readCorrectionReview({
                    data: { expectedReader: work.reader, id, property, cursor, session },
                    headers: csrfHeaders(),
                  });
                  return result;
                },
                confirm: async (command, work) => {
                  if (!work?.live()) return { ok: false, reason: 'denied' };
                  const result = await confirmCorrection({
                    data: command,
                    headers: csrfHeaders(),
                  });
                  return result;
                },
              };
            },
            relations: {
              read: (slot, cursor, session) =>
                readSubjectRelationEditor({
                  data: editorRequest({ id, slot, cursor, session }, editorWork),
                  headers: csrfHeaders(),
                }),
              propose: (data) =>
                proposeSubjectRelation({ data: editorRequest(data, editorWork), headers: csrfHeaders() }),
              confirm: (data) =>
                confirmSubjectRelation({ data: editorRequest(data, editorWork), headers: csrfHeaders() }),
            },
            onSelected: () => router.invalidate(),
          }
        : undefined,
    [id, router, editorWork, state],
  );
  return (
    <AlbumProfile
      address={address}
      {...(id ? { id } : {})}
      locale={locale}
      session={state}
      transport={transport}
      search={search}
      {...(editors ? { editors } : {})}
    />
  );
}

export const AlbumProfileSession = candidateSession(AlbumProfileSessionLive);
