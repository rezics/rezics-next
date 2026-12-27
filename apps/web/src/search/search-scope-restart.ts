import { parseSubjectFilter, walkFilter } from '@rezics/filter';
import {
  parseSearchResourceScope,
  removeSearchResourceScope,
  searchFilterWithScope,
  type SearchResourceScope,
} from './advanced-scope';
import { requestResourceKind } from './resource-condition-model';
import type { SearchLoaderDeps } from './search-params';

/** A new or removed resource scope starts a first traversal without the previous facet window. */
export function searchResourceScopeChanged(previous?: SearchResourceScope, next?: SearchResourceScope): boolean {
  return previous?.kind !== next?.kind || previous?.id !== next?.id;
}

export function searchScopeFromFilter(filter?: string): SearchResourceScope | undefined {
  return filter ? parseSearchResourceScope(filter).scope : undefined;
}

/** Move one positive editor operand to the same URL slot as the Collection entry.
 * Leave duplicates, alternatives and negative scopes in the draft for correction. */
export function projectCollectionScope(state: SearchLoaderDeps): SearchLoaderDeps {
  if (!state.condition || state.resourceScope || searchScopeFromFilter(state.filter) || state.invalidInput)
    return state;
  if (![...walkFilter(state.condition)].some((node) => requestResourceKind(node) === 'collection')) return state;
  try {
    const parsed = parseSubjectFilter(state.condition);
    if (parsed.kind !== 'collection') return state;
    const resourceScope = { kind: 'collection' as const, id: parsed.collectionId };
    return {
      ...state,
      condition: parsed.residual,
      filter: searchFilterWithScope(state.filter, resourceScope),
      resourceScope,
    };
  } catch {
    // An unfinished or unsupported expression remains editable with its original pointers.
    return state;
  }
}

export function collectionOrRealmRating(state: Partial<SearchLoaderDeps>): boolean {
  return state.resourceScope?.kind === 'collection' || (state.sort === 'rating' && !!state.ratingPopulation);
}

const nonSubjectKinds = new Set(['account', 'collection', 'realm', 'review', 'template']);

export function mixedKinds(state: Partial<SearchLoaderDeps>): boolean {
  return !!state.kinds?.some((kind) => nonSubjectKinds.has(kind));
}

/** Check the same positive scope and catalogue grammar as Kernel. Expanded saved definitions,
 * visibility and complete-set limits remain native decisions. */
export function collectionBlocksApply(state: Partial<SearchLoaderDeps>): boolean {
  // A valid new choice has already moved to filter. Any remaining Collection cannot be submitted as condition.
  if (state.condition) {
    for (const node of walkFilter(state.condition)) if (requestResourceKind(node) === 'collection') return true;
  }
  const scope = state.resourceScope ?? searchScopeFromFilter(state.filter);
  if (scope?.kind !== 'collection') return false;
  if (state.geo || mixedKinds(state)) return true;
  try {
    const filter = JSON.parse(searchFilterWithScope(state.filter, scope)!);
    const parsed = parseSubjectFilter(state.condition ? { and: [state.condition, filter] } : filter);
    if (parsed.kind !== 'collection') return true;
    if (parsed.residual) {
      for (const node of walkFilter(parsed.residual))
        if ('statement' in node && 'concept' in node.statement) return true;
    }
    return false;
  } catch {
    return true;
  }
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
