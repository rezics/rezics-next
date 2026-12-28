import { useQueryClient } from '@tanstack/react-query';
import { editorRequest } from './editor-request';
import { useCatalogueLifetime } from '../../subject/candidate-lifetime';
import { PublicationEditor } from './publication-editor-form';
import { createWorkPublication, loadPublicationEditor } from './publication-editor-actions';
import { readCatalogueCreateEligibility, readCreatedCatalogueSubject } from './create-subject-actions';
import { relationPicker } from './relation-editor-search';
import type { publicationEditorSearch } from './publication-editor-address';
import { PublicationIsbnWorkPicker } from './publication-isbn-work-picker';
import { sessionQuery, useSession } from '../../session/query';
import { getLocale } from '../../paraglide/runtime.js';

export function PublicationEditorSession({ work, isbn }: ReturnType<typeof publicationEditorSearch>) {
  const editorWork = useCatalogueLifetime('transport');
  const client = useQueryClient();
  const { state, csrfToken } = useSession();
  const locale = getLocale();
  const navigate = (href: string) => window.location.assign(href);
  const searchBooks = relationPicker(locale, 'publicationBook');
  if (isbn && !work)
    return (
      <PublicationIsbnWorkPicker
        isbn={isbn}
        locale={locale}
        session={state}
        onRetrySession={() => {
          if (!editorWork.active() || client.getQueryState(sessionQuery.queryKey)?.fetchStatus === 'fetching') return;
          void client.fetchQuery({ ...sessionQuery, staleTime: 0 }).catch(() => {});
        }}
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
      search={relationPicker(locale)}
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
