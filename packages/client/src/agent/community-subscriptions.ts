import { Type as t } from 'typebox';
import { Value } from 'typebox/value';
import type { KernelClient } from '../index.ts';
import {
  alternatives,
  cursor,
  invalid,
  nextCursor,
  requireNoContent,
  requireOperations,
  revision,
} from './community-common.ts';
import { AgentError, closed, command, id, result, tool, type AgentContext } from './runtime.ts';

type Follow = NonNullable<Awaited<ReturnType<ReturnType<KernelClient['follows']>['get']>>['data']>['follow'];

function edge(owner: string, row: Follow) {
  const { ownerId, state, reason, targetId, targetType, target, updatedAt, audience } = row;
  if (ownerId !== owner || !targetId || (state !== 'following' && state !== 'unfollowed')) throw invalid();
  const destination = row.destination;
  if (targetType === 'page' || destination?.kind === 'page') {
    if (targetType !== 'page' || !Value.Check(id, targetId)) throw invalid();
    const item = { state, reason, targetId, targetType, updatedAt, audience };
    if (!target || !destination || destination.kind === 'unavailable')
      return { ...item, target: null, destination: null };
    if (
      destination.kind !== 'page' ||
      destination.pageId !== targetId ||
      !('id' in target) ||
      target.id !== targetId ||
      !('type' in target) ||
      target.type !== 'page' ||
      typeof target.label !== 'string'
    )
      throw invalid();
    return {
      ...item,
      target: { id: targetId, type: 'page', label: target.label },
      destination: { kind: 'page', pageId: targetId },
    };
  }
  const label = target && 'label' in target ? target.label : null;
  return {
    state,
    reason,
    targetId,
    targetType,
    updatedAt,
    audience,
    target:
      !target || !('id' in target) || row.destination?.kind === 'unavailable'
        ? null
        : 'displayName' in target
          ? { accountId: target.id, kind: target.kind, displayName: target.displayName, handle: row.accountHandle }
          : { id: target.id, type: target.type, label: typeof label === 'string' ? label : label?.value },
  };
}

const followKind = t.Union([
  t.Literal('actor'),
  t.Literal('organization'),
  t.Literal('subject'),
  t.Literal('realm'),
  t.Literal('realm_category'),
  t.Literal('collection'),
  t.Literal('zone'),
  t.Literal('page'),
]);

