import type { CalendarDate, CalendarRange } from './calendar-date.ts';
import type { CollectionLeaf, ConceptSelection, FilterRelease } from './filter.ts';

export const EVENT_LIMITS = Object.freeze({
  page: 20,
  cardRelations: 64,
  sources: 32,
  label: 4096,
  description: 16_384,
  url: 8192,
  cursor: 4864,
  defaultPage: 10,
  relations: 12,
  scopeRelations: 6,
  targets: 16,
  progress: 2_147_483_647,
} as const);

/** Coverage and projection must observe every property that can change the axis or order. */
export const EVENT_TEMPORAL_PROPERTIES = [
  'rezics:storyWork',
  'wdt:P585',
  'schema:startDate',
  'schema:endDate',
] as const;

export const EVENT_PERIODS = ['morning', 'day', 'evening', 'night'] as const;
export type EventPeriod = (typeof EVENT_PERIODS)[number];
/** Same-statement role. A concept selection expands only within the given scheme. */
export type EventRelationFilter = {
  property: string;
  in: string[];
  role?: string;
  concept?: ConceptSelection;
};
type CommonEventCriteria = {
  contextId?: string;
  direction?: 'asc' | 'desc';
  relations?: EventRelationFilter[];
};
export type EventCriteria = CommonEventCriteria &
  (
    | { axis: 'calendar'; range?: CalendarRange; includeApproximate?: boolean }
    | { axis: 'story'; work: string; through: number; order?: 'chronology' | 'reveal' }
  );

export type EventSearchRequest<Text = string> = {
  representation: 'events-v1';
  events: EventCriteria;
  filter?: CollectionLeaf;
  languages?: string[];
  text?: Text;
  limit?: number;
  cursor?: string;
};

/** Dates use the astronomical year convention of CalendarRange. Uncertainty is in units of reported precision. */
export type EventInstant = CalendarDate & { approximate?: boolean; before?: number; after?: number };
export type CalendarEventDate = { axis: 'calendar'; start: EventInstant; end?: EventInstant };
export type StoryEventDate = {
  axis: 'story';
  work: string;
  revealAt: number;
  position?: number;
  date?: string;
  period?: EventPeriod;
};
/** Null is an undated calendar entry. A story always needs explicit work and disclosure evidence. */
export type EventDate = CalendarEventDate | StoryEventDate | null;
export type EventTarget = { subjectId: string; name: string };
export type EventRelation = EventTarget & {
  property: string;
  propertyLabel?: string;
  role?: EventTarget;
};
export type EventSource = { label: string; url?: string; subjectId?: string; property?: string };
export type EventCard = {
  id: string;
  type: string;
  name: string;
  description?: string;
  date: EventDate;
  relations: EventRelation[];
  sources: EventSource[];
};
export type EventSearchPage =
  | { representation: 'events-v1'; state: 'ready'; events: EventCard[]; next: string | null; as_of: string }
  | { representation: 'events-v1'; state: 'preparing'; next: string };

/** User selections cannot replace a Zone's source, work, calendar or Context. */
export type EventScope = { contextId?: string; relations?: EventRelationFilter[] } & (
  | { axis: 'calendar' }
  | { axis: 'story'; work: string; maxThrough: number; unit?: 'episode' | 'chapter' | 'part' }
);
export type EventSelection = Omit<CommonEventCriteria, 'contextId'> & {
  text?: string;
  range?: CalendarRange;
  includeApproximate?: boolean;
  through?: number;
  order?: 'chronology' | 'reveal';
};

const eventFamilies = new WeakMap<FilterRelease, readonly string[]>();

/** Walk the graph once per immutable release and give callers private sets of its Event subtypes. */
export function eventTypeIds(release: FilterRelease): Set<string> {
  const cached = eventFamilies.get(release);
  if (cached) return new Set(cached);
  if (!Object.hasOwn(release.types, 'schema:Event')) return new Set();
  const children = new Map<string, string[]>();
  for (const [key, type] of Object.entries(release.types))
    for (const base of type.bases ?? []) {
      const known = children.get(base);
      if (known) known.push(key);
      else children.set(base, [key]);
    }
  const types = new Set(['schema:Event']);
  for (const parent of types) for (const child of children.get(parent) ?? []) types.add(child);
  eventFamilies.set(release, [...types]);
  return types;
}
