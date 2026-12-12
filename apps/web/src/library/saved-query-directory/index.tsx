import { ResultEmptyState } from '../../search/result-empty-state';
import { buttonVariants } from '@rezics/ui/shadcn/button';
import { useRouter } from '@tanstack/react-router';
import { useEffect, useRef } from 'react';
import { m } from '../../paraglide/messages.js';
import { getLocale } from '../../paraglide/runtime.js';
import {
  RuleEditLink,
  savedQueryDirectoryReturn,
  SavedQueryReference,
  savedQueryRowFragment,
} from '../saved-query-results';
import { browseCollectionTitle, CollectionDirectoryRow } from '../collection-browser';
import type { MineCollection } from '../mine-collections';

/** A row requires the native dynamic DTO and the current session owner. */
export function ownedSavedQueries(collections: readonly MineCollection[], viewerId: string): MineCollection[] {
  return collections.filter(
    (collection) =>
      collection.curatorAccountId === viewerId && collection.membershipKind === 'dynamic' && !collection.builtinKind,
  );
}

function collectionHref(id: string, returnTo: string): string {
  const search = new URLSearchParams({ returnTo });
  return `/${getLocale()}/collections/${encodeURIComponent(id)}?${search}`;
}

export function SavedQueryDirectory({
  collections,
  capability,
  viewerId,
  canEditRules,
  currentHref,
}: {
  collections: readonly MineCollection[];
  capability: 'unknown' | 'available' | 'denied' | 'unavailable';
  viewerId: string;
  canEditRules: boolean;
  currentHref: string;
}) {
  const queries = ownedSavedQueries(collections, viewerId);
  const directory = savedQueryDirectoryReturn(currentHref, getLocale());
  const region = useRef<HTMLElement>(null);
  const router = useRouter({ warn: false });
  const titles = new Map<string, number>();
  for (const collection of queries) {
    const title = browseCollectionTitle(collection).trim();
    titles.set(title, (titles.get(title) ?? 0) + 1);
  }
  useEffect(() => {
    if (capability === 'unknown' || !region.current) return;
    const root = region.current;
    const doc = root.ownerDocument;
    const hash = router?.state.location.hash ?? doc.location?.hash ?? '';
    const fragment = hash.startsWith('#') ? hash : `#${hash}`;
    if (!fragment.startsWith('#saved-query-row-') && fragment !== '#saved-query-directory-heading') return;
    // Never select another row by position or title after a stale cursor or an owner change.
    if (doc.activeElement !== doc.body && doc.activeElement !== root.closest('main')) return;
    const row = [...root.querySelectorAll<HTMLElement>('[data-collection-row]')].find(
      (item) => savedQueryRowFragment(item.dataset.collectionRow!) === fragment,
    );
    const target = row?.querySelector<HTMLAnchorElement>('a[href]') ?? root.querySelector('h2');
    target?.focus();
  }, [capability, directory, viewerId, router]);
  return (
    <section ref={region} aria-labelledby="saved-query-directory-heading" data-saved-query-directory>
      <h2 id="saved-query-directory-heading" tabIndex={-1} className="scroll-mt-24 text-lg font-semibold">
        {m.library_saved_queries_heading()}
      </h2>
      {capability === 'unknown' ? (
        <p role="status" data-capability="unknown" className="mt-3">
          {m.settings_sections_loading()}
        </p>
      ) : capability === 'denied' ? (
        <p role="status" data-capability="denied" className="mt-3">
          {m.library_collections_denied()}
        </p>
      ) : capability === 'unavailable' ? (
        <div className="mt-3 space-y-2">
          <p role="status" data-capability="unavailable">
            {m.library_saved_queries_unavailable()}
          </p>
          <a href={directory} className={buttonVariants({ variant: 'outline' })}>
            {m.library_collections_retry()}
          </a>
        </div>
      ) : queries.length ? (
        <ul className="mt-3 min-w-0 divide-y divide-border [&_a]:scroll-mt-24">
          {queries.map((collection) => {
            const href = collectionHref(collection.id, directory);
            const title = browseCollectionTitle(collection).trim();
            const showReference = !collection.title?.trim() || (titles.get(title) ?? 0) > 1;
            return (
              <CollectionDirectoryRow
                key={collection.id}
                collection={collection}
                destination={href}
                summary={false}
                headingLevel={3}
                actions={
                  canEditRules || showReference ? (
                    <div className="flex min-w-0 flex-wrap items-start gap-x-3 gap-y-1">
                      {showReference && <SavedQueryReference id={collection.id} />}
                      <RuleEditLink
                        collection={collection}
                        viewerId={viewerId}
                        allowed={canEditRules}
                        resultsHref={href}
                        className={buttonVariants({
                          variant: 'outline',
                          className: 'h-auto min-h-11 max-w-full whitespace-normal sm:min-h-9',
                        })}
                      />
                    </div>
                  ) : null
                }
              />
            );
          })}
        </ul>
      ) : (
        <div className="mt-3 space-y-2">
          <ResultEmptyState locale={getLocale()} title={m.library_saved_queries_empty_page()} />
        </div>
      )}
    </section>
  );
}
