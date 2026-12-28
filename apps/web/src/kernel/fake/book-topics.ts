import { parsePublicPageFilter, pickText } from '@rezics/composition';
import type { FakeRoute } from '../fake-modules';
import { catalogue, dreamLine, entryById, summer } from '../fixtures/zone-catalogue';
import { exampleSubjectRead, matches, searchHit } from '../fixtures/zone-catalogue-read';
import { seriesBooks } from '../fixtures/zone-examples';
import { exampleReadingSignals } from './reading-signals';
import { isRecord, languageList } from './languages';

// Use the same fictional works as the Zone. An exact intersection can be empty.
const works = catalogue.filter((entry) => entry.type === 'schema:Book');
type Hold = {
  facets?: Promise<void>;
  books?: Promise<void>;
  reads?: string[];
  sample?: true;
  genre?: Promise<void>;
  firstTopic?: Promise<void>;
  otherTopics?: Promise<void>;
};
// The same length examples as the picker stories. Other titles have no reported count.
const characters = new Map([
  [seriesBooks[0]!.id, 114_300],
  [summer.id, 200_000],
  [dreamLine.id, 200_001],
]);
let visit:
  | { plain: boolean; pending: Set<string>; hold: Hold; works: typeof works; started?: Set<string>; picks: Set<string> }
  | undefined;
export function prepareBookTopics(
  mode: 'catalogue' | 'plain' | 'cold' | 'limited' | 'partial' | 'shuffle' | 'recover' | 'usable' = 'catalogue',
  hold: Hold = {},
) {
  const pending = new Set<string>();
  if (mode === 'cold' || mode === 'partial' || mode === 'recover') pending.add('facets');
  if (mode === 'recover') pending.add('schema:keywords');
  if (mode === 'cold' || mode === 'usable') pending.add('all');
  if (mode === 'usable') pending.add('first-topic');
  if (mode === 'limited') pending.add('crossing');
  if (hold.sample) pending.add('sample-search');
  const owner = (visit = {
    plain: mode === 'plain' || mode === 'cold' || mode === 'limited',
    pending,
    picks: new Set<string>(),
    hold,
    works:
      mode === 'usable'
        ? works.slice(0, 3)
        : mode === 'partial' || mode === 'shuffle' || mode === 'recover'
          ? works.slice(0, 4)
          : works,
    ...(mode === 'shuffle' || mode === 'usable' ? { started: new Set<string>() } : {}),
  });
  return () => {
    if (visit === owner) visit = undefined;
  };
}

function subjectPage<T>(rows: T[], { limit, cursor }: Record<string, unknown>) {
  const size = typeof limit === 'number' && Number.isSafeInteger(limit) && limit > 0 ? limit : 20;
  const start = cursor === undefined ? 0 : Number(/^topics-(\d+)$/.exec(String(cursor))?.[1]);
  if (!Number.isSafeInteger(start) || start > rows.length) return { status: 409, code: 'search_restart_required' };
  return {
    status: 200,
    subjects: rows.slice(start, start + size),
    next: start + size < rows.length ? 'topics-' + (start + size) : null,
    as_of: '2026-12-01T00:00:00.000Z',
  };
}

