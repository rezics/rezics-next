import { candidateSession } from '../../subject/candidate-lifetime';
import { editorRequest } from '../../features/catalogue/editor-request';
import { useCatalogueLifetime } from '../../subject/candidate-lifetime';
import { createFileRoute } from '@tanstack/react-router';
import { PublicationEditor } from '../../features/catalogue/publication-editor-form';
import { createWorkPublication, loadPublicationEditor } from '../../features/catalogue/publication-editor-actions';
import {
  readCatalogueCreateEligibility,
  readCreatedCatalogueSubject,
} from '../../features/catalogue/create-subject-actions';
import { relationTargetSearch } from '../../features/catalogue/relation-editor-search';
import { publicationEditorSearch } from '../../features/catalogue/publication-editor-address';
import { PublicationIsbnWorkPicker } from '../../features/catalogue/publication-isbn-work-picker';
import { useSession } from '../../session/query';
import { m } from '../../paraglide/messages.js';
import { getLocale } from '../../paraglide/runtime.js';
import { pageHead } from '../../shell/head';
import { pageHeadContext } from '../../shell/head-context';

export const Route = createFileRoute('/catalogue/publication')({
  validateSearch: publicationEditorSearch,
  head: ({ match }) =>
    pageHead({ title: m.publication_add(), robots: 'noindex, nofollow' }, pageHeadContext(match.pathname)),
  component: candidateSession(PublicationRoute),
});

function PublicationRoute() {
  const { work, isbn } = Route.useSearch();
  const editorWork = useCatalogueLifetime('transport');
  const { state, csrfToken } = useSession();
  const locale = getLocale();
  const navigate = (href: string) => window.location.assign(href);
  const searchBooks = (text: string, signal: AbortSignal) =>
    relationTargetSearch(text, signal, locale, 'publicationBook');
  if (isbn && !work)
    return (
      <PublicationIsbnWorkPicker
        isbn={isbn}
        locale={locale}
        guest={state === 'signed-out'}
        search={searchBooks}
        onNavigate={navigate}
      />
    );
  return (
    <PublicationEditor
      key={JSON.stringify([work, isbn])}
      work={work}
      initialIsbn={isbn}
      locale={locale}
      session={state}
      onNavigate={navigate}
      searchBooks={searchBooks}
      search={(text, signal) => relationTargetSearch(text, signal, locale)}
      transport={{
        load: () => loadPublicationEditor({ data: work }),
        eligibility: () => readCatalogueCreateEligibility(),
        submit: (command) =>
          createWorkPublication({
            data: editorRequest(command, editorWork),
            headers: { 'X-CSRF-Token': csrfToken ?? '' },
          }),
        read: (id) => readCreatedCatalogueSubject({ data: id }),
      }}
    />
  );
}
