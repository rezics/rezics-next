import { searchFactKind, type CalendarDate, type FilterRelease, type EDITION_CARD_PROPERTIES } from '@rezics/filter';
import { ProblemError, type FieldErrorCode } from '../http/problem-error.ts';
import { disclosedBookQualifier } from '../semantic/book-topics.ts';
import { chooseTexts } from './disclosure/admission.ts';
export { chooseTexts } from './disclosure/admission.ts';
import { discloseFacetValues } from './facets.ts';
import type { IndexedSubject, SubjectSource } from './source.ts';
import type { MatchEvidence } from './match-evidence.ts';

export type HitOptions = {
  descriptions: boolean;
  languages?: readonly string[];
  properties?: readonly string[];
  matchEvidence?: MatchEvidence;
};
export type Fact =
  | { kind: 'item'; id: string; labels: Record<string, string> }
  | ({ kind: 'time' } & CalendarDate)
  | { kind: 'quantity'; amount: string; unit: string }
  | { kind: 'code'; value: string };
export type CardItem = Extract<Fact, { kind: 'item' }>;
export type EditionDetails = Partial<Record<(typeof EDITION_CARD_PROPERTIES)[number], CardItem>>;
export type SearchHit = {
  id: string;
  type: string;
  labels: Record<string, string>;
  descriptions?: Record<string, string>;
  facts?: Record<string, Fact[]>;
  bookTags?: CardItem[];
  editionDetails?: EditionDetails;
  matchEvidence?: MatchEvidence;
};

export const LANGUAGE = /^[A-Za-z]{2,3}(?:-[A-Za-z0-9]{1,8})*$/;
const hitLanguages = 8;
const isHitLanguage = (tag: string) => tag.length <= 35 && LANGUAGE.test(tag);

/** HTTP language ranges are preferences. Only send usable, distinct tags to the strict Search API. */
export function hitLanguagePreferences(ranges: readonly string[]) {
  const languages = [...new Set(ranges.filter(isHitLanguage))].slice(0, hitLanguages);
  return languages.length ? { languages } : {};
}
const DESCRIPTION_LIMIT = 200;
const FACTS_PER_PROPERTY = 3;
const graphemes = new Intl.Segmenter(undefined, { granularity: 'grapheme' });

function invalid(pointer: string, code: FieldErrorCode): never {
  throw new ProblemError('invalid_request', { errors: [{ pointer, code }] });
}

/** Shared result-slot admission for the legacy and opt-in discovery representations. */
export function validateSearchLimit(value: unknown): number {
  const limit = value === undefined ? 20 : value;
  if (typeof limit !== 'number' || !Number.isInteger(limit) || limit < 1 || limit > 100)
    invalid('/limit', 'out_of_range');
  return limit;
}

/** Checks the opt-in hit fields; reports the first failing element only. */
export function validateHitOptions(request: {
  descriptions?: unknown;
  languages?: unknown;
  properties?: unknown;
}): HitOptions {
  const { descriptions, languages, properties } = request;
  if (descriptions !== undefined && typeof descriptions !== 'boolean') invalid('/descriptions', 'invalid_type');
  const options: HitOptions = { descriptions: descriptions === true };
  if (languages !== undefined) {
    if (!Array.isArray(languages)) invalid('/languages', 'invalid_type');
    if (languages.length < 1 || languages.length > hitLanguages) invalid('/languages', 'out_of_range');
    const seen = new Set<string>();
    languages.forEach((tag: unknown, index) => {
      if (typeof tag !== 'string') invalid(`/languages/${index}`, 'invalid_type');
      if (!isHitLanguage(tag) || seen.has(tag)) invalid(`/languages/${index}`, 'invalid_format');
      seen.add(tag);
    });
    options.languages = languages as string[];
  }
  if (properties !== undefined) {
    if (!Array.isArray(properties)) invalid('/properties', 'invalid_type');
    if (properties.length < 1 || properties.length > 4) invalid('/properties', 'out_of_range');
    const seen = new Set<string>();
    properties.forEach((key: unknown, index) => {
      if (typeof key !== 'string') invalid(`/properties/${index}`, 'invalid_type');
      if (seen.has(key)) invalid(`/properties/${index}`, 'invalid_format');
      seen.add(key);
    });
    options.properties = properties as string[];
  }
  return options;
}

/** Every requested property must be an item, time, quantity or code property of the active release. */
export function admitProperties(properties: readonly string[], release: FilterRelease): void {
  properties.forEach((key, index) => {
    const definition = Object.hasOwn(release.properties, key) ? release.properties[key] : undefined;
    if (searchFactKind(definition)) return;
    throw new ProblemError('unsupported_query', { errors: [{ pointer: `/properties/${index}`, code: 'unsupported' }] });
  });
}

/** At most 200 grapheme clusters: a longer text keeps 199, drops trailing white realm and ends with an ellipsis. */
function cut(value: string): string {
  if (value.length <= DESCRIPTION_LIMIT) return value;
  let count = 0;
  let keep = 0;
  for (const { index } of graphemes.segment(value)) {
    if (count === DESCRIPTION_LIMIT) return `${value.slice(0, keep).trimEnd()}…`;
    if (count === DESCRIPTION_LIMIT - 1) keep = index;
    count++;
  }
  return value;
}

function originalLanguage(subject: IndexedSubject): string | undefined {
  return subject.statements.find(({ property }) => property === 'schema:inLanguage')?.value;
}

