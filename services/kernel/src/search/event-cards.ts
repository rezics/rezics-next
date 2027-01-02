import { chooseLabel } from '@rezics/definitions';
import {
  EVENT_LIMITS,
  EVENT_TEMPORAL_PROPERTIES,
  eventDateMatches,
  isEventSourceUrl,
  readNativeSpoilerLevel,
  type EventCard,
  type EventCriteria,
  type EventDate,
  type EventRelation,
  type EventSource,
  type EventTarget,
} from '@rezics/filter';
import type { SelectedEvent } from '../semantic/index.ts';
import type { EventPlan } from './event-admission.ts';
import { resolveEventDate } from './event-projection.ts';
import type { IndexedSubject, LanguageValue } from './source.ts';

type Statement = SelectedEvent['statements'][string][number];
type Snak = Pick<Statement, 'property' | 'value'>;
type Term = Readonly<Record<string, string>>;

function label(values: Term | undefined, languages: readonly string[], limit: number = EVENT_LIMITS.label) {
  if (!values) return;
  const text = chooseLabel(values, languages)?.value;
  return text && text.trim() && text.length <= limit ? text : undefined;
}

function assertion(snak: Snak) {
  return { property: snak.property.id, content: snak.value.type === 'value' ? snak.value.content : undefined };
}

export function selectedEventDate(event: SelectedEvent) {
  return resolveEventDate(
    EVENT_TEMPORAL_PROPERTIES.flatMap((property) =>
      (event.statements[property] ?? []).map((statement) => ({
        ...assertion(statement),
        qualifiers: statement.qualifiers.map(assertion),
      })),
    ),
  );
}

/** The target is subject to its own disclosure point. The caller's date range only narrows the primary Events. */
export function visibleEventLink(target: SelectedEvent, criteria: EventCriteria) {
  const date = selectedEventDate(target);
  return date !== undefined && eventDateMatches(date, criteria.axis === 'story' ? criteria : { axis: 'calendar' });
}

function textValues(values: Term): LanguageValue[] {
  return Object.entries(values).map(([language, value]) => ({ language, value }));
}

/** Only reader-selected terms reach the analyzer. Neither foreign labels nor citation text can match the Event. */
export function eventText(event: SelectedEvent): IndexedSubject {
  return {
    id: event.id,
    type: event.type,
    redirect: null,
    visibility: 'visible',
    securityRevision: event.revision,
    labels: textValues(event.labels),
    aliases: Object.entries(event.aliases ?? {}).flatMap(([language, values]) =>
      values.map((value) => ({ language, value })),
    ),
    descriptions: textValues(event.descriptions),
    statements: ['schema:name', 'schema:alternateName'].flatMap((property) =>
      (event.statements[property] ?? []).flatMap((row) => {
        const { content } = assertion(row);
        return row.rank !== 'deprecated' &&
          content &&
          typeof content === 'object' &&
          'text' in content &&
          typeof content.text === 'string' &&
          'language' in content &&
          typeof content.language === 'string'
          ? [{ property, value: content.text, language: content.language }]
          : [];
      }),
    ),
  };
}

function safeSource(input: unknown): Pick<EventSource, 'url' | 'label'> | undefined {
  if (!isEventSourceUrl(input) || /[\u0000-\u001f\u007f]/.test(input)) return;
  const source = new URL(input);
  if (!source.hostname || source.hostname.length > EVENT_LIMITS.label || source.href.length > EVENT_LIMITS.url) return;
  return { label: source.hostname, url: source.href };
}

export type EventEvidence = {
  id: string;
  type: string;
  date: EventDate;
  name: string;
  description?: string;
  relations: EventRelation[];
  sources: EventSource[];
};

