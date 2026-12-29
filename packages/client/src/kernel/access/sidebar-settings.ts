import { BOOK_CHARACTER_BANDS } from '@rezics/filter';
import { Type, type Static } from 'typebox';
import { Value } from 'typebox/value';
import { memoizedValue } from '../memoized.ts';

const closed = { additionalProperties: false } as const;
const key = Type.String({ minLength: 1, maxLength: 512, pattern: '^[^\\s\\u0000-\\u001f\\u007f]+$' });
const keys = Type.Array(key, { maxItems: 256, uniqueItems: true });
const uuid = Type.String({ pattern: '^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$' });
const title = Type.String({ minLength: 1, maxLength: 80, pattern: '^[^\\u0000-\\u001f\\u007f]+$' });

export const feedEventsBySource = {
  channels: ['posts', 'replies'],
  books: ['releases', 'updates'],
  authors: ['releases'],
  games: ['releases', 'updates'],
  studios: ['releases', 'updates'],
  realms: ['discussions'],
  collections: ['collections'],
  subjects: ['discussions'],
} as const;

const sources = Object.keys(feedEventsBySource) as (keyof typeof feedEventsBySource)[];
const collectionSources = sources.filter((kind) => kind !== 'realms' && kind !== 'collections');
const events = [...new Set(Object.values(feedEventsBySource).flat())];
const literals = <const T extends readonly string[]>(values: T) =>
  Type.Unsafe<T[number]>(Type.Union(values.map((value) => Type.Literal(value))));
const selection = <const T extends readonly string[]>(values: T) =>
  Type.Array(literals(values), { minItems: 1, maxItems: values.length, uniqueItems: true });
const feed = Type.Object(
  {
    id: Type.Union([uuid, literals(sources)]),
    title,
    sources: selection(sources),
    events: selection(events),
    collectionId: Type.Optional(uuid),
    collectionSources: Type.Optional(selection(collectionSources)),
    pinned: Type.Boolean(),
  },
  closed,
);

const feedId = Type.Union([uuid, literals(['home', 'following', ...sources] as const)]);
const phrase = Type.String({ minLength: 1, maxLength: 48, pattern: '^[^\\u0000-\\u001f\\u007f]+$' });
const phrases = Type.Array(phrase, {
  maxItems: 8,
  uniqueItems: true,
});
const weight = Type.Integer({ minimum: 0, maximum: 100 });
const weights = Type.Object(
  { position: weight, more: weight, less: weight, affinity: weight, variety: weight },
  closed,
);
const cap = Type.Object({ phrase, percent: Type.Integer({ minimum: 5, maximum: 95, multipleOf: 5 }) }, closed);
const tuning = Type.Object(
  {
    id: feedId,
    more: phrases,
    less: phrases,
    keep: phrases,
    homeOnly: Type.Optional(phrases),
    allOf: Type.Optional(phrases),
    anyOf: Type.Optional(phrases),
    exclude: Type.Optional(phrases),
    caps: Type.Optional(Type.Array(cap, { maxItems: 4 })),
    weights: Type.Optional(weights),
    pause: Type.Optional(
      Type.Object({ phrases, until: Type.Integer({ minimum: 1, maximum: Number.MAX_SAFE_INTEGER }) }, closed),
    ),
    variety: Type.Boolean(),
    learning: literals(['off', 'private', 'shared'] as const),
  },
  closed,
);
const mix = Type.Object(
  { id: uuid, title, pinned: Type.Optional(Type.Boolean()), stream: literals(['home', 'following'] as const) },
  closed,
);

