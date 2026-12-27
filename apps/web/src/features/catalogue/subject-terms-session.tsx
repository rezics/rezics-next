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
import type { FileDescriptionEntry } from './subject-terms-link';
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
