import type { ClassificationDependencies } from './classification-evidence.ts';
import { readDiscussionClassifications, readPublicDiscussionClassifications } from './classification-reader.ts';
import type { ReadContext } from './model.ts';
import type { ManagedSearchInput } from './selection-search-schema.ts';
import { searchDiscussionSelection } from './selection-search.ts';

/** The mounted audience chooses the directory. A private phrase never becomes an opening predicate. */
export function searchManagedDiscussions(
  deps: ClassificationDependencies,
  realmId: string,
  context: ReadContext,
  { selection, ...search }: ManagedSearchInput,
  directory: boolean,
) {
  const read = directory ? readPublicDiscussionClassifications : readDiscussionClassifications;
  // A private draft can move a raw activity bound across a consumed rank. Keep the
  // reader's sort in the search binding, but traverse a stable publication range.
  const sort = selection.sort === 'oldest' ? 'oldest' : 'newest';
  return searchDiscussionSelection(
    deps,
    context,
    {
      ...search,
      source: directory ? 'realm.public_discussion_search' : 'realm.discussion_search',
      selection: { realmId, ...selection },
    },
    (cursor) => read(deps, realmId, context, { ...selection, sort, ...(cursor ? { cursor } : {}) }),
  );
}