const term = Type.Object(
  {
    property: literals(['schema:keywords', 'schema:genre']),
    scheme: uuid,
    concept: uuid,
    label: Type.String({
      minLength: 1,
      maxLength: 120,
      pattern: '^(?:(?!<[A-Za-z/!?])[^\\u0000-\\u001f\\u007f-\\u009f])+$',
    }),
  },
  closed,
);
const hiddenTerm = Type.Object({ ...term.properties, scheme: Type.Optional(uuid) }, closed);
const searchFeed = Type.Object(
  { id: uuid, title, pinned: Type.Boolean(), query: Type.String({ minLength: 1, maxLength: 4096 }) },
  closed,
);
const nodeId = Type.String({ pattern: '^[A-Za-z0-9_-]{1,64}$' });
const zoneList = Type.Object(
  {
    id: uuid,
    route: Type.String({
      maxLength: 255,
      pattern: '^(?!subjects(?:/|$))(?:[a-z0-9]+(?:-[a-z0-9]+)*(?:/[a-z0-9]+(?:-[a-z0-9]+)*)*)?$',
    }),
    node: nodeId,
    group: Type.Optional(nodeId),
  },
  closed,
);
const zoneFeed = Type.Object({ id: uuid, title, pinned: Type.Boolean(), zone: zoneList }, closed);

export function sidebarSettingsSchema() {
  return memoizedValue(sidebarSettingsSchema, buildSidebarSettingsSchema);
}

function buildSidebarSettingsSchema() {
  const topicFeed = Type.Object(
    {
      id: uuid,
      title,
      pinned: Type.Boolean(),
      terms: Type.Array(term, { maxItems: 2 }),
      zone: Type.Optional(zoneList),
      characterBands: Type.Optional(selection(BOOK_CHARACTER_BANDS)),
    },
    {
      ...closed,
      if: { required: ['characterBands'] },
      then: { required: ['zone'] },
      else: { properties: { terms: { minItems: 1 } } },
    },
  );

  return Type.Object(
    {
      sections: Type.Array(
        Type.Object(
          {
            id: key,
            title: Type.Optional(title),
            visible: Type.Boolean(),
            collapsed: Type.Boolean(),
            limit: Type.Integer({ minimum: 0, maximum: 256 }),
            items: keys,
          },
          closed,
        ),
        { maxItems: 72 },
      ),
      favorites: keys,
      hidden: keys,
      directories: Type.Object({ zone: Type.Optional(uuid), realm: Type.Optional(uuid) }, closed),
      feeds: Type.Optional(Type.Array(feed, { maxItems: 32 })),
      feedMixes: Type.Optional(Type.Array(mix, { maxItems: 32 })),
      interests: Type.Optional(Type.Array(term, { maxItems: 16 })),
      hiddenBookInterests: Type.Optional(Type.Array(hiddenTerm, { maxItems: 16 })),
      topicFeeds: Type.Optional(Type.Array(topicFeed, { maxItems: 32 })),
      searchFeeds: Type.Optional(Type.Array(searchFeed, { maxItems: 32 })),
      zoneFeeds: Type.Optional(Type.Array(zoneFeed, { maxItems: 32 })),
      authorUpdates: Type.Optional(
        Type.Array(Type.Object({ accountId: uuid, threadId: Type.Optional(uuid) }, closed), { maxItems: 16 }),
      ),
      bookShelfPins: Type.Optional(Type.Array(uuid, { maxItems: 2, uniqueItems: true })),
      feedTabs: Type.Optional(Type.Array(feedId, { minItems: 1, maxItems: 42, uniqueItems: true })),
      feedTuning: Type.Optional(Type.Array(tuning, { maxItems: 42 })),
    },
    {
      ...closed,
      description:
        'Private sidebar layout and feeds. IDs are unique within each list. At most 48 KiB of compact UTF-8 JSON.',
    },
  );
}

export type SidebarSettings = Static<ReturnType<typeof sidebarSettingsSchema>>;

function termKeys(terms: Static<typeof hiddenTerm>[]) {
  const keys = new Set<string>();
  for (const { property, scheme, concept, label } of terms) {
    if (!label.isWellFormed() || label.trim() !== label) return;
    keys.add([property, scheme, concept].join('/'));
  }
  if (keys.size === terms.length) return [...keys].sort();
}

