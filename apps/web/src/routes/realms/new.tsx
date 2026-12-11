import { createFileRoute } from '@tanstack/react-router';
import * as v from 'valibot';
import { requireSignedIn } from '../../session/guard';
import { pageHead } from '../../shell/head';
import { pageHeadContext } from '../../shell/head-context';
import { ClosedErrorPage } from '../../shell/closed';
import { m } from '../../paraglide/messages.js';
import { readRealmSetup } from '../../community/realm-actions';
import {
  captureRealmSetupInitialAdmission,
  type RealmSetupInitialAdmission,
} from '../../community/realm-setup-lifetime';
import { setupReadSchema } from '../../community/realm-setup';
import { RealmSetupPage } from '../../community/realm-setup-page';
import type { QueryClient } from '@tanstack/react-query';

type SetupReadDependencies = v.InferOutput<typeof setupReadSchema>;

/** Capture the original cache observation before the unchanged server reader starts. */
export async function loadRealmSetupRoute(
  queryClient: QueryClient,
  deps: SetupReadDependencies,
): Promise<{ initial: Awaited<ReturnType<typeof readRealmSetup>>; admission: RealmSetupInitialAdmission }> {
  const admission = captureRealmSetupInitialAdmission(queryClient);
  const initial = await readRealmSetup({ data: deps });
  return { initial, admission };
}

export const Route = createFileRoute('/realms/new')({
  beforeLoad: requireSignedIn,
  validateSearch: (search: Record<string, unknown>) =>
    v.parse(setupReadSchema, typeof search.realmId === 'string' ? { realmId: search.realmId } : {}),
  loaderDeps: ({ search }) => search,
  loader: async ({ context, deps }) => loadRealmSetupRoute(context.queryClient, deps),
  head: ({ match }) =>
    pageHead(
      {
        title: match.search.realmId ? m.realm_setup_entry() : m.realm_setup_create_realm(),
        robots: 'noindex, nofollow',
      },
      pageHeadContext(match.pathname),
    ),
  errorComponent: ClosedErrorPage,
  component: () => {
    const { initial, admission } = Route.useLoaderData();
    return (
      <RealmSetupPage
        key={Route.useSearch().realmId ?? 'new'}
        initial={initial}
        admission={admission}
        realmId={Route.useSearch().realmId}
      />
    );
  },
});