export function projectHit(
  subject: IndexedSubject,
  options: HitOptions & { matchEvidence: MatchEvidence },
): SearchHit & { matchEvidence: MatchEvidence };
export function projectHit(subject: IndexedSubject, options: HitOptions): SearchHit;
export function projectHit(subject: IndexedSubject, { descriptions, languages, matchEvidence }: HitOptions): SearchHit {
  const original = originalLanguage(subject);
  return {
    id: subject.id,
    type: subject.type,
    labels: chooseTexts(subject.labels, languages, original),
    ...(descriptions ? { descriptions: chooseTexts(subject.descriptions, languages, original, cut) } : {}),
    ...(matchEvidence === undefined ? {} : { matchEvidence }),
  };
}

type Pending = Exclude<Fact, { kind: 'item' }> | { kind: 'item'; id: string };

/** The first distinct values of each requested property, in statement order. */
export function pendingFacts(
  subject: Pick<IndexedSubject, 'statements'>,
  properties: readonly string[],
): Map<string, Pending[]> {
  const kept = new Map<string, { values: Pending[]; seen: Set<string> }>(
    properties.map((property) => [property, { values: [], seen: new Set() }]),
  );
  for (const { property, value, facet, qualifiers } of subject.statements) {
    const entry = facet && kept.get(property);
    if (
      !facet ||
      facet.kind === 'quantity-unproven' ||
      facet.kind === 'time-unproven' ||
      !entry ||
      entry.seen.size === FACTS_PER_PROPERTY
    )
      continue;
    const fact: Pending =
      facet.kind === 'item'
        ? { kind: 'item', id: value }
        : facet.kind === 'time'
          ? {
              kind: 'time',
              year: facet.year,
              ...(facet.month === undefined ? {} : { month: facet.month }),
              ...(facet.day === undefined ? {} : { day: facet.day }),
            }
          : facet.kind === 'quantity'
            ? { kind: 'quantity', amount: facet.amount, unit: facet.unit }
            : { kind: 'code', value };
    const key = JSON.stringify(fact);
    if (entry.seen.has(key)) continue;
    entry.seen.add(key);
    // Explicit card facts lose their qualifiers. A withheld tag consumes its place in the prefix.
    if (
      property === 'schema:keywords' &&
      (fact.kind !== 'item' || qualifiers?.some((part) => !disclosedBookQualifier(part.property, part.value)))
    )
      continue;
    entry.values.push(fact);
  }
  return new Map([...kept].map(([property, { values }]) => [property, values]));
}

/**
 * Facts of every hit in subject order. Title cards supply targets disclosed in the same cut
 * and recheck them on close. Otherwise read the page's distinct item targets together.
 * Dropping a withheld target never admits another value in its place.
 */
export async function projectFacts(
  source: SubjectSource,
  subjects: readonly IndexedSubject[],
  properties: readonly string[],
  languages: readonly string[] | undefined,
  cardTargets?: ReadonlyMap<string, IndexedSubject>,
): Promise<Record<string, Fact[]>[]> {
  const lists = subjects.map((subject) => pendingFacts(subject, properties));
  const targets = new Set<string>();
  for (const list of lists)
    for (const values of list.values()) for (const value of values) if (value.kind === 'item') targets.add(value.id);
  const visible =
    cardTargets ?? (targets.size ? await discloseFacetValues(source, [...targets]) : new Map<string, IndexedSubject>());
  return lists.map((list) =>
    Object.fromEntries(
      [...list].map(([property, values]) => [
        property,
        values.flatMap((value): Fact[] => {
          if (value.kind !== 'item') return [value];
          const target = visible.get(value.id);
          if (!target || (property === 'schema:keywords' && target.type !== 'skos:Concept')) return [];
          const labels = chooseTexts(target.labels, languages, originalLanguage(target));
          if (property === 'schema:keywords' && !Object.values(labels).some((label) => label.trim())) return [];
          return [{ kind: 'item', id: value.id, labels }];
        }),
      ]),
    ),
  );
}

export type RevalidatedHit = Readonly<{ subject: IndexedSubject; hit: SearchHit }>;

/**
 * Final displayed fields after nested facet or label reads. Hidden, taken-down and redirected
 * subjects drop; withheld statements disappear from the current snapshot.
 *
 * Cost
 * - Touches: one grouped current Source read of accepted hit ids, then the existing fact-target
 *   disclosure for requested item properties.
 * - Bound: at most 100 hits and four properties, in 256-key Source batches. No engine read.
 * - Growth check: `test/search/query-privacy-page.test.ts` covers hydration reduction and nested
 *   label revalidation.
 */
export async function revalidateProjectedHits(
  source: SubjectSource,
  subjects: readonly IndexedSubject[],
  options: HitOptions,
): Promise<Map<string, RevalidatedHit>> {
  if (subjects.length > 100) throw new RangeError('Current hit revalidation admits at most 100 subjects');
  const visible = await discloseFacetValues(
    source,
    subjects.map((subject) => subject.id),
  );
  const current: IndexedSubject[] = [];
  for (const subject of subjects) {
    const next = visible.get(subject.id);
    if (next) current.push(next);
  }
  const facts =
    options.properties && options.properties.length
      ? await projectFacts(source, current, options.properties, options.languages)
      : current.map(() => undefined);
  const disclosed = new Map<string, RevalidatedHit>();
  current.forEach((subject, index) => {
    const projected = projectHit(subject, options);
    const page = facts[index];
    disclosed.set(subject.id, {
      subject,
      hit: page && Object.keys(page).length ? { ...projected, facts: page } : projected,
    });
  });
  return disclosed;
}
