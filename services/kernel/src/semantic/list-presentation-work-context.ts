import {
  createReleasedRelationDirectionResolver,
  releaseDigest,
  type Release,
  type ReleasedRelationDirectionResolver,
} from '@rezics/definitions';
import { ABOUT_POST, aboutTranslations } from '@rezics/definitions/about-post';
import { pickLanguage, subjectOriginalLanguage } from '@rezics/composition';
import { hasVerifiedReleaseDigest } from './definition-release-read.ts';
import {
  bookCardFactOrder,
  EDITION_CARD_PROPERTIES,
  readNativeCalendarDate,
  searchFactKind,
  WORK_EDITION_FACTS,
} from '@rezics/filter';
import { BOOK_TOPIC_PROPERTIES } from './book-topics.ts';
import { isPointQuantity } from './search-quantity.ts';
import type {
  CopyWorkListPresentationOptions,
  CopyWorkSearchEvidencePort,
  CopyWorkWorkContext,
  CopyWorkWorkKind,
  CopyWorkWorkQualifier,
  CopyWorkWorkStatement,
  CopyWorkWorkValue,
  SubjectIntroduction,
} from './copy-work-reader-port.ts';
import type { FactRow } from './item.ts';

export type WorkGroup = 'creators' | 'relations' | 'dates';
type CurrentWorkContext = Extract<CopyWorkWorkContext, { state: 'current' }>;
export type WorkPlan = {
  kind: CopyWorkWorkKind;
  creators: string[];
  relations: string[];
  dates: string[];
};
const association = new Set(['order', 'derivation', 'world', 'membership', 'association']);
const verifiedDirections = new WeakMap<Release, ReleasedRelationDirectionResolver>();

/** Only the Definitions reader's verified immutable bodies can share this property index. */
export function workDirections(release: Release, digest?: string): ReleasedRelationDirectionResolver {
  const cached = verifiedDirections.get(release);
  if (cached && (digest === undefined || cached.release === digest)) return cached;
  const pin = digest ?? releaseDigest(release);
  const directions = createReleasedRelationDirectionResolver(release, pin);
  if (hasVerifiedReleaseDigest(release, pin)) verifiedDirections.set(release, directions);
  return directions;
}

/** Semantic identities are the released terms, never a label/name heuristic or an inverse inference. */
export function listWorkPlan(
  release: Release,
  typeId: string,
  evidence: CopyWorkSearchEvidencePort,
  directionResolver?: ReleasedRelationDirectionResolver,
): WorkPlan | undefined {
  const type = release.types[typeId];
  if (!type) return undefined;
  const identities = [typeId, ...type.bases];
  if (!identities.includes('schema:CreativeWork')) return undefined;
  const resolve = directionResolver ?? workDirections(release);
  const kind = evidence.workContext.kind(identities);
  const properties = type.properties;
  return {
    kind,
    creators: properties.filter(
      (id) =>
        release.properties[id]?.relation?.group === 'credit' &&
        resolve.resolve(typeId, id, 'forward').state === 'admitted',
    ),
    relations: properties.filter(
      (id) =>
        association.has(release.properties[id]?.relation?.group ?? '') &&
        resolve.resolve(typeId, id, 'forward').state === 'admitted',
    ),
    dates: properties.filter((id) => release.properties[id]?.datatype === 'time'),
  };
}

type ListPlan = { properties: string[]; work?: WorkPlan; bookFacts?: string[]; workEdition?: true };

const counts = ['rezics:characterCount', 'rezics:chapterCount', 'schema:wordCount'];

function bookConcept(release: Release, type: string, id: string) {
  const definition = release.types[type]!;
  const field = release.properties[id];
  return (
    definition.properties.includes(id) &&
    definition.facets.includes(id) &&
    field?.datatype === 'wikibase-item' &&
    field.relation?.group === 'classification' &&
    field.targets?.length === 1 &&
    field.targets[0] === 'skos:Concept' &&
    !field.disclosure
  );
}

