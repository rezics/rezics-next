import type { ChapterQuery, ChapterFacetQuery, ChapterSearchPage } from '@rezics/client/chapter-discovery';
import { bodySearch, hostedBookHref } from '../../books/reader/address';
import { printedChapterPosition } from '../../books/reader/chapter-number';
import { spoilerLevel } from '../../features/pages/shared';
import type { FakeRoute } from '../fake-modules';
import { classicBook, classicChapterRows, classicSummary, longSerial } from '../fixtures/classic-books';
import { savedStoryChapter } from './book-catalogue-stress';

const chamber = classicBook('dream-of-the-red-chamber');
type Match = ChapterSearchPage['items'][number];

function slice<T>(items: T[], cursor?: string, limit = 8) {
  const start = cursor ? Number(cursor.slice('chapters:'.length)) : 0;
  return {
    items: items.slice(start, start + limit),
    next: start + limit < items.length ? 'chapters:' + (start + limit) : null,
  };
}

async function records(id: string, query: ChapterQuery, request: Request) {
  const { scope, characters, filter, spoilerThreshold, placementKinds } = query;
  const locale = query.languages[0]!;
  let hostedHref: string | undefined;
  if (scope.kind === 'hosted') {
    // Only the first chapter has a confirmed binding in this fixture.
    if (id !== chamber.id) return [];
    const reading = await savedStoryChapter(id, 1, request);
    if (
      !reading ||
      reading.publication.catalogueId !== scope.catalogueId ||
      reading.publication.revisionId !== scope.revisionId ||
      reading.publication.sourceRevisionId !== scope.sourceRevisionId
    )
      return [];
    const { metadata } = reading;
    hostedHref = hostedBookHref(scope.catalogueId, 'en', {
      view: 'chapter',
      release: scope.revisionId,
      occurrence: metadata.occurrenceId,
      ...bodySearch(metadata.target),
      ...(metadata.bodyLanguage ? { bodyLanguage: metadata.bodyLanguage } : {}),
    });
  }
  let rows = classicChapterRows(id, scope.kind === 'volumes');
  const through = 'through' in query ? query.through : undefined;
  if (through) {
    const index = rows.findIndex(
      ({ chapter, row, position }) =>
        chapter.id === through.subject &&
        row.id === through.statement &&
        printedChapterPosition(String(position)) === printedChapterPosition(through.position) &&
        !spoilerLevel(row),
    );
    if (index === -1 || scope.kind !== 'catalogue' || spoilerThreshold !== 0 || characters?.match !== 'all')
      return null;
    rows = rows.slice(0, index + 1).reverse();
  }
  const matches: Match[] = [];
  for (const { holder, row, position, volume, chapter } of rows) {
    if (hostedHref && position !== 1) continue;
    if (spoilerLevel(row) > spoilerThreshold) continue;
    const kind = row.qualifiers.find((part) => part.property.id === 'rezics:chapterKind')?.value;
    const placementKind = kind?.type === 'value' && typeof kind.content === 'string' ? kind.content : undefined;
    if (placementKinds && (!placementKind || !placementKinds.includes(placementKind))) continue;
    const facts = (property: string) =>
      (chapter.statements[property] ?? []).flatMap((witness) =>
        spoilerLevel(witness) <= spoilerThreshold &&
        witness.value.type === 'value' &&
        typeof witness.value.content === 'string'
          ? [witness.value.content]
          : [],
      );
    const cast = facts('schema:character');
    if (characters && !characters.ids[characters.match === 'all' ? 'every' : 'some']((person) => cast.includes(person)))
      continue;
    const tags = facts('schema:keywords');
    if (filter) {
      const clauses = 'and' in filter ? filter.and : 'or' in filter ? filter.or : [filter];
      if (
        !clauses['and' in filter ? 'every' : 'some'](({ statement }) => statement.in.some((key) => tags.includes(key)))
      )
        continue;
    }
    const ordinal = row.qualifiers.find((part) => part.property.id === 'schema:position')?.value;
    const printed = ordinal?.type === 'value' && typeof ordinal.content === 'string' ? ordinal.content : undefined;
    const label = through ? { value: '', language: 'und' } : classicSummary(chapter.id, locale).label;
    if (query.text && !label.value.toLocaleLowerCase().includes(query.text.toLocaleLowerCase())) continue;
    const appearances = characters?.ids.flatMap((character) => {
      const witness = chapter.statements['schema:character']?.find(
        (statement) =>
          spoilerLevel(statement) <= spoilerThreshold &&
          statement.value.type === 'value' &&
          statement.value.content === character,
      );
      return witness
        ? [{ character, holder: chapter.id, statement: witness.id, cited: !!witness.references.length }]
        : [];
    });
    matches.push({
      chapter: { id: chapter.id, label },
      placement: { holder, ...(printed && { position: printed }), statement: row.id },
      ...(hostedHref ? { hostedHref } : {}),
      ...(volume
        ? {
            volume: {
              id: volume.target,
              label: classicSummary(volume.target, locale).label,
              statement: volume.row.id,
              position: String(volume.position),
            },
          }
        : {}),
      matched: {
        characters: appearances?.map(({ character }) => character) ?? cast,
        tags: through ? [] : tags,
        ...(appearances?.length ? { appearances } : {}),
        ...(placementKind && !through ? { placementKind } : {}),
      },
    });
  }
  return matches;
}

