import { useRouter } from '@tanstack/react-router';
import { ArrowLeftIcon } from 'lucide-react';
import { directoryForCollection, listsReturnTo, openCollectionDirectory } from './directory/mine-collections-return';
import { referenceId } from '../../subject/pasted-reference';
import { PendingPage } from '../../shell/pending';
import { RouteState } from '../../shell/route-state';
import { getLocale } from '../../paraglide/runtime.js';
import { m } from '../../paraglide/messages.js';

export function CollectionDirectoryLink({
  returnTo,
  viewer,
}: {
  returnTo: string;
  viewer?: string | null | undefined;
}) {
  const router = useRouter();
  const href = directoryForCollection(router, returnTo);
  const lists = listsReturnTo(href);
  return (
    <a
      className="ui-control inline-flex items-center gap-1 text-sm font-medium text-primary hover:underline"
      href={href}
      data-lists-return={lists ? '' : undefined}
      onClick={(event) => {
        if (
          !lists ||
          event.defaultPrevented ||
          event.button !== 0 ||
          event.altKey ||
          event.metaKey ||
          event.ctrlKey ||
          event.shiftKey
        )
          return;
        event.preventDefault();
        void openCollectionDirectory(router, viewer, href);
      }}
    >
      <ArrowLeftIcon className="size-4 rtl:rotate-180" aria-hidden="true" />
      {lists ? m.collection_lists_mine() : m.library_collections_heading()}
    </a>
  );
}

export function CollectionNotFound({ guideId }: { guideId?: string }) {
  return (
    <RouteState
      kind="missing"
      recovery={
        <span className="flex flex-wrap justify-center gap-x-4">
          {guideId && referenceId.test(guideId) && (
            <a
              href={`/${getLocale()}/collections/${guideId}`}
              className="ui-control inline-flex items-center text-primary underline"
            >
              {m.library_workspace_see_all()}
            </a>
          )}
          <a
            href={`/${getLocale()}/collections`}
            className="ui-control inline-flex items-center text-primary underline"
          >
            {m.collection_discovery_heading()}
          </a>
        </span>
      }
    />
  );
}

/** Public concealment stays usable while the browser checks the reader's private access. */
export function CollectionAccessState({
  state,
  returnTo,
  viewer,
}: {
  state: 'loading' | 'not-found' | 'unavailable';
  returnTo?: string | undefined;
  viewer?: string | null | undefined;
}) {
  if (state === 'loading') return <PendingPage />;
  if (returnTo && listsReturnTo(returnTo)) {
    return (
      <RouteState
        kind={state === 'not-found' ? 'missing' : 'unavailable'}
        recovery={<CollectionDirectoryLink returnTo={returnTo} viewer={viewer} />}
      />
    );
  }
  return state === 'not-found' ? <CollectionNotFound /> : <RouteState message={m.error_message()} />;
}
