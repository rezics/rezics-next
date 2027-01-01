import type { EventCard, EventDate, EventScope, EventSource } from '@rezics/filter';

export const exampleId = (key: number) => '0193c010-0001-7000-8000-' + key.toString(16).padStart(12, '0');
export type Copy = readonly [english: string, chinese: string];
export const labels = (values: Copy) => ({ en: values[0], 'zh-Hans': values[1] });
export const eventCollectionId = exampleId(4);
export type Term = { id: string; labels: Copy };
export const term = (key: number, english: string, chinese: string): Term => ({
  id: exampleId(key),
  labels: [english, chinese],
});

export type Link = { property: string; target: Term; role?: Term; propertyLabel?: Copy };
export const kind = (target: Term): Link => ({ property: 'rezics:eventKind', target });
export const topic = (target: Term): Link => ({ property: 'wdt:P921', target });
export const participant = (target: Term, role?: Term): Link => ({
  property: 'wdt:P710',
  target,
  ...(role ? { role } : {}),
});
export const location = (target: Term): Link => ({ property: 'schema:location', target });
export const work = (target: Term): Link => ({ property: 'rezics:eventWork', target });
export const parent = (target: Term): Link => ({ property: 'schema:superEvent', target });
export const previous = (target: Term): Link => ({ property: 'rezics:previousEvent', target });
export const effect = (target: Term): Link => ({ property: 'wdt:P1542', target });

export type Entry = Term & {
  description: Copy;
  date: EventDate;
  facts: Link[];
  source: EventSource;
};
export function entry(
  key: number,
  title: Copy,
  description: Copy,
  date: EventDate,
  facts: Link[],
  source: EventSource,
): Entry {
  return { ...term(key, ...title), description, date, facts, source };
}

export const publication = term(10, 'Publication', '出版');
export const author = term(11, 'Author', '作者');

export type Timeline = {
  route: string;
  title: Copy;
  scope: EventScope;
  source: 'scope' | 'collection';
  entries: Entry[];
};

export type Example = {
  zone: Term;
  introduction: Copy;
  timelines: Timeline[];
};

export const languageIndex = (language: string) => (language.startsWith('zh') ? 1 : 0);

/** Adapt the complete fixture after selection. Unreleased entries never become links or suggestions. */
export function eventCard(event: Entry, language: string, visible: ReadonlySet<string>): EventCard {
  const index = languageIndex(language);
  const target = (value: Term) => ({ subjectId: value.id, name: value.labels[index] });
  return {
    id: event.id,
    type: 'schema:Event',
    name: event.labels[index],
    description: event.description[index],
    date: event.date,
    relations: event.facts
      .filter((fact) => visible.has(fact.target.id))
      .map((fact) => ({
        property: fact.property,
        ...target(fact.target),
        ...(fact.role ? { role: target(fact.role) } : {}),
        ...(fact.propertyLabel ? { propertyLabel: fact.propertyLabel[index] } : {}),
      })),
    sources: [
      {
        ...event.source,
        property: event.date?.axis === 'story' ? 'rezics:storyWork' : event.date?.end ? 'schema:startDate' : 'wdt:P585',
      },
    ],
  };
}
