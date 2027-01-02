import { Type as t, type Static } from 'typebox';
import { Value } from 'typebox/value';
import { alternatives, cursor, invalid, nextCursor, requireOperations } from './community-common.ts';
import { closed, id, result, tool, type AgentContext } from './runtime.ts';

const kind = t.Union([t.Literal('saved'), t.Literal('tracked')]);
const none = t.Object({ state: t.Literal('none') }, closed);
const restart = t.Object({ state: t.Literal('restart') }, closed);
const saved = t.Object({ state: t.Literal('saved'), postId: id }, closed);
const position = t.Union([none, restart, saved]);
export const edge = t.Union([t.Literal('from'), t.Literal('through')]);
const mark = t.Object({ postId: id, edge }, closed);
const lost = t.Object({ state: t.Literal('restart'), version: id }, closed);
const boundary = { state: t.Literal('marked'), version: id, mark };
const next = t.Union([
  t.Object({ state: t.Literal('unread'), postId: id }, closed),
  t.Object({ state: t.Literal('more'), cursor: t.Required(t.Object({ cursor })).properties.cursor }, closed),
  t.Object({ state: t.Literal('caught_up') }, closed),
]);
const tracked = t.Object({ ...boundary, next }, closed);
const frontier = t.Union([none, lost, tracked]);

// Only the stored mark belongs in a review. A new reply can change the destination without moving it.
export const stored = t.Union([position, lost, t.Object(boundary, closed)]);
export type Stored = Static<typeof stored>;

function checkFrontier(value: unknown): Static<typeof frontier> {
  if (!Value.Check(frontier, value)) throw invalid();
  if (value.state === 'marked') {
    const { mark, next } = value;
    if (mark.edge === 'from' && (next.state !== 'unread' || next.postId !== mark.postId)) throw invalid();
    if (mark.edge === 'through' && next.state === 'unread' && next.postId === mark.postId) throw invalid();
  }
  return value;
}

export async function readPosition(context: AgentContext, threadId: string) {
  requireOperations(context, 'thread.reading_position');
  const value = result(await context.kernel().threads({ id: threadId })['reading-position'].get());
  if (!Value.Check(position, value)) throw invalid();
  return value;
}

export async function readFrontier(context: AgentContext, threadId: string) {
  requireOperations(context, 'thread.read_frontier');
  return checkFrontier(result(await context.kernel().threads({ id: threadId })['read-frontier'].get()));
}

export async function readStored(context: AgentContext, threadId: string, choice: Static<typeof kind>): Promise<Stored> {
  if (choice === 'saved') return readPosition(context, threadId);
  const value = await readFrontier(context, threadId);
  if (value.state !== 'marked') return value;
  return { state: value.state, mark: value.mark, version: value.version };
}

const heading = {
  threadId: id,
  title: t.Union([t.String({ maxLength: 1024 }), t.Null()]),
  kind: t.Union([t.Literal('discussion'), t.Literal('review')]),
};
const savedRow = t.Object({ ...heading, position: t.Union([restart, saved]) }, closed);
const trackedRow = t.Object({ ...heading, frontier: t.Union([lost, tracked]) }, closed);

async function shelf(context: AgentContext, choice: Static<typeof kind>, previous?: string) {
  const me = context.kernel().me;
  const options = { query: previous ? { cursor: previous } : {} };
  const isSaved = choice === 'saved';
  requireOperations(context, isSaved ? 'thread.reading_positions' : 'thread.read_frontiers');
  const page = isSaved
    ? result(await me['thread-reading-positions'].get(options))
    : result(await me['thread-read-frontiers'].get(options));
  if (!Array.isArray(page.items) || page.items.length > (isSaved ? 8 : 4)) throw invalid();
  const seen = new Set<string>();
  const items = page.items.map((row) => {
    if (seen.has(row.threadId)) throw invalid();
    seen.add(row.threadId);
    const { threadId, title, kind } = row;
    if (isSaved) {
      if (!Value.Check(savedRow, row)) throw invalid();
      return { threadId, title, kind, destination: row.position };
    }
    if (!Value.Check(trackedRow, row)) throw invalid();
    const value = checkFrontier(row.frontier);
    const destination = value.state === 'marked' ? value.next : { state: 'restart' as const };
    return { threadId, title, kind, destination };
  });
  return { kind: choice, items, nextCursor: nextCursor(page.next, previous) };
}

const audience = t.Union([t.Literal('public'), t.Literal('private')]);
const destination = t.Object(
  {
    resourceKind: t.Union([
      t.Literal('subject'),
      t.Literal('realm'),
      t.Literal('collection'),
      t.Literal('zone'),
      t.Literal('page'),
      t.Literal('realm_category'),
    ]),
    resourceId: id,
    title: t.Union([t.String(), t.Null()]),
    category: t.Optional(t.Union([t.Literal('characters'), t.Literal('concepts'), t.Literal('works')])),
    realmId: t.Optional(id),
  },
  closed,
);

export function forumStateTools(context: AgentContext) {
  return [
    tool(
      'discussion_shelf',
      'List saved reading places or tracked unread boundaries for this account. Continue the same list with nextCursor even after an empty page. Each destination belongs only to that discussion.',
      t.Object({ kind, cursor }, closed),
      ({ kind, cursor }) => shelf(context, kind, cursor),
      alternatives('private', ['thread.reading_positions', 'thread.read_frontiers']),
    ),
    tool(
      'discussion_resume',
      'Check one saved position or tracked unread boundary without moving it. Restart means the old target is unavailable. Use discussion_catch_up to read.',
      t.Object({ threadId: id, kind }, closed),
      async ({ threadId, kind }) =>
        kind === 'saved'
          ? { threadId, kind, position: await readPosition(context, threadId) }
          : { threadId, kind, frontier: await readFrontier(context, threadId) },
      alternatives('private', ['thread.reading_position', 'thread.read_frontier']),
    ),
    tool(
      'follow_records',
      'Read a private page of your follow records by audience, newest saves first. Preserve audience with nextCursor. Only a disclosed destination can lead to further reading.',
      t.Object({ audience: t.Optional(audience), cursor }, closed),
      async (query) => {
        const page = result(await context.kernel().followRecords.get({ query }));
        if (!Array.isArray(page.entries) || page.entries.length > 20) throw invalid();
        const seen = new Set<string>();
        const items = page.entries.map(({ id: targetId, audience: visibility, target }) => {
          if (
            !Value.Check(id, targetId) ||
            seen.has(targetId) ||
            !Value.Check(audience, visibility) ||
            (query.audience && query.audience !== visibility)
          )
            throw invalid();
          seen.add(targetId);
          if (target === null) return { audience: visibility, destination: null };
          if (
            !Value.Check(destination, target) ||
            (target.resourceKind !== 'subject' && target.resourceId !== targetId) ||
            (target.resourceKind === 'realm_category'
              ? !target.category || !target.realmId
              : target.category !== undefined || target.realmId !== undefined)
          )
            throw invalid();
          return { audience: visibility, targetId, destination: target };
        });
        return { items, nextCursor: nextCursor(page.next, query.cursor) };
      },
      { access: 'private', operations: ['follow.records'] },
    ),
  ];
}
