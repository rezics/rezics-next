import { PAGE_GLOBAL_CONTEXT, pickText } from '@rezics/composition';
import {
  chapterKindScheme,
  gameGenreScheme,
  reviewedVocabularyLiteralMembers,
} from '@rezics/definitions/reviewed-vocabulary';
import {
  ChapterFacetPageSchema,
  ChapterFacetQuerySchema,
  ChapterPreparingSchema,
  ChapterQuerySchema,
  ChapterSearchPageSchema,
} from '@rezics/composition/chapter-discovery';
import { Type as t } from 'typebox';
import { Value } from 'typebox/value';
import { requestChapterSearch } from '../chapter-discovery.ts';
import { readBookEditions, readBookIdentity, type BookIdentity } from '../reading-book-identity.ts';
import { AgentError, closed, id, language, result, tool, type AgentContext } from './runtime.ts';
import { inspectionFields, observeSubject } from './subject-inspection.ts';
import { curie } from './subject-preview.ts';

export function checkNext(next: string | null, cursor?: string, max = 4096) {
  if (next !== null && (typeof next !== 'string' || !next || next.length > max || next === cursor))
    throw new AgentError('Invalid continuation. Restart the same selection.', {
      code: 'invalid_continuation',
      next: 'restart_selection',
    });
}

function book({ cover: _, ...row }: BookIdentity, language: string) {
  return {
    ...row,
    workState: row.workId ? 'verified' : 'unresolved',
    inspect: { tool: 'subject_inspect', input: { subjectId: row.subjectId, language, context: PAGE_GLOBAL_CONTEXT } },
  };
}

function reviewedChoices(
  items: readonly { id: string; member: string; labels: Record<string, string> }[],
  scheme: string,
  kind: string,
  property: string,
  language: string,
) {
  const members = reviewedVocabularyLiteralMembers(scheme);
  if (
    items.length > members.length ||
    new Set(items.map((item) => item.member)).size !== items.length ||
    new Set(items.map((item) => item.id)).size !== items.length
  )
    throw new AgentError(`Unexpected ${kind} choices.`);
  return {
    scheme,
    property,
    items: items.map(({ id: concept, member, labels }) => {
      if (!Value.Check(id, concept) || !members.includes(member)) throw new AgentError(`Unexpected ${kind}.`);
      return { id: concept, member, label: pickText(labels, language) };
    }),
  };
}

