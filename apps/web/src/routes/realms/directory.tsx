import { createFileRoute } from '@tanstack/react-router';
import type { RealmDiscoverySort } from '../../community/realm-discovery';
import { RealmDirectory } from '../../community/realm-discovery/directory';
import { m } from '../../paraglide/messages.js';
import { getLocale } from '../../paraglide/runtime.js';
import { pageHead } from '../../shell/head';
import { pageHeadContext } from '../../shell/head-context';

export const Route = createFileRoute('/realms/directory')({
  validateSearch: (search: Record<string, unknown>): { sort?: RealmDiscoverySort } =>
    search.sort === 'popular' || search.sort === 'trending' ? { sort: search.sort } : {},
  head: ({ match }) => pageHead({ title: m.realm_directory_heading() }, pageHeadContext(match.pathname)),
  component: RealmDirectoryRoute,
});

function RealmDirectoryRoute() {
  const { sort = 'all' } = Route.useSearch();
  const navigate = Route.useNavigate();
  return (
    <RealmDirectory
      locale={getLocale()}
      sort={sort}
      onSortChange={(next) => void navigate({ search: next === 'all' ? {} : { sort: next } })}
    />
  );
}
