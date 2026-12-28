import { createFileRoute } from '@tanstack/react-router';
import { WorkPartsSession } from '../../features/catalogue/work-parts-session';
import { workPartsSearch } from '../../features/catalogue/work-parts-search';
import { getLocale } from '../../paraglide/runtime.js';
import { m } from '../../paraglide/messages.js';

export const Route = createFileRoute('/subjects/$id_/$slug_/work-parts')({
  staticData: { publicCache: false },
  validateSearch: workPartsSearch,
  head: () => ({ meta: [{ title: m.work_parts_title() }, { name: 'robots', content: 'noindex,nofollow' }] }),
  component: WorkPartsRoute,
});
function WorkPartsRoute() {
  const { id } = Route.useParams();
  const { stream, context, realm, child } = Route.useSearch();
  return (
    <WorkPartsSession
      key={`${id}:${getLocale()}:${context ?? ''}:${realm ?? ''}:${child ?? ''}:${stream ?? ''}`}
      id={id}
      locale={getLocale()}
      context={context}
      realm={realm}
      child={child}
      initialStream={stream}
    />
  );
}