export function subjectNavigationTools(context: AgentContext) {
  return [
    tool(
      'subject_contexts',
      'Find active editorial Contexts visible to this reader by name prefix. Pass next unchanged, including after an empty page. Reading a Context gives no editorial authority.',
      t.Object(
        {
          query: t.Optional(t.String({ maxLength: 256 })),
          language: t.Optional(language),
          cursor: t.Optional(t.String({ minLength: 1, maxLength: 4096 })),
        },
        closed,
      ),
      async ({ language = 'en', ...query }) => {
        const page = result(await context.kernel().contexts.get({ query: { ...query, limit: 20 } }));
        checkNext(page.next, query.cursor);
        if (
          page.contexts.length > 20 ||
          page.contexts.some((entry) => entry.state !== 'active' || !Value.Check(id, entry.id))
        )
          throw new AgentError('Invalid editorial Context page.');
        return {
          items: page.contexts.map(({ id, kind, labels }) => ({ id, kind, label: pickText(labels, language) })),
          next: page.next && { ...query, language, cursor: page.next },
        };
      },
      { access: 'read', operations: ['context.list'] },
    ),
    tool(
      'subject_graph',
      'Explore one hop of the Global graph. This can reveal spoilers. Edges guide navigation only. Read the holder for citations. Continue each truncated branch with its own tool and input, or expand another node.',
      t.Object(
        {
          subjectId: id,
          properties: t.Array(curie, { minItems: 1, maxItems: 8, uniqueItems: true }),
          direction: t.Union([t.Literal('out'), t.Literal('in'), t.Literal('both')]),
          language: t.Optional(language),
          revision: inspectionFields.revision,
        },
        closed,
      ),
      async ({ properties, direction, language = 'en', ...selection }) => {
        const subjectId = selection.subjectId;
        const scope = { ...selection, language, context: PAGE_GLOBAL_CONTEXT };
        const { endpoint, recheck } = await observeSubject(context.kernel(), scope);
        const response = await endpoint.graph.get({
          query: { property: properties, direction, depth: 1, limit: 4 },
          headers: { 'accept-language': language },
        });
        const graph = result(response);
        if (response.status !== 200 || !('nodes' in graph)) throw new AgentError('Subject graph unavailable.');
        const branches = properties.length * (direction === 'both' ? 2 : 1);
        const ids = new Set(graph.nodes.map((node) => node.id));
        if (
          !ids.has(subjectId) ||
          ids.size !== graph.nodes.length ||
          ids.size > 1 + 4 * branches ||
          graph.edges.length > 4 * branches ||
          graph.truncated.length > branches ||
          graph.nodes.some((node) => node.summary.id !== node.id || node.summary.type !== node.type) ||
          graph.edges.some(
            ({ from, to, property, statement }) =>
              !ids.has(from) ||
              !ids.has(to) ||
              !properties.includes(property) ||
              !Value.Check(id, statement) ||
              !((from === subjectId && direction !== 'in') || (to === subjectId && direction !== 'out')),
          )
        )
          throw new AgentError('Unexpected graph endpoints.');
        const { subject } = await recheck();
        const root = { ...scope, revision: subject.revision };
        return {
          ...root,
          release: subject.release,
          scope: 'navigation',
          nodes: graph.nodes.map(({ id, type, summary }) => ({ id, type, label: summary.label })),
          edges: graph.edges.map(({ from, to, property, statement }) => ({ from, to, property, statement })),
          branches: graph.truncated.map(({ node, property, direction: branch, cursor }) => {
            if (
              node !== subjectId ||
              !properties.includes(property) ||
              !cursor ||
              cursor.length > 32768 ||
              (branch !== 'out' && branch !== 'in') ||
              (direction !== 'both' && direction !== branch)
            )
              throw new AgentError('Unexpected graph continuation.');
            return branch === 'out'
              ? { tool: 'subject_inspect', input: { ...root, relation: property, cursor } }
              : { tool: 'subject_links', input: { ...root, propertyId: property, cursor } };
          }),
        };
      },
      { access: 'read', operations: ['subject.get', 'subject.graph'] },
    ),
    tool(
      'subject_isbn',
      'Look up a normalized ISBN-13. Treat an incomplete result or multiple Editions as unresolved. Inspect each exact Edition before choosing.',
      t.Object({ isbn: t.String({ pattern: '^97[89][0-9]{10}$' }), language: t.Optional(language) }, closed),
      async ({ isbn, language = 'en' }) => {
        const client = context.kernel();
        const page = result(
          await client.subjects.isbn.get({
            query: { isbn },
            headers: { 'accept-language': language },
          }),
        );
        if (
          typeof page.complete !== 'boolean' ||
          page.editions.length > 8 ||
          page.editions.some((item) => !Value.Check(id, item.id) || typeof item.label !== 'string')
        )
          throw new AgentError('Invalid ISBN result.');
        return {
          isbn,
          complete: page.complete,
          state: !page.complete
            ? 'incomplete'
            : page.editions.length > 1
              ? 'ambiguous'
              : page.editions.length
                ? 'match'
                : 'not_observed',
          items: page.editions.map(({ id, label }) => ({
            subjectId: id,
            label,
            inspect: { tool: 'subject_editions', input: { subjectId: id, language } },
          })),
        };
      },
      { access: 'read', operations: ['subject.lookup_isbn'] },
    ),
    tool(
      'subject_editions',
      'Read one Global Book or Edition and a page of verified Editions of its work. Follow next even on empty pages. An unresolved parent link cannot establish shared identity.',
      t.Object({ subjectId: id, language: t.Optional(language), cursor: inspectionFields.cursor }, closed),
      async ({ subjectId, language = 'en', cursor }) => {
        const client = context.kernel();
        const selected = await readBookIdentity(client, subjectId, { language });
        if (!selected) throw new AgentError('Exact Book or Edition unavailable.');
        const { workId } = selected;
        if (!workId) {
          if (cursor) throw new AgentError('The selected work changed. Restart from the exact Edition.');
          return { selected: book(selected, language), items: [], next: null };
        }
        const page = await readBookEditions(client, workId, { language, ...(cursor && { cursor }) });
        checkNext(page.next, cursor, 32768);
        return {
          selected: book(selected, language),
          items: page.books.map((entry) => book(entry, language)),
          unavailable: page.unavailable,
          next: page.next && { subjectId, language, cursor: page.next },
        };
      },
      { access: 'read', operations: ['subject.get', 'subject.links', 'subject.relations'] },
    ),
    tool(
      'subject_game_genres',
      'Resolve visible reviewed video game genres. Use the returned Concept ID for schema:genre on schema:VideoGame. For browsing, search the visual-novel/all or visual-novel/releases saved filter.',
      t.Object({ language: t.Optional(language) }, closed),
      async ({ language = 'en' }) => {
        const { items } = result(await context.kernel().subjects['game-genres'].get({ query: {} }));
        return reviewedChoices(items, gameGenreScheme, 'Game genre', 'schema:genre', language);
      },
      { access: 'read', operations: ['subject.game_genres'] },
    ),
    tool(
      'subject_chapter_kinds',
      'Resolve the current reviewed Chapter kind vocabulary to visible Concept IDs. Use IDs in placementKinds for subject_chapters and subject_chapter_facets. This does not indicate which kinds occur on a holder.',
      t.Object({ language: t.Optional(language) }, closed),
      async ({ language = 'en' }) => {
        const { items } = result(await context.kernel().subjects['chapter-kinds'].get({ query: {} }));
        return reviewedChoices(items, chapterKindScheme, 'Chapter kind', 'rezics:chapterKind', language);
      },
      { access: 'read', operations: ['subject.chapter_kinds'] },
    ),
    tool(
      'subject_chapters',
      'Find placements on one holder by recorded facts. Keep holder, placement statement, optional volume statement and Chapter ID distinct. For exactReading use hosted scope. Supply spoilerThreshold 0 unless otherwise requested. Pass next unchanged, including while preparing.',
      t.Object({ subjectId: id, query: ChapterQuerySchema }, closed),
      async ({ subjectId, query }) => {
        const response = await requestChapterSearch(context.kernel(), subjectId, query, AbortSignal.timeout(30000));
        const page = result(response);
        if (response.status === 202 && Value.Check(ChapterPreparingSchema, page)) {
          checkNext(page.next, query.cursor, 8192);
          return { preparing: true, next: { subjectId, query: { ...query, cursor: page.next } } };
        }
        if (
          response.status !== 200 ||
          !Value.Check(ChapterSearchPageSchema, page) ||
          page.items.length > (query.limit ?? 8) ||
          page.items.some(({ placement, volume }) =>
            volume
              ? query.scope.kind === 'catalogue' || placement.holder !== volume.id
              : query.scope.kind === 'volumes' || placement.holder !== subjectId,
          )
        )
          throw new AgentError('Unexpected chapter placement page.');
        checkNext(page.next, query.cursor, 8192);
        return {
          subjectId,
          context: query.context,
          scope: query.scope,
          basis: page.basis,
          items: page.items,
          labels: page.labels,
          next: page.next && { subjectId, query: { ...query, cursor: page.next } },
        };
      },
      { access: 'read', operations: ['subject.search_chapters'] },
    ),
    tool(
      'subject_chapter_facets',
      'Discover Chapter kinds, Characters or keywords for the same placement scope. While preparing use next unchanged. On success each requested field has its own next input.',
      t.Object({ subjectId: id, query: ChapterFacetQuerySchema }, closed),
      async ({ subjectId, query }) => {
        const response = await context.kernel().subjects({ id: subjectId }).chapters.$facets.post(query);
        const page = result(response);
        if (response.status === 202 && Value.Check(ChapterPreparingSchema, page)) {
          const [first, ...rest] = query.facets;
          checkNext(page.next, first!.cursor, 8192);
          return {
            preparing: true,
            next: { subjectId, query: { ...query, facets: [{ ...first, cursor: page.next }, ...rest] } },
          };
        }
        if (
          response.status !== 200 ||
          !Value.Check(ChapterFacetPageSchema, page) ||
          page.facets.length !== query.facets.length
        )
          throw new AgentError('Unexpected chapter facet page.');
        return {
          subjectId,
          context: query.context,
          scope: query.scope,
          facets: page.facets.map(({ property, items, next }, index) => {
            const request = query.facets[index]!;
            if (property !== request.property || items.length > (request.size ?? 8))
              throw new AgentError('Unexpected chapter facet.');
            checkNext(next, request.cursor, 8192);
            return {
              property,
              items,
              next: next && { subjectId, query: { ...query, facets: [{ ...request, cursor: next }] } },
            };
          }),
        };
      },
      { access: 'read', operations: ['subject.chapter_facets'] },
    ),
  ];
}
