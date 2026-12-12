import { createFileRoute, notFound } from '@tanstack/react-router';
import { editorialSubjectSearch } from '../../features/catalogue/editorial-context-location';
import { EditorialContextPage } from '../../features/catalogue/editorial-context-route';
import { ContextReturnLink } from '../../features/contexts/return-link';
import { getLocale } from '../../paraglide/runtime.js';
import { m } from '../../paraglide/messages.js';

export const Route = createFileRoute('/contexts/$id')({
  staticData: { publicCache: false },
  validateSearch: editorialSubjectSearch,
  beforeLoad: ({ params }) => {
    if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(params.id)) throw notFound();
  },
  head: () => ({ meta: [{ title: m.editorial_title() }, { name: 'robots', content: 'noindex, nofollow' }] }),
  component: ContextWorkspace,
});
function ContextWorkspace() {
  const search = Route.useSearch();
  return (
    <div className="mx-auto w-full max-w-4xl min-w-0 space-y-3 [overflow-wrap:anywhere]">
      <ContextReturnLink locale={getLocale()} {...search} />
      <EditorialContextPage id={Route.useParams().id} {...search} />
    </div>
  );
}