export const routes: FakeRoute[] = [
  {
    method: 'GET',
    path: /^\/v1\/subjects\/([a-f0-9-]+)(\/readingSignals)?$/,
    story: ({ request, match }) => {
      const id = match![1]!;
      if (!visit?.picks.has(id)) return;
      if (match![2]) return { status: 200, ...exampleReadingSignals(id) };
      const locale = new URL(request.url).searchParams.get('language') ?? 'en';
      return { status: 200, ...exampleSubjectRead(entryById.get(id)!, locale, characters.get(id)) };
    },
  },
  {
    method: 'POST',
    path: '/v1/subjects:facets',
    story: async ({ request }) => {
      const owner = visit;
      if (!owner) return;
      const input: unknown = await request.json();
      if (!isRecord(input) || !Array.isArray(input.facets) || !isRecord(input.filter)) return;
      if (owner.hold.facets) await owner.hold.facets;
      if (visit !== owner) return;
      const read = input.facets.length === 1 ? input.facets[0].property : 'facets';
      owner.hold.reads?.push(read);
      if (read === 'schema:genre' && owner.hold.genre) await owner.hold.genre;
      if (visit !== owner) return;
      if (owner.pending.delete(read))
        return { status: 503, code: 'index_not_ready', headers: { 'retry-after': owner.plain ? '4' : '2' } };
      const filter = parsePublicPageFilter(input.filter);
      const entries = owner.plain ? [] : owner.works.filter((entry) => matches(entry, filter));
      return {
        status: 200,
        facets: input.facets.map(({ property, size = 10 }) => {
          const ids = new Set(entries.flatMap((entry) => entry.items?.[property] ?? []));
          const values = [...ids].slice(0, size).map((value) => ({ value, labels: entryById.get(value)!.labels }));
          return { property, values, next: null };
        }),
        as_of: '2026-12-01T00:00:00.000Z',
      };
    },
  },
  {
    method: 'POST',
    path: '/v1/subjects:search',
    story: async ({ request }) => {
      const owner = visit;
      if (!owner) return;
      const input: unknown = await request.json();
      if (owner.hold.books) await owner.hold.books;
      if (visit !== owner) return;
      if (!isRecord(input) || !isRecord(input.filter) || !JSON.stringify(input.filter).includes('"schema:Book"')) return;
      // These small catalogues use the title-order fallback for the entire preview.
      const day = input.bookPreviewDay;
      if (
        day !== undefined &&
        (typeof day !== 'number' ||
          !Number.isInteger(day) ||
          day < 0 ||
          day > 100_000_000 ||
          input.sort !== undefined ||
          input.text !== undefined ||
          input.representation !== undefined)
      )
        return { status: 422, code: 'unsupported_query' };
      const byTitle = day !== undefined || input.sort === 'name';
      const query = typeof input.text === 'string' ? input.text.toLowerCase() : '';
      if (owner.plain) {
        // This public catalogue admits only a direct Type lookup and optional literal text.
        if (input.representation || input.spoilerThreshold !== undefined) return { status: 403 };
        const { classicBooks, classicSummary } = await import('../fixtures/classic-books');
        const { seriesVolumes, bookSummary } = await import('../fixtures/book-showcase');
        const locale = languageList(input.languages)[0] ?? 'en';
        if (owner.pending.delete(query || 'all')) {
          if (query) return { status: 429, code: 'rate_limited', headers: { 'retry-after': '4' } };
          return { status: 503, code: 'index_not_ready', headers: { 'retry-after': '4' } };
        }
        const results = [
          ...classicBooks.map(({ id }) => classicSummary(id, locale)),
          ...seriesVolumes.map(({ id }) => bookSummary(id, locale)),
        ]
          .filter(({ label, description }) =>
            [label.value, description?.value].some((value) => value?.toLowerCase().includes(query)),
          )
          .sort(
            (a, b) =>
              a.label.value.localeCompare(b.label.value, locale) ||
              (byTitle ? a.id.localeCompare(b.id) : 0),
          );
        return subjectPage(
          results.map((summary) => ({
            id: summary.id,
            type: summary.type,
            summary,
            labels: { [summary.label.language]: summary.label.value },
          })),
          input,
        );
      }
      // The picker sends literal text with a two-type filter. Leave ordinary search to its own fixture.
      const kinds = isRecord(input.filter.type) ? input.filter.type.in : undefined;
      const picker =
        input.emptyRecovery === false &&
        !input.representation &&
        Array.isArray(kinds) &&
        kinds.length === 2 &&
        kinds.includes('schema:Book') &&
        kinds.includes('bf:Instance');
      if (input.text && !picker) return;
      const filter = parsePublicPageFilter(input.filter);
      const locale = languageList(input.languages)[0] ?? 'en';
      const results = owner.works
        .filter((entry) => matches(entry, filter))
        .filter(
          (entry) =>
            !query ||
            [entry.labels, entry.descriptions].some((values) =>
              pickText(values, locale).text.toLowerCase().includes(query),
            ),
        )
        .sort(
          (a, b) =>
            pickText(a.labels, locale).text.localeCompare(pickText(b.labels, locale).text, locale) ||
            (byTitle ? a.id.localeCompare(b.id) : 0),
        );
      if (!input.representation && owner.pending.delete('all'))
        return { status: 503, code: 'index_not_ready', headers: { 'retry-after': '2' } };
      if (!input.representation) {
        const page = subjectPage(
          results.map((entry) => {
            const { id, type, labels, summary } = searchHit(entry, locale);
            // Two sample works share a tag. One has a genre with exactly the same name.
            if (
              !owner.hold.sample ||
              day === undefined ||
              input.cursor ||
              (entry !== owner.works[0] && !entry.items?.['schema:genre'])
            )
              return { id, type, labels, summary };
            const facts = Object.fromEntries(
              ['schema:keywords', 'schema:genre'].flatMap((property) => {
                const concept = entryById.get(entry.items?.[property]?.[0] ?? '');
                return concept?.type === 'skos:Concept'
                  ? [[property, [{ kind: 'item', id: concept.id, labels: concept.labels }]]]
                  : [];
              }),
            );
            return { id, type, labels, summary, facts };
          }),
          input,
        );
        if (picker) {
          for (const { id } of page.subjects ?? []) if (characters.has(id)) owner.picks.add(id);
        }
        return page;
      }
      if (JSON.stringify(input.filter).includes('schema:keywords') && owner.pending.delete('sample-search')) {
        owner.pending.add('facets');
        return { status: 503, code: 'index_not_ready', headers: { 'retry-after': '1' } };
      }
      // Each filtered list needs its own first preparation, even when its name is ready.
      if (owner.started) {
        const key = JSON.stringify(input.filter);
        if (!owner.started.has(key)) {
          owner.started.add(key);
          const ready = owner.pending.delete('first-topic');
          const hold = ready ? owner.hold.firstTopic : owner.hold.otherTopics;
          if (hold) await hold;
          if (visit !== owner) return;
          if (!ready) return { status: 503, code: 'index_not_ready', headers: { 'retry-after': '1' } };
        }
      }
      const start = input.cursor === 'later' ? 2 : 0;
      return {
        status: 200,
        hits: results.slice(start, start === 0 ? 2 : undefined).map((item) => ({
          key: { owner: 'semantic', kind: item.type, route: Number.parseInt(item.id.slice(24, 28), 16), id: item.id },
          matchEvidence: { state: 'unavailable' },
          summary: { kind: 'subject', value: searchHit(item, locale).summary },
          labels: item.labels,
        })),
        kinds: { values: [{ id: 'schema:Book', labels: { en: 'Books' }, icon: 'catalogue' }], next: null },
        applicability: { type: 'all', statement: 'all' },
        next: !start && results.length > 2 ? 'later' : null,
        as_of: '2026-12-01T00:00:00.000Z',
      };
    },
  },
];
