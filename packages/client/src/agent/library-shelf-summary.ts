import { Type as t } from 'typebox';
import { Value } from 'typebox/value';
import { entryRecord, priority, view, type Entries } from './library-entry-record.ts';
import { labelAssignmentTool } from './library-label-assignments.ts';
import { checkPage, invalid, page, unexpected, vocabulary } from './library-requests.ts';
import { closed, language, result, tool, type AgentContext } from './runtime.ts';

const type = t.String({ pattern: '^[a-z][a-z0-9_]*:[\\x21-\\x7e]+$' });
const count = t.Integer({ minimum: 0, maximum: Number.MAX_SAFE_INTEGER });
const bucket = t.Object({ total: count, shown: count }, closed);
const tabs = t.Object(
  {
    all: bucket,
    in_progress: bucket,
    planned: bucket,
    completed: bucket,
    paused: bucket,
    dropped: bucket,
    collections: bucket,
  },
  closed,
);

const entries = 'library_entry.list';
const selection = { state: t.Optional(vocabulary), view, language: t.Optional(language), ...page };
const titleMatch = t.Optional(t.String({ minLength: 1, maxLength: 128 }));
const ordered = t.Object(
  {
    ...selection,
    orderBy: t.Enum(['lastActivity', 'createdAt', 'finishedAt', 'personalScore', 'priority', 'title']),
    direction: t.Optional(t.Enum(['asc', 'desc'])),
    type: t.Optional(type),
    titlePrefix: titleMatch,
    titleContains: titleMatch,
    page: t.Optional(t.Integer({ minimum: 1, maximum: 2_147_483_647 })),
  },
  closed,
);
type List = Entries['get']['query'] & { language?: string };

async function list(context: AgentContext, { language, view = 'BASIC', limit = 6, ...rest }: List) {
  const query = { ...rest, view, limit };
  const { orderBy, page, cursor, state, titlePrefix, titleContains } = query;
  const term = titlePrefix ?? titleContains;
  if (
    term !== undefined &&
    (orderBy !== 'title' ||
      (titlePrefix && titleContains) ||
      !term.trim() ||
      term.length > 128 ||
      /[\p{Cc}\p{Cs}]/u.test(term))
  )
    invalid('Use one nonempty titlePrefix or titleContains with title order.');
  if (
    page &&
    (cursor ||
      !orderBy ||
      !['lastActivity', 'createdAt', 'finishedAt'].includes(orderBy) ||
      (state && !['in_progress', 'planned', 'completed', 'paused', 'dropped'].includes(state)))
  )
    invalid('Use a numbered date page for all entries or a standard status, or use a cursor.');
  if (orderBy === 'personalScore' && !context.canUseAction(entries, 'rating:vote'))
    invalid('This grant does not include personal scores on the shelf.');
  const { libraryEntries, navigation, scoreQuestion, next } = result(
    await context.kernel().libraryEntries.get({
      query,
      ...(language && { headers: { 'accept-language': language } }),
    }),
  );
  checkPage(libraryEntries, next, query);
  if (
    page &&
    (navigation?.page !== page ||
      !Value.Check(count, navigation.pages) ||
      !Value.Check(count, navigation.through) ||
      typeof navigation.sparse !== 'boolean')
  )
    unexpected();
  if (orderBy === 'personalScore' && !scoreQuestion) unexpected();
  return {
    libraryEntries: libraryEntries.map((row) => {
      if (state && row.state !== state) unexpected();
      const record = entryRecord(row);
      if (!orderBy) return record;
      if (!('lastActivityAt' in row)) unexpected();
      // The sort is authoritative. Missing priority in an ordered response carries no rank evidence.
      if (orderBy === 'priority' && row.priority != null && !Value.Check(priority, row.priority)) unexpected();
      return {
        ...record,
        lastActivityAt: row.lastActivityAt,
        finishedAt: row.finishedAt,
        ...(orderBy === 'priority' && row.priority !== undefined && { priority: row.priority }),
        ...(orderBy === 'title' && { titleCoverage: row.titleCoverage }),
        ...(orderBy === 'personalScore' && { personalScore: row.personalScore }),
      };
    }),
    ...(page && navigation && { navigation }),
    ...(orderBy === 'personalScore' && { scoreQuestion }),
    next,
  };
}

export function shelfTools(context: AgentContext) {
  return [
    tool(
      'library_shelf_summary',
      'Read private Library tab totals. Supply an exact Type ID from library_shelf_types for shown counts. Collections ignore that filter. The total includes custom states outside the five standard tabs.',
      t.Object({ type: t.Optional(type) }, closed),
      async (query) => {
        const response = result(await context.kernel().libraryShelfSummary.get({ query }));
        if (!Value.Check(tabs, response.tabs)) unexpected();
        for (const [name, { total, shown }] of Object.entries(response.tabs)) {
          if (shown > total || ((!query.type || name === 'collections') && shown !== total)) unexpected();
        }
        return { tabs: response.tabs };
      },
      { access: 'private', operations: ['library_shelf.summary'] },
    ),
    tool(
      'library_shelf_types',
      'Read one page of exact Type IDs and counts on this private shelf. Repeat with next as cursor and the same limit until next is null.',
      t.Object(page, closed),
      async ({ limit = 6, ...rest }) => {
        const query = { ...rest, limit };
        const { types, next } = result(await context.kernel().libraryShelfTypes.get({ query }));
        checkPage(types, next, query);
        if (types.some((row) => !Value.Check(type, row.type) || !Value.Check(count, row.count))) unexpected();
        return { types, next };
      },
      { access: 'private', operations: ['library_shelf.types'] },
    ),
    tool(
      'library_entry_list',
      'Page exact personal statuses by latest update, optionally filtered by one state ID. BASIC keeps entry identities. FULL adds readable Subject labels and can be sparse. Continue even from an empty page while next is present, preserving the query and limit.',
      t.Object(selection, closed),
      (query) => list(context, query),
      { access: 'private', operations: [entries] },
    ),
    // Sorted reads require a progress action on the list operation itself, even for title or priority.
    ...(context.canUseAction(entries, 'progress_session:list')
      ? [
          tool(
            'library_entry_ordered',
            'Read one ordered shelf page. Title accepts one prefix or substring. Date orders support numbered pages through navigation.through, then follow next as cursor without page. Keep other filters fixed. Missing priority requires an exact library_entry_personal read.',
            ordered,
            (query) => list(context, query),
            { access: 'private', operations: [entries] },
          ),
        ]
      : []),
    labelAssignmentTool(context),
  ];
}
