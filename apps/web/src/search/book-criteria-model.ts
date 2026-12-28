import { createFilterConstruction, type FilterDocument, type FilterRange } from '@rezics/filter';
import { catalogueIsbn } from '../books/catalogue/isbn-intake';
import type { ConditionMetadata } from './contracts/condition-metadata';
import type { CatalogueSearchPage } from './discovery';
import { conditionConceptProperty } from './condition-concept-model';
import { usesQueryTextOperators } from './query-text-operators';
import { isBookCatalogueSearch } from './search-request';
import type { SearchLoaderDeps } from './search-params';

export const bookCharacters = 'rezics:characterCount';
const bookWords = 'schema:wordCount';
export const bookChapters = 'rezics:chapterCount';
export const bookKeywords = 'schema:keywords';

/** Keep only item facts disclosed on this Book page, in first appearance order. */
export function collectionResultTags(page: CatalogueSearchPage, metadata: ConditionMetadata) {
  if (!metadata.digest || !bookFields('schema:Book', metadata)?.tags) return;
  const construction = createFilterConstruction(metadata);
  const seen = new Set<string>();
  const choices = [];
  for (const hit of page.subjects) {
    if (hit.type !== 'schema:Book') continue;
    for (const fact of hit.facts?.[bookKeywords] ?? []) {
      if (fact.kind !== 'item' || seen.has(fact.id)) continue;
      seen.add(fact.id);
      if (construction.validateFilter({ statement: { property: bookKeywords, in: [fact.id] } }).length) continue;
      choices.push({ value: fact.id, labels: fact.labels });
    }
  }
  return choices.length ? choices : undefined;
}

/** Only the complete bare NOT written by the Collection facet belongs to this control. */
export function excludedCollectionTag(condition: FilterDocument | undefined) {
  if (!condition || !('not' in condition) || !('statement' in condition.not)) return;
  const field = condition.not.statement;
  if (
    field.property === bookKeywords &&
    'in' in field &&
    field.in.length === 1 &&
    !field.concept &&
    !field.inverse &&
    !field.qualifiers
  )
    return field.in[0];
}

const bookCounts = [bookCharacters, bookWords, bookChapters] as const;
export type BookCount = (typeof bookCounts)[number];

export function isBookCount(property: string): property is BookCount {
  return bookCounts.some((key) => key === property);
}

export function bookCriteriaType(state: Pick<SearchLoaderDeps, 'type' | 'facets' | 'kinds'>) {
  const types = state.type ? [state.type] : (state.facets.type ?? state.kinds);
  const type = types?.length === 1 ? types[0] : undefined;
  if (type !== 'schema:Book' && type !== 'bf:Instance') return;
  if (state.kinds?.length && !state.kinds.includes(type)) return;
  return type;
}

/** Offer only fields released on the selected record. An Edition never borrows its Work's facts. */
export function bookFields(type: string | undefined, metadata: ConditionMetadata | undefined) {
  if (!metadata || (type !== 'schema:Book' && type !== 'bf:Instance')) return;
  const facets = metadata.types[type]?.facets;
  const counts = bookCounts.filter((key) => {
    const field = metadata.properties[key];
    return facets?.includes(key) && field?.datatype === 'quantity' && field.units?.includes('1');
  });
  const tags =
    type === 'schema:Book' &&
    facets?.includes(bookKeywords) &&
    conditionConceptProperty(metadata.properties[bookKeywords]);
  if (counts.length || tags) return { counts, tags };
}

export function isBookCountRange(range: FilterRange) {
  return (
    range.type !== 'time' &&
    range.unit === '1' &&
    (range.gte !== undefined || range.lte !== undefined) &&
    [range.gte, range.lte].every((bound) => bound === undefined || /^\d+$/.test(String(bound)))
  );
}

/** Offer a separate first-page link only if removing these controls alone restores the exact Book search. */
export function plainBookSearch(state: SearchLoaderDeps): SearchLoaderDeps | undefined {
  const { condition, ranges, ...plain } = state;
  if (
    !state.query.trim() ||
    state.cursor !== undefined ||
    catalogueIsbn(state.query) !== undefined ||
    (state.syntax && usesQueryTextOperators(state.query)) ||
    bookCriteriaType(state) !== 'schema:Book' ||
    !isBookCatalogueSearch(plain)
  )
    return;
  const counts = Object.entries(ranges ?? {});
  if (counts.some(([key, range]) => !isBookCount(key) || !isBookCountRange(range))) return;
  const selection = bookConditions(condition);
  if (condition && (!selection.tags.length || selection.other)) return;
  if (counts.length || selection.tags.length) return plain;
}

export type BookTag = {
  id: string;
  scheme: string;
  includeChildren: boolean;
  excluded: boolean;
};

function bookTag(clause: FilterDocument): BookTag | undefined {
  const leaf = 'not' in clause ? clause.not : clause;
  if (!('statement' in leaf)) return;
  const field = leaf.statement;
  if (
    field.property !== bookKeywords ||
    !('in' in field) ||
    field.in.length !== 1 ||
    !field.in[0] ||
    !field.concept ||
    field.inverse ||
    field.qualifiers?.length
  )
    return;
  return {
    id: field.in[0],
    scheme: field.concept.scheme,
    includeChildren: field.concept.includeChildren === true,
    excluded: 'not' in clause,
  };
}

function conjunction(clauses: readonly FilterDocument[]): FilterDocument | undefined {
  return clauses.length > 1 ? { and: clauses } : clauses[0];
}

/** A direct child of AND can be removed independently. Never distribute across OR, NOT or a saved reference. */
export function bookConditions(condition: FilterDocument | undefined) {
  const clauses = condition ? ('and' in condition ? condition.and : [condition]) : [];
  const tags = clauses.flatMap((clause, index) => {
    const tag = bookTag(clause);
    return tag ? [{ ...tag, index, clause }] : [];
  });
  const matches = (tag: Omit<BookTag, 'excluded'>) =>
    tags.filter(
      (entry) => entry.id === tag.id && entry.scheme === tag.scheme && entry.includeChildren === tag.includeChildren,
    );
  const matching = (tag: Omit<BookTag, 'excluded'>) => {
    const entries = matches(tag);
    return entries.every((entry) => entry.excluded === entries[0]?.excluded) ? entries[0] : undefined;
  };
  return {
    tags,
    matching,
    other: conjunction(clauses.filter((clause) => !bookTag(clause))),
    without(index: number) {
      return conjunction(clauses.filter((_, at) => at !== index));
    },
    onlyTags: conjunction(tags.map(({ clause }) => clause)),
    add(tag: BookTag): FilterDocument {
      const leaf = {
        statement: {
          property: bookKeywords,
          in: [tag.id],
          concept: { scheme: tag.scheme, ...(tag.includeChildren && { includeChildren: true }) },
        },
      };
      const next = tag.excluded ? { not: leaf } : leaf;
      const previous = matches(tag);
      if (!previous.length) return conjunction([...clauses, next])!;
      // One direction per exact meaning. Imported repeats must not leave a contradictory sibling.
      const positions = new Set(previous.map((entry) => entry.index));
      return conjunction(
        clauses.flatMap((clause, index) =>
          index === previous[0]!.index ? [next] : positions.has(index) ? [] : [clause],
        ),
      )!;
    },
  };
}