/** Each clue must be a public facet of the Edition in the current release. */
function editionFacts(release: Release, candidates: readonly string[]) {
  const definition = release.types['bf:Instance']!;
  return candidates.filter((id) => {
    if (id === 'wdt:P437') return bookConcept(release, 'bf:Instance', id);
    const field = release.properties[id];
    if (!definition.properties.includes(id) || !definition.facets.includes(id) || !field || field.disclosure)
      return false;
    if (id === 'schema:publisher' || id === 'schema:translator')
      return field.datatype === 'wikibase-item' && field.relation?.group === 'credit' && !!field.targets?.length;
    return !field.relation && searchFactKind(field) === (id === 'schema:inLanguage' ? 'code' : 'time');
  });
}

/** Keep identity and date first. Only this holder's released scalar slots can supply a count. */
function bookSearchFacts(release: Release, type: string, ranges: readonly string[], choices = false) {
  if (type !== 'schema:Book' && type !== 'bf:Instance') return;
  const definition = release.types[type];
  const keys = definition?.listPresentation?.keyFacts;
  if (!definition || !keys?.length) return;
  const available = counts.filter((id) => {
    const property = release.properties[id];
    return (
      definition.properties.includes(id) &&
      property?.datatype === 'quantity' &&
      !property.multivalued &&
      !property.relation &&
      !property.disclosure &&
      property.minimum === 0 &&
      property.units?.length === 1 &&
      property.units[0] === '1'
    );
  });
  const cue = type === 'schema:Book' ? 'schema:genre' : 'schema:inLanguage';
  const field = release.properties[cue];
  const released =
    choices &&
    (cue === 'schema:genre'
      ? bookConcept(release, type, cue)
      : field &&
        !field.disclosure &&
        !field.relation &&
        definition.properties.includes(cue) &&
        definition.facets.includes(cue) &&
        searchFactKind(field) === 'code');
  return bookCardFactOrder(
    keys.filter((id) => !counts.includes(id) || available.includes(id)),
    available,
    ranges,
    released ? cue : undefined,
  );
}

export function bookCountFact(property: string) {
  return counts.includes(property);
}

/** Reuse the same released property selection for the opening and closing observations. */
export function createListWorkPlanner(
  release: Release,
  digest: string,
  evidence: CopyWorkSearchEvidencePort,
  options: CopyWorkListPresentationOptions,
) {
  const { recommendation, workContext, bookCounts } = options;
  const resolver = workContext || recommendation === 'authors' ? workDirections(release, digest) : undefined;
  const plans = new Map<string, ListPlan>();
  const plan = (type: string): ListPlan => {
    const definition = release.types[type]!;
    if (options.bookCardDetails) {
      if (
        options.bookCardDetails.kind === 'results' &&
        type === 'bf:Instance' &&
        definition.listPresentation?.keyFacts.length
      ) {
        const properties = editionFacts(release, EDITION_CARD_PROPERTIES);
        return { properties, bookFacts: properties, workEdition: true };
      }
      if (type !== 'schema:Book') return { properties: [], bookFacts: [] };
      const properties = BOOK_TOPIC_PROPERTIES.filter(
        (id) =>
          (options.bookCardDetails?.kind === 'preview' || id === 'schema:keywords') && bookConcept(release, type, id),
      );
      return { properties, bookFacts: properties };
    }
    if (recommendation === 'introductions') {
      const about = release.properties[ABOUT_POST];
      const properties =
        about?.datatype === 'monolingualtext' && about.multivalued && definition.properties.includes(ABOUT_POST)
          ? [ABOUT_POST, 'schema:name', 'schema:inLanguage'].filter((id) => definition.properties.includes(id))
          : [];
      return { properties };
    }
    const work = resolver && listWorkPlan(release, type, evidence, resolver);
    if (recommendation === 'authors') {
      if (!work) return { properties: [] };
      const creators = work.creators.filter((id) => id === 'schema:author');
      const bookFacts =
        type === 'schema:Book' && bookConcept(release, type, 'schema:keywords') ? ['schema:keywords'] : [];
      return {
        properties: [...creators, ...bookFacts],
        work: { kind: work.kind, creators, relations: [], dates: [] },
        bookFacts,
      };
    }
    if (
      type === 'bf:Instance' &&
      options.bookChoices === 'workEditions' &&
      definition.listPresentation?.keyFacts.length
    ) {
      const bookFacts = editionFacts(release, WORK_EDITION_FACTS);
      // Read each item field independently without pushing a later publisher ahead of the first credits.
      return {
        properties: work ? [...new Set([...work.creators, ...work.relations, ...work.dates, ...bookFacts])] : bookFacts,
        ...(work && { work }),
        bookFacts,
        workEdition: true,
      };
    }
    const bookFacts = bookCounts && bookSearchFacts(release, type, bookCounts, options.bookChoices === 'catalogue');
    const properties = bookFacts ?? [...(definition.listPresentation?.keyFacts ?? [])];
    return {
      properties: work ? [...new Set([...properties, ...work.creators, ...work.relations, ...work.dates])] : properties,
      ...(work && { work }),
      ...(bookFacts && { bookFacts }),
    };
  };
  function lookup(type: string): ListPlan {
    if (!plans.has(type)) plans.set(type, plan(type));
    return plans.get(type)!;
  }
  return Object.assign(lookup, {
    bookCardDetails: options.bookCardDetails,
    bookChoices: Boolean(options.bookChoices),
    feedWorks: recommendation === 'authors',
  });
}

