import { loadCatalogueZoneId } from '../zones/directory/server';
import { createFileRoute, redirect } from '@tanstack/react-router';
import { createServerFn } from '@tanstack/react-start';
import { BrowseByType, occupationIds } from '../discovery/browse';
import { m } from '../paraglide/messages.js';
import { pageHead } from '../shell/head';
import { pageHeadContext } from '../shell/head-context';

const occupations = createServerFn({ method: 'GET' }).handler(async () => {
  const { env } = await import('cloudflare:workers');
  return occupationIds((env as { DISCOVER_OCCUPATIONS?: string }).DISCOVER_OCCUPATIONS);
});

export const Route = createFileRoute('/discover')({
  preload: false,
  shouldReload: true,
  loader: async () => {
    const id = await loadCatalogueZoneId();
    if (id)
      throw redirect({
        to: '/zones/$id',
        params: { id },
        replace: true,
        headers: { 'cache-control': 'private, no-store' },
      });
    return occupations();
  },
  head: ({ match }) => pageHead({ title: m.discover_by_type() }, pageHeadContext(match.pathname)),
  component: () => <BrowseByType occupations={Route.useLoaderData()} />,
});
