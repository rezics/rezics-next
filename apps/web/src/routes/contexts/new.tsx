import { createFileRoute } from '@tanstack/react-router';
import { editorialSubjectSearch } from '../../features/catalogue/editorial-context-location';
import { EditorialContextPage } from '../../features/catalogue/editorial-context-route';
import { m } from '../../paraglide/messages.js';

export const Route = createFileRoute('/contexts/new')({
  staticData: { publicCache: false },
  validateSearch: editorialSubjectSearch,
  head: () => ({ meta: [{ title: m.editorial_create() }, { name: 'robots', content: 'noindex, nofollow' }] }),
  component: NewContext,
});
function NewContext() {
  const search = Route.useSearch();
  return <EditorialContextPage {...search} />;
}
