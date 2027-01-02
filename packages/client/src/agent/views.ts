import { UI_LOCALES } from '@rezics/composition';
import { ArticleSlugSchema } from '@rezics/blog';
import { BOOK_CATALOGUE_TYPES } from '@rezics/definitions/contract';
import { BOOK_CHARACTER_BANDS, bookCharacterFilter } from '@rezics/filter';
import { entryPaths } from '@rezics/operations/entries';
import { COLLECTION_PLAN_LIMIT, type ReadingDestination } from '@rezics/operations/resource';
import { Type as t, type Static } from 'typebox';
import { AgentError, closed, tool } from './runtime.ts';

const locale = t.Enum(UI_LOCALES);
const id = t.String({
  pattern: '^[0-9a-f]{8}-[0-9a-f]{4}-[78][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$',
  minLength: 36,
  maxLength: 36,
});
const digest = t.String({ pattern: '^[0-9a-f]{64}$', minLength: 64, maxLength: 64 });
const languages = t.Array(locale, { minItems: 1, maxItems: UI_LOCALES.length, uniqueItems: true });
const reference = t.Object({ id, statement: id }, closed);

// A plan file contains only public chapter placements. Repeats and their order are significant.
const stop = t.Object(
  {
    subjectId: id,
    destination: t.Object(
      {
        context: id,
        holderId: id,
        statement: id,
        series: t.Optional(reference),
        language: t.Optional(t.String({ pattern: '^[a-z]{2,3}(?:-[A-Z][a-z]{3})?(?:-(?:[A-Z]{2}|[0-9]{3}))?$' })),
        languageStatement: t.Optional(id),
        origin: t.Optional(reference),
      },
      closed,
    ),
  },
  closed,
);

const target = t.Union([
  t.Object(
    {
      kind: t.Literal('compare'),
      left: id,
      right: id,
      view: t.Optional(t.Enum(['all', 'shared', 'different', 'single'])),
    },
    closed,
  ),
  t.Object({ kind: t.Literal('subject'), subjectId: id }, closed),
  t.Object(
    {
      kind: t.Literal('graph'),
      subjectId: id,
      direction: t.Optional(t.Enum(['in', 'out', 'both'])),
      depth: t.Optional(t.Enum([1, 2])),
      node: t.Optional(id),
    },
    closed,
  ),
  t.Object(
    {
      kind: t.Literal('sources'),
      subjectId: id,
      observation: t.Optional(t.Object({ provider: t.Enum(['vndb', 'bangumi']), digest }, closed)),
    },
    closed,
  ),
  t.Object({ kind: t.Literal('lists'), subjectId: id, order: t.Optional(t.Enum(['recent', 'popular'])) }, closed),
  t.Object({ kind: t.Literal('collection'), collectionId: id }, closed),
  t.Object(
    { kind: t.Literal('publication'), documentId: id, revisionId: id, publicationId: id, sourceSha256: digest },
    closed,
  ),
  t.Object(
    {
      kind: t.Literal('search'),
      typeId: t.Enum(BOOK_CATALOGUE_TYPES),
      languages: t.Optional(languages),
      resourceLanguages: t.Optional(languages),
      sort: t.Optional(t.Literal('rating')),
    },
    closed,
  ),
  // The native anonymous length search admits a Book and one group of bands without extra predicates or sort.
  t.Object(
    {
      kind: t.Literal('search'),
      typeId: t.Literal('schema:Book'),
      languages: t.Optional(languages),
      characterBands: t.Array(t.Enum(BOOK_CHARACTER_BANDS), {
        minItems: 1,
        maxItems: BOOK_CHARACTER_BANDS.length,
        uniqueItems: true,
      }),
    },
    closed,
  ),
  t.Object(
    { kind: t.Literal('reading_plan'), plan: t.Array(stop, { minItems: 1, maxItems: COLLECTION_PLAN_LIMIT }) },
    closed,
  ),
  t.Object({ kind: t.Literal('read_next') }, closed),
  t.Object({ kind: t.Literal('library_operation') }, closed),
  t.Object({ kind: t.Literal('bookmarks') }, closed),
  t.Object({ kind: t.Literal('journal') }, closed),
  t.Object({ kind: t.Literal('studio') }, closed),
  t.Object({ kind: t.Literal('pages') }, closed),
  t.Object({ kind: t.Enum(['page', 'blog']), pageId: id, slug: t.Optional(ArticleSlugSchema) }, closed),
]);

function origin(value?: string) {
  if (value === undefined) return;
  if (typeof value === 'string' && URL.canParse(value)) {
    const url = new URL(value);
    if (
      (value === url.origin || value === url.origin + '/') &&
      (url.protocol === 'https:' ||
        (url.protocol === 'http:' && ['localhost', '127.0.0.1', '[::1]'].includes(url.hostname)))
    )
      return url.origin;
  }
  throw new AgentError('Configure the main Website with a canonical HTTPS origin or a loopback development origin.');
}