export function followTools(context: AgentContext) {
  return [
    tool(
      'follow_target',
      'Resolve an authorId or current handle without @ to the exact account Subject used for a follow. Check the returned author and handle. A renamed or unavailable handle needs a fresh lookup.',
      t.Object(
        {
          authorId: t.Optional(id),
          handle: t.Optional(t.String({ pattern: '^[a-z0-9][a-z0-9_-]{0,63}$' })),
        },
        { ...closed, minProperties: 1, maxProperties: 1 },
      ),
      async ({ authorId, handle }) => {
        const accounts = context.kernel().accounts;
        if (authorId) {
          const { accounts: rows } = result(await accounts.get({ query: { ids: authorId } }));
          const author = rows[0];
          if (
            rows.length !== 1 ||
            !author ||
            author.id !== authorId ||
            author.state !== 'active' ||
            !author.handle ||
            ('movedTo' in author && author.movedTo !== undefined)
          )
            throw invalid();
          handle = author.handle;
        }
        if (!handle) throw invalid();
        const { accounts: rows } = result(await accounts.get({ query: { handle } }));
        const author = rows[0];
        if (
          rows.length !== 1 ||
          !author ||
          author.state !== 'active' ||
          author.handle !== handle ||
          (authorId && author.id !== authorId) ||
          ('movedTo' in author && author.movedTo !== undefined) ||
          !('subject' in author) ||
          !author.subject?.id ||
          !author.subject.label ||
          !author.subject.type
        )
          throw new AgentError('Check the current author and handle before following.');
        return { authorId: author.id, handle, targetId: author.subject.id };
      },
      { access: 'private', operations: ['account.read_public_identity'] },
    ),
    tool(
      'follow_list',
      'List one private page of active follows, including unavailable targets. Filter by kind before paging. Accounts use their Subject targetId. Use a disclosed Page destination for page_read.',
      t.Object({ kind: t.Optional(followKind), cursor }, closed),
      async ({ kind, cursor }) => {
        const selection =
          kind === 'actor' || kind === 'organization'
            ? { targetType: 'subject' as const, accountKind: kind }
            : kind
              ? { targetType: kind }
              : {};
        const page = result(
          await context
            .kernel()
            .follows.get({ query: { view: 'FULL', limit: 20, ...selection, ...(cursor && { cursor }) } }),
        );
        if (page.follows.length > 20) throw invalid();
        const items = page.follows.map((row) => {
          if (row.state !== 'following' || (selection.targetType && selection.targetType !== row.targetType))
            throw invalid();
          return edge(context.account(), row);
        });
        return { items, nextCursor: nextCursor(page.next, cursor) };
      },
      { access: 'private', operations: ['follow.list'] },
    ),
    tool(
      'follow_read',
      'Check one personal follow, its origin, current audience and visible destination. A missing record does not establish access to the target.',
      t.Object({ targetId: id }, closed),
      async ({ targetId }) => {
        const { follow } = result(
          await context
            .kernel()
            .follows({ targetId })
            .get({ query: { view: 'FULL' } }),
        );
        if (follow.targetId !== targetId) throw invalid();
        return edge(context.account(), follow);
      },
      { access: 'private', operations: ['follow.get'] },
    ),
    tool(
      'follow_set',
      'Follow privately or remove one exact follow. Repeating a follow preserves its audience. Removal defaults to a private edge. A public listing requires expectedAudience public and publish access. Review a changed audience before retrying.',
      t.Object(
        {
          targetId: id,
          following: t.Boolean(),
          expectedAudience: t.Optional(t.Union([t.Literal('private'), t.Literal('public')])),
          key: id,
        },
        closed,
      ),
      async ({ targetId, following, expectedAudience, key }) => {
        if (following && expectedAudience !== undefined)
          throw new AgentError('Choose an expected audience only when removing a follow.');
        if (expectedAudience === 'public' && !context.canAccess('publish'))
          throw new AgentError('Removing a public follow requires publish access.');
        requireOperations(context, following ? 'follow.put' : 'follow.delete');
        const route = context.kernel().follows({ targetId });
        const { follow } = following
          ? result(await route.put(undefined, { ...command(key), query: { audience: 'private' } }))
          : result(
              await route.delete(undefined, {
                ...command(key),
                query: { expectedAudience: expectedAudience ?? 'private' },
              }),
            );
        if (
          follow.ownerId !== context.account() ||
          follow.targetId !== targetId ||
          follow.state !== (following ? 'following' : 'unfollowed')
        )
          throw new AgentError('Unexpected follow receipt. Read the current edge before retrying.');
        return { targetId, targetType: follow.targetType, state: follow.state, updatedAt: follow.updatedAt };
      },
      alternatives('draft', ['follow.put', 'follow.delete']),
      'replace',
    ),
  ];
}

const kind = t.Union([t.Literal('thread'), t.Literal('publication')]);
const publication = { placeId: id, kind: t.Union([t.Literal('discussion'), t.Literal('review')]) };
const watchSelection = t.Object(
  { choiceIds: t.Array(id, { minItems: 1, maxItems: 32, uniqueItems: true }), policyRevision: revision },
  closed,
);
const watchRevision = t.Integer({ minimum: 0, maximum: 2_147_483_646 });

