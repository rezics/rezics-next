import { createFileRoute } from '@tanstack/react-router';
import { SubjectChangesVisit } from '../../features/catalogue/subject-changes-session';
import { subjectChangesSearch } from '../../features/catalogue/subject-changes-search';
import { getLocale } from '../../paraglide/runtime.js';
import { m } from '../../paraglide/messages.js';

export const Route = createFileRoute('/subjects/$id_/$slug_/changes')({
  validateSearch: subjectChangesSearch,
  staticData: { publicCache: false },
  head: () => ({ meta: [{ title: m.changes_title() }, { name: 'robots', content: 'noindex,follow' }] }),
  component: ChangesRoute,
});
function ChangesRoute() {
  const { via, revision } = Route.useSearch();
  const { id } = Route.useParams();
  return <SubjectChangesVisit id={id} locale={getLocale()} via={via} revision={revision} />;
}
