import { useOperationAdmission } from '../../kernel/exposure';
import { requireSignedIn } from '../../session/guard';
import { useSession } from '../../session/query';
import { pageHead } from '../../shell/head';
import { pageHeadContext } from '../../shell/head-context';
import { CollectionDirectoryLink } from '../../library/collections/collection-access';
import {
  createdCollection,
  libraryIsExternal,
  listsReturnTo,
  myListsHref,
} from '../../library/collections/directory/mine-collections-return';
import { createFileRoute, useRouter } from '@tanstack/react-router';
import { createCollection, readNewCollection } from '../../library/collections/editor/collection-edit';
import { m } from '../../paraglide/messages.js';
import { RouteState } from '../../shell/route-state';
import { PageHeading } from '../../shell/page-heading';
import { NewCollectionForm } from '../../library/collections/editor/new-collection-form';

export const Route = createFileRoute('/collections/new')({
  beforeLoad: requireSignedIn,
  validateSearch: (search: Record<string, unknown>): { from?: 'lists'; returnTo?: string } => {
    if (search.from !== 'lists') return {};
    const returnTo = typeof search.returnTo === 'string' ? listsReturnTo(search.returnTo) : undefined;
    return { from: 'lists', ...(returnTo ? { returnTo } : {}) };
  },
  loader: () => readNewCollection(),
  head: ({ match }) =>
    pageHead({ title: m.library_collection_new(), robots: 'noindex, nofollow' }, pageHeadContext(match.pathname)),
  component: NewCollectionPage,
});

function NewCollectionPage() {
  const loaded = Route.useLoaderData();
  const router = useRouter();
  const search = Route.useSearch();
  const fromLists = search.from === 'lists' || libraryIsExternal(router);
  const returnTo = search.returnTo ?? myListsHref();
  const { state, subject, csrfToken } = useSession();
  const admission = useOperationAdmission('collection.create');
  const back = fromLists && <CollectionDirectoryLink returnTo={returnTo} viewer={subject} />;
  if (admission === 'denied')
    return (
      <RouteState
        kind="closed"
        recovery={back}
        heading={m.library_collection_new()}
        message={m.library_collection_create_denied()}
      />
    );
  if (admission === 'unavailable' || (admission === 'available' && (!subject || !csrfToken)))
    return (
      <RouteState
        kind="unavailable"
        recovery={back}
        heading={m.library_collection_new()}
        message={m.library_collection_create_unavailable()}
        onRetry={() => window.location.reload()}
      />
    );

  return (
    <article className="mx-auto w-full min-w-0 max-w-2xl space-y-5 text-foreground">
      <header className="space-y-3">
        {back}
        <PageHeading>{fromLists ? m.collection_lists_new() : m.library_collection_new()}</PageHeading>
        <p className="max-w-prose text-sm leading-relaxed text-muted-foreground">
          {m.collection_workbench_create_help()}
        </p>
      </header>
      {state === 'signed-in' && subject && csrfToken && admission === 'available' ? (
        <NewCollectionForm
          key={subject}
          csrfToken={csrfToken}
          types={loaded.types}
          sender={createCollection}
          {...(fromLists
            ? {
                onCreated: ({ id }: { id: string }) => {
                  createdCollection(router, subject, id);
                  void router.navigate({
                    to: '/collections/$id',
                    params: { id },
                    search: { returnTo },
                    replace: true,
                  });
                },
              }
            : {})}
        />
      ) : (
        <p role="status">{m.candidate_loading()}</p>
      )}
    </article>
  );
}