/** Only a selected global placement supplies a pin. A mention or thread cannot substitute for it. */
export function subjectIntroduction(
  facts: readonly FactRow[],
  withheld: ReadonlySet<string>,
  languages: readonly string[] | undefined,
): SubjectIntroduction | undefined {
  if (withheld.has(ABOUT_POST)) return;
  const translations = aboutTranslations(
    facts.flatMap((fact) =>
      fact.property === ABOUT_POST ? [{ candidate: fact.statement_id, statement: fact.body }] : [],
    ),
  );
  if (!translations?.size) return;
  const rows = (property: string) =>
    withheld.has(property) ? [] : facts.filter((fact) => fact.property === property).map((fact) => fact.body);
  const original = subjectOriginalLanguage({
    'schema:name': rows('schema:name'),
    'schema:inLanguage': rows('schema:inLanguage'),
  });
  const available = new Set([...translations.keys()].map((tag) => tag.split('-')[0]!.toLowerCase()));
  const locale = languages?.find((tag) => available.has(tag.split('-')[0]!.toLowerCase())) ?? languages?.[0] ?? 'en';
  const language = pickLanguage(translations.keys(), locale, original);
  const target = language && translations.get(language);
  if (target) return { postId: target.postId, revisionId: target.revisionId, language: target.language };
}

/** Released selected outgoing credit properties. Credit search uses this list, never a role roster. */
export function workCreditProperties(
  release: Release,
  typeId: string,
  evidence: CopyWorkSearchEvidencePort,
  directionResolver?: ReleasedRelationDirectionResolver,
): readonly string[] {
  return listWorkPlan(release, typeId, evidence, directionResolver)?.creators ?? [];
}
const record = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value);
type PendingValue =
  | Exclude<CopyWorkWorkValue, { state: 'value'; kind: 'item' }>
  | { state: 'value'; kind: 'item'; id: string };
type PendingStatement = Omit<CopyWorkWorkStatement, 'value' | 'qualifiers'> & {
  value: PendingValue;
  qualifiers:
    | { state: 'empty' }
    | { state: 'unsupported' }
    | { state: 'unavailable'; reason: 'limit' }
    | { state: 'current'; items: { property: CopyWorkWorkStatement['property']; value: PendingValue }[] };
};
export type WorkDraft = {
  type: CurrentWorkContext['type'];
  kind: CurrentWorkContext['kind'];
  sections: Record<
    WorkGroup,
    | { state: 'empty' }
    | { state: 'withheld' }
    | { state: 'unsupported' }
    | { state: 'unavailable'; reason: 'limit' | 'native' }
    | { state: 'current'; items: PendingStatement[] }
  >;
};