export function watchTools(context: AgentContext) {
  return [
    tool(
      'watch_list',
      'Read one private page of thread or publication subscriptions. Keep kind with nextCursor. Unavailable targets retain only the watch identity needed for removal.',
      t.Object({ kind, cursor }, closed),
      async (query) => {
        const accountId = context.account();
        const page = result(
          await context
            .kernel()
            .accounts({ accountId })
            .watches.get({ query: { ...query, limit: 20 } }),
        );
        if (page.viewer.state !== 'current' || page.viewer.accountId !== accountId || page.items.length > 20)
          throw invalid();
        const items = page.items.map((item) => {
          const { command, kind, state } = item;
          if (
            kind !== query.kind ||
            command.kind !== kind ||
            command.watchId !== item.id ||
            command.expectedRevision !== item.revision
          )
            throw invalid();
          const entry = { kind, state, watchId: item.id, expectedRevision: item.revision, createdAt: item.createdAt };
          if (item.state !== 'available') return entry;
          return {
            ...entry,
            resourceId: item.resourceId,
            title: item.title,
            place: item.place,
            ...(item.kind === 'publication' && item.scope !== undefined && { scope: item.scope }),
          };
        });
        return { items, remove: page.actions.remove, nextCursor: nextCursor(page.next, query.cursor) };
      },
      { access: 'private', operations: ['watch.list'] },
    ),
    tool(
      'watch_remove',
      'Stop the exact watch episode returned by watch_list, including a concealed target. Use its kind, watchId and revision. A later rewatch has its own identity.',
      t.Object({ kind, watchId: id, expectedRevision: watchRevision, key: id }, closed),
      async ({ watchId, kind, expectedRevision, key }) => {
        const route = context.kernel().accounts({ accountId: context.account() }).watches({ watchId });
        const { removed } = result(await route.delete({ expectedRevision }, { ...command(key), query: { kind } }));
        if (removed !== true) throw new AgentError('Read watch_list again before retrying removal.');
        return { watchId, removed };
      },
      { access: 'draft', operations: ['watch.remove'] },
      'replace',
    ),
    tool(
      'thread_watch',
      'Read your current reply subscription for a discussion. A watch is independent of a follow or unread marker.',
      t.Object({ threadId: id }, closed),
      async ({ threadId }) => {
        const { watching } = result(await context.kernel().threads({ id: threadId }).watch.get());
        if (typeof watching !== 'boolean') throw invalid();
        return { threadId, watching };
      },
      { access: 'private', operations: ['thread.watch_state'] },
    ),
    tool(
      'thread_watch_set',
      'Start or stop your reply subscription to one thread. This sets a state without a key. Read thread_watch after a lost response before deciding whether to repeat it.',
      t.Object({ threadId: id, watching: t.Boolean() }, closed),
      async ({ threadId, watching }) => {
        requireOperations(context, watching ? 'thread.watch' : 'thread.unwatch');
        const watch = context.kernel().threads({ id: threadId }).watch;
        requireNoContent(watching ? await watch.put() : await watch.delete());
        return { threadId, watching };
      },
      alternatives('draft', ['thread.watch', 'thread.unwatch']),
      'replace',
    ),
    tool(
      'publication_watch',
      'Check the current watch for new discussions or reviews in one place. Missing scope means the whole place, null or incomplete scope hides choices. Never infer a replacement from a partial scope.',
      t.Object(publication, closed),
      async ({ placeId, kind }) => {
        const route = context.kernel()['publication-places']({ placeId }).watch;
        const page = result(await route.get({ query: { kind } }));
        if (
          page.accountId !== context.account() ||
          page.placeId !== placeId ||
          page.viewer.state !== 'current' ||
          typeof page.viewer.watching !== 'boolean' ||
          !Value.Check(revision, page.viewer.revision)
        )
          throw invalid();
        const { watching, scope } = page.viewer;
        return { placeId, kind, watching, revision: page.viewer.revision, scope, actions: page.actions };
      },
      { access: 'private', operations: ['publication_place.get_watch'] },
    ),
    tool(
      'publication_watch_set',
      'Set one place watch at its current revision. For direct Realm discussion options, supply all choice IDs and the policy revision. Changing an active scope requires replace. Omitting selection while watching requests the whole place.',
      t.Object(
        {
          ...publication,
          expectedRevision: watchRevision,
          watching: t.Boolean(),
          selection: t.Optional(watchSelection),
          replace: t.Optional(t.Literal(true)),
          key: id,
        },
        closed,
      ),
      async ({ placeId, kind, key, ...change }) => {
        if ((!change.watching && (change.selection || change.replace)) || (kind !== 'discussion' && change.selection))
          throw new AgentError('Check the watch scope and selected action.');
        const route = context.kernel()['publication-places']({ placeId }).watch;
        const receipt = result(await route.put(change, { ...command(key), query: { kind } }));
        const alreadySet =
          !change.replace && change.expectedRevision > 0 && receipt.revision === change.expectedRevision;
        if ((!alreadySet && receipt.revision !== change.expectedRevision + 1) || receipt.watching !== change.watching)
          throw new AgentError('Unexpected watch receipt. Check this place before retrying.');
        return { placeId, kind, watching: receipt.watching, revision: receipt.revision };
      },
      { access: 'draft', operations: ['publication_place.set_watch'] },
      'replace',
    ),
  ];
}