const searchKeys = new Set([
  'q',
  'syntax',
  'type',
  'kinds',
  'language',
  'condition',
  'filter',
  'sort',
  'geo',
  'ratingPopulation',
]);
function validSearch(query: string) {
  const params = new URLSearchParams(query);
  if (params.toString() !== query) return false;
  const seen = new Set<string>();
  let intent = false;
  for (const [key, value] of params) {
    if (![key, value].every((text) => text.isWellFormed() && !/[\u0000-\u001f\u007f]/u.test(text))) return false;
    const field = /^[fr]\.\S+$/u.test(key);
    if (!field && !searchKeys.has(key)) return false;
    if (seen.has(key) && key !== 'kinds' && key !== 'language' && !key.startsWith('f.')) return false;
    seen.add(key);
    if (value.trim() && (field || ['q', 'type', 'kinds', 'condition', 'filter', 'geo'].includes(key))) intent = true;
  }
  return intent;
}

type BookShelfSearch =
  | { kind: 'all' | 'rating'; language: string }
  | { kind: 'text'; language: string; query: string }
  | { kind: 'facet'; language: string; property: 'schema:keywords' | 'schema:genre'; concept: string };

/** Only a complete, exactly reproducible catalogue predicate can occupy a Books shelf. */
export function bookShelfSearch(query: string): BookShelfSearch | undefined {
  const params = new URLSearchParams(query);
  params.sort();
  if (params.toString() !== query || params.get('type') !== 'schema:Book') return;
  const language = params.get('language');
  if (!language || !/^[a-z]{2,3}(?:-[A-Z][a-z]{3})?(?:-[A-Z]{2})?$/.test(language)) return;
  if (params.size === 2) return { kind: 'all', language };
  if (params.size !== 3) return;
  if (params.get('sort') === 'rating') return { kind: 'rating', language };
  const text = params.get('q');
  if (text && text.trim() === text && Value.Check(phrase, text) && !/[\p{Cc}\p{Bidi_Control}]/u.test(text))
    return { kind: 'text', language, query: text };
  for (const property of ['schema:keywords', 'schema:genre'] as const) {
    const concept = params.get('f.' + property);
    if (concept && Value.Check(uuid, concept)) return { kind: 'facet', language, property, concept };
  }
}