export function workLabels(
  labels: Record<string, string>,
  languages: readonly string[] | undefined,
  evidence: CopyWorkSearchEvidencePort,
) {
  return evidence.chooseTexts(
    Object.entries(labels).map(([language, value]) => ({ language, value })),
    languages ?? ['en'],
    undefined,
  );
}
function term(
  release: Release,
  id: string,
  languages: readonly string[] | undefined,
  evidence: CopyWorkSearchEvidencePort,
  type = false,
) {
  return {
    id,
    labels: workLabels((type ? release.types[id] : release.properties[id])?.labels ?? {}, languages, evidence),
  };
}
function valueOf(raw: unknown, property: string, release: Release, evidence: CopyWorkSearchEvidencePort): PendingValue {
  if (!record(raw)) return { state: 'unsupported' };
  if (raw.type === 'somevalue' || raw.type === 'novalue') return { state: raw.type };
  if (raw.type !== 'value') return { state: 'unsupported' };
  const definition = release.properties[property];
  const content = raw.content;
  switch (definition?.datatype) {
    case 'wikibase-item':
      return typeof content === 'string' ? { state: 'value', kind: 'item', id: content } : { state: 'unsupported' };
    case 'time': {
      const date = readNativeCalendarDate(content);
      return date ? { state: 'value', kind: 'time', calendar: 'gregorian', ...date } : { state: 'unsupported' };
    }
    case 'string':
      return typeof content === 'string' &&
        new TextEncoder().encode(content).byteLength <= evidence.workContext.limits.labelBytes
        ? { state: 'value', kind: 'text', text: content }
        : { state: 'unsupported' };
    case 'quantity':
      return record(content) &&
        typeof content.amount === 'string' &&
        typeof content.unit === 'string' &&
        /^[+-](?:0|[1-9]\d*)(?:\.\d+)?$/.test(content.amount) &&
        content.amount.length <= 256 &&
        content.unit.length <= 256 &&
        isPointQuantity(content.amount, content)
        ? { state: 'value', kind: 'quantity', amount: content.amount, unit: content.unit }
        : { state: 'unsupported' };
    default:
      return { state: 'unsupported' };
  }
}

/** One originating candidate/revision, including that candidate's own qualifiers and explicit non-values. */
function statementOf(
  id: string,
  fact: FactRow,
  release: Release,
  evidence: CopyWorkSearchEvidencePort,
  languages?: readonly string[],
): PendingStatement | null {
  const body = fact.body;
  if (
    !record(body) ||
    !fact.statement_id ||
    !fact.property ||
    !fact.fact_release ||
    !fact.fact_revision ||
    (body.rank !== 'normal' && body.rank !== 'preferred')
  )
    return null;
  const definition = release.properties[fact.property];
  const rawQualifiers = Array.isArray(body.qualifiers) ? body.qualifiers : [];
  const qualifiers: PendingStatement['qualifiers'] =
    rawQualifiers.length > evidence.workContext.limits.qualifiers
      ? { state: 'unavailable', reason: 'limit' }
      : !rawQualifiers.length
        ? { state: 'empty' }
        : rawQualifiers.some(
              (raw) =>
                !record(raw) || typeof raw.property !== 'string' || !definition?.qualifiers.includes(raw.property),
            )
          ? { state: 'unsupported' }
          : {
              state: 'current',
              items: rawQualifiers.map((raw) => ({
                property: term(release, raw.property, languages, evidence),
                value: valueOf(raw.value, raw.property, release, evidence),
              })),
            };
  return {
    statementId: fact.statement_id,
    sourceId: id,
    direction: 'outgoing',
    property: term(release, fact.property, languages, evidence),
    revision: fact.fact_revision,
    release: fact.fact_release,
    rank: body.rank,
    value: valueOf(body.value, fact.property, release, evidence),
    qualifiers,
  };
}