/** A requested role and participant must come from the same selected assertion. */
export function eventEvidence(
  plan: EventPlan,
  event: SelectedEvent,
  date: EventDate,
  visibleLinks: ReadonlySet<string>,
): EventEvidence | undefined {
  const { languages, types, properties, extensions } = plan;
  const name = label(event.labels, languages);
  if (!name) return;
  const description = label(event.descriptions, languages, EVENT_LIMITS.description);
  const relations: EventRelation[] = [];
  const sources = new Map<string, EventSource>();

  function target(value: unknown): EventTarget | undefined {
    if (typeof value !== 'string') return;
    const related = event.related[value];
    if (!related || (types.has(related.type) && !visibleLinks.has(value))) return;
    const name = label(related.labels, languages);
    return name ? { subjectId: value, name } : undefined;
  }

  function withheldPart(snak: Snak) {
    const { content } = assertion(snak);
    if (snak.property.id === 'rezics:spoilerLevel') return readNativeSpoilerLevel(content) !== '0';
    return (
      snak.property.data_type === 'wikibase-item' &&
      typeof content === 'string' &&
      types.has(event.related[content]?.type ?? '') &&
      !visibleLinks.has(content)
    );
  }

  function cite(snak: Snak, property: string) {
    const { content } = assertion(snak);
    if (snak.property.data_type === 'url') {
      const source = safeSource(content);
      if (source?.url && !sources.has(source.url)) sources.set(source.url, { ...source, property });
    } else if (snak.property.data_type === 'wikibase-item') {
      const reference = target(content);
      if (reference && !sources.has(reference.subjectId))
        sources.set(reference.subjectId, { label: reference.name, subjectId: reference.subjectId, property });
    }
  }

  for (const [property, statements] of Object.entries(event.statements)) {
    const propertyLabel = label(event.propertyLabels[property], languages);
    for (const statement of statements) {
      if (
        statement.rank === 'deprecated' ||
        statement.value.type !== 'value' ||
        statement.qualifiers.some(withheldPart)
      )
        continue;
      if (properties.has(property) || extensions.includes(property)) {
        const item = target(statement.value.content);
        if (!item || (extensions.includes(property) && !propertyLabel)) continue;
        const roles = statement.qualifiers.filter((row) => row.property.id === 'wdt:P3831');
        if (roles.length > 1) continue;
        const role = roles[0] && target(assertion(roles[0]).content);
        if (roles.length && !role) continue;
        relations.push({ property, ...item, ...(propertyLabel && { propertyLabel }), ...(role && { role }) });
      }
      if (['schema:url', 'wdt:P973', 'rezics:furtherReading', 'rezics:furtherReadingUrl'].includes(property))
        cite(statement, property);
      for (const reference of statement.references) {
        // A URL in the same citation can name the withheld Event in its own path.
        if (reference.parts.some(withheldPart)) continue;
        for (const part of reference.parts) cite(part, property);
      }
    }
  }
  return {
    id: event.id,
    type: event.type,
    name,
    date,
    ...(description && { description }),
    relations,
    sources: [...sources.values()],
  };
}

/** Evaluate the complete evidence first. Put the matching assertions on the bounded card before other details. */
export function eventCard(
  event: EventEvidence,
  criteria: EventCriteria,
  conceptMembership: ReadonlyMap<number, ReadonlySet<string>>,
): EventCard | undefined {
  const witnesses = new Set<EventRelation>();
  for (const [i, relation] of (criteria.relations ?? []).entries()) {
    const accepted = conceptMembership.get(i);
    const proof = event.relations.find(
      (candidate) =>
        candidate.property === relation.property &&
        (!relation.role || candidate.role?.subjectId === relation.role) &&
        (relation.concept ? accepted?.has(candidate.subjectId) : relation.in.includes(candidate.subjectId)),
    );
    if (!proof) return;
    witnesses.add(proof);
  }
  const relations = [...witnesses, ...event.relations.filter((value) => !witnesses.has(value))];
  return {
    ...event,
    relations: relations.slice(0, EVENT_LIMITS.cardRelations),
    sources: event.sources.slice(0, EVENT_LIMITS.sources),
  };
}