let interrupted: { id: string; after: number; hide?: string | undefined } | undefined;
export function interruptEditionContents(id: string, after = 0, hide?: string) {
  const visit = { id, after, hide };
  interrupted = visit;
  return () => {
    if (interrupted === visit) interrupted = undefined;
  };
}

export const routes: FakeRoute[] = [
  {
    method: 'POST',
    path: /^\/v1\/subjects\/([^/]+)\/chapters:(search|facets)$/,
    story: async ({ request, match }) => {
      const id = match![1]!;
      const query = (await request.json()) as ChapterQuery | ChapterFacetQuery;
      let hidden: string | undefined;
      if (
        interrupted?.id === id &&
        query.scope.kind === 'catalogue' &&
        !('facets' in query) &&
        interrupted.after-- === 0
      ) {
        hidden = interrupted.hide;
        interrupted = undefined;
        if (!hidden) return { status: 503, code: 'index_not_ready' };
      }
      // Sparse tag searches exercise the same explicit continuation as native index preparation.
      if (!('facets' in query) && id === longSerial.id && query.filter) {
        const cursors = [undefined, 'checking:1', 'checking:2', 'chapters:0'];
        const step = cursors.indexOf(query.cursor);
        if (step >= 0 && step < cursors.length - 1) return { status: 202, preparing: true, next: cursors[step + 1]! };
      }
      const rows = await records(id, query, request);
      if (!rows) return { status: 404, code: 'not_found' };
      const value = (id: string) => ({ id, label: classicSummary(id, query.languages[0]).label });
      if ('facets' in query)
        return {
          status: 200,
          facets: query.facets.map(({ property, cursor, text, size }) => {
            const choices = rows.flatMap(({ matched }) =>
              property === 'schema:character'
                ? matched.characters
                : property === 'schema:keywords'
                  ? matched.tags
                  : matched.placementKind
                    ? [matched.placementKind]
                    : [],
            );
            const options = [...new Set(choices)]
              .map(value)
              .filter(({ label }) => !text || label.value.toLocaleLowerCase().includes(text.toLocaleLowerCase()));
            return { property, ...slice(options, cursor, size) };
          }),
        };
      const { items, next } = slice(
        hidden ? rows.filter(({ placement }) => placement.statement !== hidden) : rows,
        query.cursor,
        query.limit,
      );
      const keys = items.flatMap(({ matched }) => [
        ...matched.characters,
        ...matched.tags,
        ...(matched.placementKind ? [matched.placementKind] : []),
      ]);
      return {
        status: 200,
        items,
        next,
        labels: query.through ? [] : [...new Set(keys)].map(value),
        basis: 'recordedFacts',
      };
    },
  },
];
