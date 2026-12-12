import { LibraryDisclosureSummary } from './disclosure-summary';
import { buttonVariants } from '@rezics/ui/shadcn/button';
import type { CollectionFilterParams } from './collection-filter-params';
import { collectionFilterAddress } from './collection-filter-params';
import { getLocale } from '../paraglide/runtime.js';
import { m } from '../paraglide/messages.js';
import { SavedFilterReviewEntry, useSavedFilterReviewContext } from './saved-filter-review';

/** The requested address and the complete accepted groups remain inspectable before correction. */
export function CollectionFilterAddressState({
  id,
  type,
  params,
  search,
}: {
  id: string;
  type: string | undefined;
  params: CollectionFilterParams;
  search: string;
}) {
  const issues = params.issues ?? [];
  const savedReview = useSavedFilterReviewContext();
  const accepted = [
    ...Object.entries(params.selected).flatMap(([property, values]) => values.map((value) => [`f.${property}`, value])),
    ...Object.entries(params.ranges).map(([property, range]) => [
      `r.${property}`,
      `${range.from ?? ''},${range.to ?? ''}`,
    ]),
  ];
  if (!issues.length && !accepted.length) {
    if (!savedReview) return null;
    if (!type) return <SavedFilterReviewEntry />;
  }
  const context = new URLSearchParams(search);
  const original = `/${getLocale()}/collections/${encodeURIComponent(id)}${search}`;
  return (
    <div className="min-w-0 space-y-2 break-words">
      {issues.length ? (
        <div role="alert">
          <p>{m.collection_filter_address_rejected()}</p>
          <ul>
            {issues.map(({ key, reason }) => (
              <li key={key}>
                <code>{key}</code>:{' '}
                {reason === 'limit'
                  ? m.collection_filter_address_limit()
                  : reason === 'ambiguous'
                    ? m.collection_filter_address_ambiguous()
                    : m.collection_filter_address_invalid()}
              </li>
            ))}
          </ul>
          <div className="flex flex-wrap items-center gap-2">
            <a
              className={buttonVariants({ variant: 'link', size: 'sm' })}
              href={collectionFilterAddress(
                getLocale(),
                id,
                params.selected,
                params.ranges,
                params.selectedLabels,
                type,
                context,
              )}
            >
              {m.collection_filter_address_correct()}
            </a>
            <a
              className={buttonVariants({ variant: 'link', size: 'sm' })}
              href={collectionFilterAddress(getLocale(), id, {}, {}, {}, type, context)}
            >
              {m.collection_filter_clear()}
            </a>
          </div>
        </div>
      ) : null}
      <details>
        <LibraryDisclosureSummary>{m.collection_filter_address_inspect()}</LibraryDisclosureSummary>
        <a className={buttonVariants({ variant: 'link', size: 'sm' })} href={original}>
          {m.collection_filter_address_original()}
        </a>
        <pre className="whitespace-pre-wrap break-all">{search}</pre>
        <p>{m.collection_filter_address_accepted()}</p>
        <ul>
          {accepted.map(([key, value]) => (
            <li key={`${key}:${value}`}>
              <code>
                {key}={value}
              </code>
            </li>
          ))}
        </ul>
        {Object.keys(params.selectedLabels).length ? <p>{m.collection_filter_address_labels()}</p> : null}
      </details>
      {savedReview ? <SavedFilterReviewEntry /> : null}
    </div>
  );
}
