import { createFileRoute } from '@tanstack/react-router';
import { editorialSubjectSearch } from '../../features/catalogue/editorial-context-location';
import { EditorialContextPage } from '../../features/catalogue/editorial-context-route';
import { ContextReturnLink } from '../../features/contexts/return-link';
import { getLocale } from '../../paraglide/runtime.js';
import { m } from '../../paraglide/messages.js';

export const Route = createFileRoute('/contexts/new')({
  staticData: { publicCache: false },
  validateSearch: editorialSubjectSearch,
  head: () => ({ meta: [{ title: m.editorial_create() }, { name: 'robots', content: 'noindex, nofollow' }] }),
  component: NewContext,
});
function NewContext() {
  const search = Route.useSearch();
  return (
    <div className="mx-auto w-full max-w-4xl min-w-0 space-y-3 [overflow-wrap:anywhere]">
      <ContextReturnLink locale={getLocale()} {...search} />
      <EditorialContextPage {...search} />
    </div>
  );
}