type View = {
  path: string;
  review: string;
  file?: { format: 'rezics.reading-plan/1'; plan: { subjectId: string; destination: ReadingDestination }[] };
};

function destination(input: Static<typeof target>): View {
  const query = new URLSearchParams();
  const link = (path: string, review: string) => ({ path: path + (query.size ? '?' + query : ''), review });
  switch (input.kind) {
    case 'compare':
      if (input.left === input.right)
        throw new AgentError('Choose two distinct public Subjects.', {
          code: 'invalid_arguments',
          next: 'inspect_schema',
        });
      query.set('left', input.left);
      query.set('right', input.right);
      if (input.view && input.view !== 'all') query.set('view', input.view);
      return link(entryPaths.compare, 'Check both identities in order and review the current public facts.');
    case 'subject':
      return link('/subjects/' + input.subjectId, 'Check the current canonical Subject and its identity.');
    case 'graph':
      if (input.direction) query.set('direction', input.direction);
      if (input.depth) query.set('depth', String(input.depth));
      if (input.node) query.set('node', input.node);
      // Companion routes take a slug. Use the native fallback label and resolve by ID only.
      return link('/subjects/' + input.subjectId + '/subject/graph', 'Check the links and any truncated branches.');
    case 'sources':
      if (input.observation) {
        query.set('provider', input.observation.provider);
        query.set('digest', input.observation.digest);
      }
      return link('/subjects/' + input.subjectId + '/subject/sources', 'Check the observation before citing it.');
    case 'lists':
      query.set('subject', input.subjectId);
      if (input.order) query.set('order', input.order);
      return link(entryPaths.lists, 'Review the public Collections containing this Subject.');
    case 'collection':
      return link(entryPaths.lists + '/' + input.collectionId, 'Check the public list and its current item order.');
    case 'publication':
      query.set('revisionId', input.revisionId);
      query.set('sha256', input.sourceSha256);
      query.set('publicationId', input.publicationId);
      return link(entryPaths.notes + '/documents/' + input.documentId, 'Review the exact publication before citing.');
    case 'search':
      query.set('type', input.typeId);
      for (const language of input.languages ?? []) query.append('language', language);
      if ('characterBands' in input) {
        query.set('condition', JSON.stringify(bookCharacterFilter(input.characterBands)));
        return link(entryPaths.search, 'Check the character bands. Results require recorded counts for the Books.');
      }
      if (input.sort) query.set('sort', input.sort);
      for (const language of input.resourceLanguages ?? []) query.append('f.schema:inLanguage', language);
      return link(entryPaths.search, 'Review the Type, label preferences and resource language filters in Search.');
    case 'reading_plan':
      if (input.plan.some(({ destination: d }) => (d.language === undefined) !== (d.languageStatement === undefined)))
        throw new AgentError('Provide language and languageStatement together.', {
          code: 'invalid_arguments',
          next: 'inspect_schema',
        });
      return {
        path: entryPaths.lists + '?view=plan',
        file: { format: 'rezics.reading-plan/1', plan: input.plan },
        review: 'Open the file as JSON in Lists. Sign in and choose Review plan to verify placements before saving.',
      };
    case 'read_next':
      return link(entryPaths.library + '/books?view=next', 'Check the signed-in reader and queue order before edits.');
    case 'library_operation':
      return link(
        entryPaths.library,
        'Open details from the private receipt. Check the phase, deadlines and outcomes before retrying.',
      );
    case 'bookmarks':
      return link(
        entryPaths.library + '/continue?section=bookmarks',
        'Select passages in Bookmarks and review the report before saving a private note.',
      );
    case 'journal':
      return link(entryPaths.notes + '?view=journal', 'Pick saved memos and review the passages before drafting.');
    case 'studio':
      return link(entryPaths.studio, 'Choose the saved chapter and compare the returned copy before accepting edits.');
    case 'pages':
      return link(entryPaths.pages, 'Choose the current Page and review team access before editing.');
    case 'page':
    case 'blog':
      return link(
        (input.kind === 'blog' ? '/blogs/' : '/pages/') + input.pageId + (input.slug ? '/posts/' + input.slug : ''),
        'Check the current publication and audience before sharing.',
      );
  }
}

export function viewTools(webOrigin?: string) {
  const web = origin(webOrigin);
  return [
    tool(
      'rezics_view',
      'Prepare one Web destination locally. Use only verified public IDs and approved public filters. ' +
        'Keep a chapter plan file separate and private. Private reviews start at fixed entries. ' +
        'This checks no access, opens nothing and approves no change.',
      t.Object({ locale, target }, closed),
      ({ locale, target }) => {
        const view = destination(target);
        const path = '/' + locale + view.path;
        return { ...view, path, ...(web && { url: web + path }) };
      },
      'local',
    ),
  ];
}