export function isSidebarSettings(value: unknown): value is SidebarSettings {
  if (!Value.Check(sidebarSettingsSchema(), value)) return false;
  const ids = new Set<string>();
  if (value.sections.filter((section) => !section.id.startsWith('feed:')).length > 32) return false;
  const validText = (text: string) => text.isWellFormed();
  for (const { id, title, items } of value.sections) {
    if (ids.has(id) || !validText(id) || !items.every(validText)) return false;
    if (title !== undefined && (!title.trim() || !validText(title))) return false;
    ids.add(id);
  }
  const subscriptions = value.authorUpdates ?? [];
  if (new Set(subscriptions.map(({ accountId }) => accountId)).size !== subscriptions.length) return false;
  const feedIds = new Set<string>();
  for (const { id, title, sources, events, collectionId, collectionSources } of value.feeds ?? []) {
    if (feedIds.has(id) || !title.trim() || !validText(title)) return false;
    if ((collectionId === undefined) !== (collectionSources === undefined)) return false;
    if (collectionSources?.some((kind) => !sources.includes(kind))) return false;
    const unmatchedEvents = new Set(events);
    for (const source of sources) {
      const options = feedEventsBySource[source];
      if (!options.some((event) => events.includes(event))) return false;
      for (const event of options) unmatchedEvents.delete(event);
    }
    if (unmatchedEvents.size) return false;
    feedIds.add(id);
  }
  if (
    feedIds.size +
      (value.feedMixes?.length ?? 0) +
      (value.topicFeeds?.length ?? 0) +
      (value.searchFeeds?.length ?? 0) +
      (value.zoneFeeds?.length ?? 0) >
    32
  )
    return false;
  for (const { id, title } of value.feedMixes ?? []) {
    if (feedIds.has(id) || !validText(title) || !title.trim()) return false;
    feedIds.add(id);
  }
  for (const id of ['home', 'following', ...sources]) feedIds.add(id);
  const tuned = new Set<string>();
  const recommendations = new Set([
    'home',
    ...(value.feedMixes ?? []).filter((mix) => mix.stream === 'home').map((mix) => mix.id),
  ]);
  const reserved = new Set<string>();
  const normalized = (term: string) => term.normalize('NFKC').toLowerCase();
  for (const rule of value.feedTuning ?? []) {
    if (!feedIds.has(rule.id) || tuned.has(rule.id)) return false;
    tuned.add(rule.id);
    const caps = rule.caps?.map(({ phrase }) => phrase) ?? [];
    if (new Set(caps.map(normalized)).size !== caps.length) return false;
    // One Home recommendation tab owns a phrase. Explicit subscriptions always keep their own selection.
    if (rule.homeOnly?.length && !recommendations.has(rule.id)) return false;
    for (const phrase of rule.homeOnly ?? []) {
      const key = normalized(phrase);
      if (reserved.has(key) || rule.exclude?.some((term) => normalized(term) === key)) return false;
      reserved.add(key);
    }
    if (
      [
        ...rule.more,
        ...rule.less,
        ...rule.keep,
        ...(rule.homeOnly ?? []),
        ...(rule.pause?.phrases ?? []),
        ...(rule.allOf ?? []),
        ...(rule.anyOf ?? []),
        ...(rule.exclude ?? []),
        ...caps,
      ].some((term) => !validText(term) || term.trim() !== term || /[,，、;；\p{Cc}\p{Bidi_Control}]/u.test(term))
    )
      return false;
  }
  if (value.interests && !termKeys(value.interests)) return false;
  if (value.hiddenBookInterests && !termKeys(value.hiddenBookInterests)) return false;
  // Topic feeds can be tabs, but their exact catalogue queries cannot take ranking rules.
  const topics = new Set<string>();
  for (const { id, title, terms, zone, characterBands } of value.topicFeeds ?? []) {
    if (feedIds.has(id) || !validText(title) || !title.trim()) return false;
    const predicate = termKeys(terms);
    if (!predicate || (characterBands ? !zone : !terms.length)) return false;
    const query = JSON.stringify([
      zone?.id,
      zone?.route,
      zone?.node,
      zone?.group,
      predicate,
      characterBands?.toSorted(),
    ]);
    if (topics.has(query)) return false;
    topics.add(query);
    feedIds.add(id);
  }
  // The feed follows a named native list. Reopening it must still check the current Zone and node.
  const lists = new Set<string>();
  for (const { id, title, zone } of value.zoneFeeds ?? []) {
    const source = JSON.stringify([zone.id, zone.route, zone.node, zone.group]);
    if (feedIds.has(id) || !validText(title) || !title.trim() || lists.has(source)) return false;
    lists.add(source);
    feedIds.add(id);
  }
  const searches = new Set<string>();
  for (const { id, title, query } of value.searchFeeds ?? []) {
    if (feedIds.has(id) || !validText(title) || !title.trim() || !validSearch(query) || searches.has(query))
      return false;
    searches.add(query);
    feedIds.add(id);
  }
  for (const id of value.bookShelfPins ?? []) {
    if (value.topicFeeds?.some((feed) => feed.id === id)) continue;
    const search = value.searchFeeds?.find((feed) => feed.id === id);
    if (!search || !bookShelfSearch(search.query)) return false;
  }
  if (value.feedTabs?.some((id) => !feedIds.has(id))) return false;
  if (!value.favorites.every(validText) || !value.hidden.every(validText)) return false;
  return new TextEncoder().encode(JSON.stringify(value)).byteLength <= 48 * 1024;
}
