import { walkFilter } from '@rezics/filter';
import { parseSearchResourceScope, removeSearchResourceScope, type SearchResourceScope } from './advanced-scope';
import { requestResourceKind } from './resource-condition-model';
import type { SearchLoaderDeps } from './search-params';

/** A new or removed resource scope starts a first traversal without the previous facet window. */
export function searchResourceScopeChanged(previous?: SearchResourceScope, next?: SearchResourceScope): boolean {
  return previous?.kind !== next?.kind || previous?.id !== next?.id;
}

export function searchScopeFromFilter(filter?: string): SearchResourceScope | undefined {
  return filter ? parseSearchResourceScope(filter).scope : undefined;
}

/** Both Search readers reject Collection membership before ordering, even for Global or Relevance. */
export function collectionBlocksApply(state: Pick<SearchLoaderDeps, 'resourceScope' | 'filter' | 'condition'>): boolean {
  if ((state.resourceScope ?? searchScopeFromFilter(state.filter))?.kind === 'collection') return true;
  // The condition editor can add a resource inside a group before an address exists.
  if (state.condition) {
    for (const node of walkFilter(state.condition)) if (requestResourceKind(node) === 'collection') return true;
  }
  return false;
}

/** Facet fields belong to the previous scope's continuation and cannot travel into a new predicate. */
export function withoutRetiredScopeFacets(
  fields: readonly [string, string][],
  previous?: SearchResourceScope,
  next?: SearchResourceScope,
): [string, string][] {
  if (!searchResourceScopeChanged(previous, next)) return [...fields];
  return fields.filter(([key]) => !key.startsWith('f.'));
}

/** Restart in the next scope: keep the executed query, drop facet values and the hit cursor. */
export function searchStateForScopeRestart(
  state: SearchLoaderDeps,
  next: Readonly<{ filter?: string | undefined; resourceScope?: SearchResourceScope | undefined }>,
): SearchLoaderDeps {
  return {
    ...state,
    filter: next.filter,
    resourceScope: next.resourceScope,
    facets: {},
    cursor: undefined,
  };
}

export function searchStateWithoutScope(state: SearchLoaderDeps): SearchLoaderDeps {
  const filter = removeSearchResourceScope(state.filter);
  return searchStateForScopeRestart(state, filter === undefined ? {} : { filter });
}
