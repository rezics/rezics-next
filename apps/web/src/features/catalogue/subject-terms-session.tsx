import { useQuery } from '@tanstack/react-query';
import { useMemo } from 'react';
import { Link } from '@tanstack/react-router';
import { candidateSession, useCatalogueLifetime } from '../../subject/candidate-lifetime';
import { useSession } from '../../session/query';
import type { TermsCommand, TermsTransport } from './subject-terms';
import { subjectChangesReturnForCorrection } from './subject-changes-navigation';
import { SubjectTermsPage } from './subject-terms-page';
import { loadCatalogueTerms, readCatalogueTermsAuthority, saveCatalogueTerms } from './subject-terms-actions';
import { readCreateDefinitions } from './create-subject-actions';
import { editorRequest } from './editor-request';
import { NamesTermsReturn } from './work-names/navigation';
import { fileDescriptionEntry, termsLanguageFromHash, type FileDescriptionEntry } from './subject-terms-link';
import { SubjectTermsPublicVisitNotice } from './subject-terms-entry';
import { parseTermsPublicVisit, termsPublicVisitUnsupported } from './terms-public-visit';
import { m } from '../../paraglide/messages.js';

export const SubjectTermsSession = candidateSession(function SubjectTermsSession({
  id,
  locale,
  returnToChanges,
  signInSearch,
  returnLanguage,
  fileDescription,
  via,
}: {
  id: string;
  locale: string;
  returnToChanges?: boolean;
  signInSearch?: string;
  returnLanguage?: string | undefined;
  fileDescription?: FileDescriptionEntry | undefined;
  via?: string | undefined;
}) {
  const work = useCatalogueLifetime(JSON.stringify([id, locale, signInSearch, returnToChanges, via]));
  const { state, csrfToken, subject: reader } = useSession();
  const returnHref =
    returnToChanges && state === 'signed-in' && reader
      ? subjectChangesReturnForCorrection({ kind: 'terms', subject: id }, reader, locale)?.href
      : undefined;
  const definitions = useQuery({
    queryKey: ['catalogue-create', 'definitions', locale],
    queryFn: () => readCreateDefinitions({ data: false }),
    retry: false,
  });
  const typeLabels = definitions.data?.ok
    ? Object.fromEntries(definitions.data.types.map((type) => [type.id, type.label]))
    : {};
  const transport = useMemo<TermsTransport>(
    () => ({
      read: (subject: string, session?: string) =>
        loadCatalogueTerms({
          data: { expectedReader: work.reader || null, id: subject, ...(session ? { session } : {}) },
        }),
      readAuthority: () => readCatalogueTermsAuthority({ data: { expectedReader: work.reader || null } }),
      submit: (command: TermsCommand) =>
        saveCatalogueTerms({ data: editorRequest(command, work), headers: { 'X-CSRF-Token': csrfToken ?? '' } }),
    }),
    [csrfToken, work],
  );
  return (
    <>
      <NamesTermsReturn id={id} locale={locale} via={via} />
      {returnHref && (
        <div className="mx-auto w-full max-w-4xl px-6 pt-4">
          <Link
            className="inline-flex ui-touch-target min-h-9 items-center text-primary underline underline-offset-4 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
            to={returnHref as never}
          >
            {m.changes_return_to_changes()}
          </Link>
        </div>
      )}
      {returnToChanges && state === 'signed-in' && !returnHref && (
        <p className="mx-auto w-full max-w-4xl px-4 pt-4 text-sm sm:px-6" role="status">
          {m.changes_return_unavailable()}
        </p>
      )}
      <SubjectTermsPage
        signInSearch={signInSearch}
        returnLanguage={returnLanguage}
        fileDescription={fileDescription}
        id={id}
        locale={locale}
        session={state}
        typeLabels={typeLabels}
        transport={transport}
      />
    </>
  );
});

export function SubjectTermsVisit({
  id,
  slug,
  locale,
  location,
  returnToChanges,
  via,
}: {
  id: string;
  slug: string;
  locale: string;
  location: { searchStr: string; hash: string };
  returnToChanges: boolean | undefined;
  via: string | undefined;
}) {
  const visit = parseTermsPublicVisit(location.searchStr, id, locale);
  if (visit.kind === 'invalid' || (visit.kind === 'origin' && termsPublicVisitUnsupported(visit))) {
    return (
      <>
        {via ? <NamesTermsReturn id={id} locale={locale} via={via} /> : null}
        <SubjectTermsPublicVisitNotice
          visit={visit}
          id={id}
          slug={slug}
          locale={locale}
          showGeneralReturn={visit.kind !== 'origin' || !visit.via}
        />
      </>
    );
  }
  const returnHref =
    visit.kind === 'origin' ? visit.origin.returnHref : visit.kind === 'fresh' ? visit.returnHref : undefined;
  const showGeneralReturn = returnHref !== undefined && !(visit.kind !== 'legacy' && visit.via);
  const legacySearch = new URLSearchParams();
  const fileDescription = fileDescriptionEntry(location.searchStr);
  if (fileDescription) legacySearch.set('fileDescription', fileDescription);
  if (via) legacySearch.set('via', via);
  if (returnToChanges) legacySearch.set('returnTo', 'changes');
  const signInSearch = visit.kind === 'legacy' ? legacySearch.toString() : location.searchStr.slice(1);
  const freshSessionKey =
    visit.kind === 'origin'
      ? JSON.stringify(['origin', visit.origin])
      : visit.kind === 'fresh'
        ? JSON.stringify(visit)
        : 'legacy';
  return (
    <>
      {showGeneralReturn && (
        <div className="mx-auto w-full max-w-4xl px-6 pt-4">
          <a
            className="inline-flex ui-control items-center text-primary underline underline-offset-4 focus-visible:outline-2 focus-visible:outline-ring"
            href={returnHref}
          >
            {m.subject_terms_public_return({}, { locale: locale as never })}
          </a>
        </div>
      )}
      <SubjectTermsSession
        key={JSON.stringify([id, locale, freshSessionKey, returnToChanges, via, fileDescription])}
        fileDescription={fileDescription}
        id={id}
        locale={locale}
        signInSearch={signInSearch}
        returnLanguage={termsLanguageFromHash(location.hash)}
        returnToChanges={returnToChanges === true}
        via={via}
      />
    </>
  );
}