export function prepareListWorkContext(
  id: string,
  type: string,
  release: Release,
  facts: readonly FactRow[],
  withheld: ReadonlySet<string>,
  evidence: CopyWorkSearchEvidencePort,
  languages?: readonly string[],
  planForType?: (type: string) => ListPlan,
): WorkDraft | undefined {
  const plan = planForType ? planForType(type).work : listWorkPlan(release, type, evidence);
  if (!plan) return undefined;
  const sections = Object.fromEntries(
    (['creators', 'relations', 'dates'] as const).map((group) => {
      const properties = plan[group];
      if (!properties.length) return [group, { state: 'unsupported' }];
      if (properties.some((property) => withheld.has(property))) return [group, { state: 'withheld' }];
      const candidates = facts
        .filter(
          (fact) =>
            properties.includes(fact.property!) &&
            record(fact.body) &&
            (fact.body.rank === 'normal' || fact.body.rank === 'preferred'),
        )
        .slice(0, evidence.workContext.limits.lookahead);
      const items = candidates.map((fact) => statementOf(id, fact, release, evidence, languages));
      if (items.some((entry) => entry?.qualifiers.state === 'unavailable'))
        return [group, { state: 'unavailable', reason: 'native' }];
      if (items.some((entry) => !entry)) return [group, { state: 'unavailable', reason: 'limit' }];
      return [group, items.length ? { state: 'current', items } : { state: 'empty' }];
    }),
  ) as WorkDraft['sections'];
  return { type: term(release, type, languages, evidence, true), kind: plan.kind, sections };
}
export function listWorkTargets(draft: WorkDraft | undefined): string[] {
  if (!draft) return [];
  const ids: string[] = [];
  const add = (value: PendingValue) => {
    if (value.state === 'value' && value.kind === 'item') ids.push(value.id);
  };
  for (const section of Object.values(draft.sections)) {
    if (section.state !== 'current') continue;
    for (const entry of section.items) {
      add(entry.value);
      if (entry.qualifiers.state === 'current') for (const qualifier of entry.qualifiers.items) add(qualifier.value);
    }
  }
  return ids;
}
export type WorkTarget = { id: string; type: string; labels: Record<string, string> } | { state: 'unavailable' };

/** Denied targets withhold the entire section, including lookahead. No concealed identity or count escapes. */
export function finishListWorkContext(
  id: string,
  draft: WorkDraft | undefined,
  targets: ReadonlyMap<string, WorkTarget | null>,
  release: Release,
  evidence: CopyWorkSearchEvidencePort,
  languages?: readonly string[],
): CopyWorkWorkContext | undefined {
  if (!draft) return undefined;
  const fill = (value: PendingValue): CopyWorkWorkValue | null | 'unavailable' => {
    if (value.state !== 'value' || value.kind !== 'item') return value;
    const target = targets.get(value.id);
    if (target && 'state' in target) return 'unavailable';
    return target
      ? {
          state: 'value',
          kind: 'item',
          id: target.id,
          originalId: value.id,
          type: term(release, target.type, languages, evidence, true),
          labels: workLabels(target.labels, languages, evidence),
        }
      : null;
  };
  const sections = Object.fromEntries(
    (['creators', 'relations', 'dates'] as const).map((group) => {
      const section = draft.sections[group];
      if (section.state !== 'current') return [group, section];
      const items: CopyWorkWorkStatement[] = [];
      for (const entry of section.items) {
        const value = fill(entry.value);
        if (value === 'unavailable') return [group, { state: 'unavailable', reason: 'native' }];
        if (!value) return [group, { state: 'withheld' }];
        let qualifiers: CopyWorkWorkStatement['qualifiers'];
        if (entry.qualifiers.state !== 'current') qualifiers = entry.qualifiers;
        else {
          const items: CopyWorkWorkQualifier[] = [];
          for (const qualifier of entry.qualifiers.items) {
            const value = fill(qualifier.value);
            if (value === 'unavailable') return [group, { state: 'unavailable', reason: 'native' }];
            if (!value) return [group, { state: 'withheld' }];
            items.push({ property: qualifier.property, value });
          }
          qualifiers = { state: 'current', items };
        }
        items.push({ ...entry, value, qualifiers });
      }
      return [
        group,
        {
          state: 'current',
          items: items.slice(0, evidence.workContext.limits.entries),
          overflow: items.length > evidence.workContext.limits.entries,
        },
      ];
    }),
  ) as Pick<CurrentWorkContext, WorkGroup>;
  const context: CurrentWorkContext = {
    state: 'current',
    subjectId: id,
    type: draft.type,
    kind: draft.kind,
    ...sections,
  };
  // Bounds apply to actual UTF-8 serialized bytes, including labels and qualifications.
  const strings: string[] = [];
  const collect = (value: unknown): void => {
    if (typeof value === 'string') strings.push(value);
    else if (Array.isArray(value)) value.forEach(collect);
    else if (record(value)) Object.values(value).forEach(collect);
  };
  collect(context);
  return strings.some((value) => new TextEncoder().encode(value).byteLength > evidence.workContext.limits.labelBytes) ||
    evidence.workContext.bytes(context) > evidence.workContext.limits.hitBytes
    ? { state: 'unavailable', reason: 'response_limit' }
    : context;
}
