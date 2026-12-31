import {
  createFilterConstruction,
  FilterError,
  parseFilter,
  readGameGenreFilter,
  type FilterRelease,
  type FilterAdmissionOptions,
  type FilterDocument,
} from '@rezics/filter';
import { discoveryRequest, gameGenreSelection } from './search-request';
import type { SearchLoaderDeps } from './search-params';
import { facetProblem } from './refinement/request';
import { requestResourceAdmissionShadow } from './resource-condition-model';

export type { ConditionMetadata } from './contracts/condition-metadata';
import type { ConditionMetadata } from './contracts/condition-metadata';
export type ConditionIssue = { pointer: string; code: string };
export type SearchProblem = NonNullable<ReturnType<typeof facetProblem>>;
export const CONDITION_POINTER = '/filter/and/0';
export type ConditionConstructionOptions = FilterAdmissionOptions & { requestResources?: boolean };

/** Project released filter grammar into the bounded public metadata used by Search and Library readers. */
export function conditionMetadata(
  release: Omit<FilterRelease, 'filters'> &
    Pick<ConditionMetadata, 'types' | 'properties'> & {
      digest?: string;
      filters?: Record<string, { filter: unknown; labels?: Record<string, string> }>;
    },
): ConditionMetadata {
  const filters: NonNullable<ConditionMetadata['filters']> = {};
  for (const [id, definition] of Object.entries(release.filters ?? {})) {
    try {
      filters[id] = { filter: parseFilter(definition.filter), labels: { ...definition.labels } };
    } catch {
      // A malformed released reference stays unsupported; it never becomes an empty filter.
    }
  }
  return {
    types: Object.fromEntries(
      Object.entries(release.types).map(([id, definition]) => [
        id,
        {
          labels: definition.labels ?? {},
          bases: definition.bases ?? [],
          facets: definition.facets ?? [],
          ...(definition.properties && definition.bases?.some((base) => release.types[base]?.facets?.length)
            ? { properties: definition.properties }
            : {}),
        },
      ]),
    ),
    properties: Object.fromEntries(
      Object.entries(release.properties).map(([id, definition]) => [
        id,
        {
          labels: definition.labels ?? {},
          datatype: definition.datatype,
          ...(definition.targets ? { targets: definition.targets } : {}),
          ...(definition.relation ? { relation: { group: definition.relation.group } } : {}),
          ...(definition.qualifiers ? { qualifiers: definition.qualifiers } : {}),
          ...(definition.units ? { units: definition.units } : {}),
          ...(definition.value ? { value: definition.value } : {}),
        },
      ]),
    ),
    ...(release.digest ? { digest: release.digest } : {}),
    ...(release.filters ? { filters } : {}),
  };
}

/** Distinguish colliding display labels within one selector, preserving native values and metadata order. */
export function conditionChoiceLabels(choices: readonly { value: string; label: string }[]) {
  const counts = new Map<string, number>();
  for (const { value, label } of choices) {
    const text = label || value;
    counts.set(text, (counts.get(text) ?? 0) + 1);
  }
  return choices.map(({ value, label }) => ({
    value,
    label: label && counts.get(label)! > 1 ? `${label} (${value})` : label || value,
  }));
}

function constructionIssues(
  metadata: ConditionMetadata,
  condition: FilterDocument,
  options?: ConditionConstructionOptions,
): ConditionIssue[] {
  const construction = createFilterConstruction(metadata);
  const admissionOptions = { ...options, inverse: true as const };
  // The public catalogue owns the exact saved selector. A collection or a Boolean child
  // would need ordinary expansion and must pass through the existing checks below.
  if (options?.requestResources && !options.owner && 'saved' in condition && readGameGenreFilter(condition))
    return construction
      .validateFilter(condition, { catalogueTemplate: true })
      .map(({ pointer, code }) => ({ pointer: '/and/0' + pointer, code }));
  if (!options?.requestResources)
    return construction
      .validateFilter({ and: [condition] }, admissionOptions)
      .map(({ pointer, code }) => ({ pointer, code }));

  const shadow = requestResourceAdmissionShadow(condition);
  const issues = [...shadow.issues];
  if (!options.owner) for (const pointer of shadow.ownerPointers) issues.push({ pointer, code: 'unsupported' });

  // Resource leaves are request-only, including when a released saved filter is expanded beside them.
  for (const saved of shadow.saved) {
    const errors = construction.validateFilter({ and: [{ saved: saved.id }] }, { inverse: true });
    for (const error of errors) {
      const prefix = '/and/0';
      const suffix = error.pointer.startsWith(prefix) ? error.pointer.slice(prefix.length) : '';
      issues.push({ pointer: `${saved.pointer}${suffix}`, code: error.code });
    }
  }

  // The owner leaf is a private structural stand-in for each request resource, never authored request syntax.
  const errors = construction.validateFilter({ and: [shadow.condition] }, { ...admissionOptions, owner: true });
  issues.push(...errors.map(({ pointer, code }) => ({ pointer, code })));
  return issues.filter(
    (entry, index, all) =>
      all.findIndex((candidate) => candidate.pointer === entry.pointer && candidate.code === entry.code) === index,
  );
}

/** Apply released-filter expansion and grammar limits to the complete edited tree. */
export function conditionTreeAdmission(metadata: ConditionMetadata, options?: ConditionConstructionOptions) {
  return (condition: FilterDocument): boolean => constructionIssues(metadata, condition, options).length === 0;
}

/** Retain the authored tree, rather than persisting saved-filter expansion or interpreting Boolean truth. */
export function conditionAdmission(metadata: ConditionMetadata) {
  return (condition: FilterDocument | undefined, state: SearchLoaderDeps): ConditionIssue[] => {
    if (condition) {
      if ('saved' in condition && readGameGenreFilter(condition) && !gameGenreSelection({ ...state, condition }))
        return [{ pointer: CONDITION_POINTER, code: 'unsupported' }];
      // General Discovery requests wrap even a single condition in an AND group.
      const errors = constructionIssues(metadata, condition, { requestResources: true, inverse: true });
      if (errors.length) return errors.map(({ pointer, code }) => ({ pointer: `/filter${pointer}`, code }));
    }
    try {
      const request = discoveryRequest({ ...state, condition }, []);
      if (request.filter) parseFilter(request.filter);
    } catch (error) {
      if (error instanceof FilterError) {
        // Kind/resource request operands have native admission. Never erase or rewrite them to pass this parser.
        if (error.errors.some(({ code }) => code === 'unknown_field')) return [];
        return error.errors.map(({ pointer, code }) => ({ pointer: `/filter${pointer}`, code }));
      }
      // An existing opaque filter must still reach native admission unchanged.
    }
    return [];
  };
}

/** Every form edit resets hit continuation while retaining all other current URL predicates. */
export function conditionSearchState(
  state: SearchLoaderDeps,
  condition: FilterDocument | undefined,
  languages = state.languages,
): SearchLoaderDeps {
  return { ...state, condition, languages: languages?.length ? languages : undefined, cursor: undefined };
}

/** JSON Pointer ancestry, including a root group error, without matching sibling indices by prefix. */
export function conditionFieldIssues(issues: readonly ConditionIssue[], pointer: string): ConditionIssue[] {
  return issues.filter(
    (issue) =>
      issue.pointer === pointer || issue.pointer.startsWith(`${pointer}/`) || pointer.startsWith(`${issue.pointer}/`),
  );
}
