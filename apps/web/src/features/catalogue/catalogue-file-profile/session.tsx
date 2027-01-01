import { CorrectionSubject, type CorrectionSubjectIdentity } from '../correction-subject';
import { SpecialistSignIn } from '../specialist-profile';
import { specialistPage, specialistHeading, specialistLink } from '../specialist-layout';
import { ViewHeading } from '../../pages/view-heading';
import { candidateSession } from '../../../subject/candidate-lifetime';
import { editorRequest } from '../editor-request';
import { useCatalogueLifetime } from '../../../subject/candidate-lifetime';
import { useSession } from '../../../session/query';
import { csrfHeaders } from '../../../session/browser-state';
import { m } from '../../../paraglide/messages.js';
import { candidateContext } from '../../../subject/candidates';
import { useCatalogueTargetSearch } from '../relation-editor-search';
import { readSubjectRelationEditor, proposeSubjectRelation, confirmSubjectRelation } from '../relation-editor-actions';
import { readCorrection } from '../statement-editor-actions';
import { submitFactCorrection } from '../subject-facts-actions';
import { readSubjectCandidates, confirmSubjectCandidate } from '../../pages/subject-candidate-actions';
import { readSubjectCatalogueFile } from './actions';
import { CatalogueFileProfilePage } from './view';
import { catalogueFileSourceReturnHref } from '../catalogue-file-reader/navigation';
import { catalogueFileGlobalHref, type CatalogueFileCorrectionOrigin } from './origin';
import { CatalogueFileProfileContextUnavailable } from './context-unavailable';

export const CatalogueFileProfileSession = candidateSession(CatalogueFileProfileSessionLive);

function CatalogueFileProfileSessionLive({
  identity,
  id,
  locale,
  context,
  realm,
  initialReview,
  returnSourceId,
  origin,
  originInvalid,
  restartWithoutOrigin,
  returnHref,
}: {
  id: string;
  identity?: CorrectionSubjectIdentity | undefined;
  locale: string;
  context?: string | undefined;
  realm?: string | undefined;
  initialReview?: { property: string; candidate: string } | undefined;
  returnSourceId?: string | undefined;
  origin?: CatalogueFileCorrectionOrigin | undefined;
  originInvalid?: boolean | undefined;
  restartWithoutOrigin?: boolean | undefined;
  returnHref?: string | undefined;
}) {
  const editorWork = useCatalogueLifetime('transport');
  const { state } = useSession();
  const search = useCatalogueTargetSearch(locale);
  if (realm || (context && context !== candidateContext))
    return (
      <CatalogueFileProfileContextUnavailable
        locale={locale}
        returnHref={returnHref ?? (returnSourceId ? catalogueFileSourceReturnHref(returnSourceId, locale) : undefined)}
        globalHref={catalogueFileGlobalHref(id, locale, returnSourceId, returnHref)}
      />
    );
  if (state !== 'signed-in') {
    const o = { locale: locale as never };
    const back = returnHref ?? (returnSourceId ? catalogueFileSourceReturnHref(returnSourceId, locale) : undefined);
    return (
      <section className={specialistPage}>
        <ViewHeading label={m.catalogue_file_title({}, o)} headingClassName={specialistHeading} />
        {identity && identity.id === id && <CorrectionSubject identity={identity} heading="h2" />}
        {state === 'signed-out' ? (
          <p className="max-w-prose text-sm text-muted-foreground">{m.catalogue_file_disclaimer({}, o)}</p>
        ) : (
          <p role="status">{state === 'unavailable' ? m.candidate_unavailable({}, o) : m.candidate_loading({}, o)}</p>
        )}
        <div className="flex min-w-0 flex-wrap items-center gap-4">
          {state === 'signed-out' && (
            <SpecialistSignIn
              locale={locale}
              label={initialReview ? m.candidate_entry({}, o) : m.release_fidelity_current_edit({}, o)}
            />
          )}
          {back && (
            <a href={back} className={specialistLink}>
              {m.catalogue_file_reader_return({}, o)}
            </a>
          )}
        </div>
      </section>
    );
  }
  return (
    <CatalogueFileProfilePage
      id={id}
      locale={locale}
      search={search}
      initialReview={initialReview}
      returnSourceId={returnSourceId}
      returnHref={returnHref}
      origin={origin}
      originInvalid={originInvalid}
      restartWithoutOrigin={restartWithoutOrigin}
      transport={{
        read: (stream, cursor, detail, session) =>
          readSubjectCatalogueFile({
            data: editorRequest({ id, stream, cursor, detail, session }, editorWork),
            headers: csrfHeaders(),
          }),
        facts: {
          read: () => readCorrection({ data: editorRequest({ id }, editorWork), headers: csrfHeaders() }),
          propose: (data) => submitFactCorrection({ data: editorRequest(data, editorWork), headers: csrfHeaders() }),
        },
        relation: (holder) => ({
          read: (slot, cursor, session) =>
            readSubjectRelationEditor({
              data: editorRequest({ id: holder, slot, cursor, session }, editorWork),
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
