import { readPublicViews } from '../access/public-views.ts';
import { allowRealmRead } from '../community/realm.ts';
import { prepareRealmRead } from './boards.ts';
import { accessCheck } from './access-port.ts';
import type { AccessCheck, Actor } from '../request/access.ts';
import { CommandUnavailableError } from '../command/command.ts';
import { ProblemError } from '../http/problem-error.ts';
import { readPartition } from '../partition/partition.ts';
import { partitionOf, routeOf } from '../route/route.ts';
import type { CursorBinding } from '../tokens/cursor.ts';
import { isErasedPlaceholder, type AnchoredPosition, type ReadContext } from './model.ts';
import { decodeAuthorItemKey, encodeAuthorItemKey, type AuthorItemCursorKey } from './author-item-cursor.ts';
import {
  ContentNotFoundError,
  readThread,
  readPost,
  type ItemView,
  type ContentReadDependencies,
  type ThreadView,
} from './reads.ts';
import threadPage from './author-item-threads.sql';
import postPage from './author-item-posts.sql';
import { issueAuthorContributionSelection } from './author-contribution-actions.ts';
import { withAuthorReadConnection } from './author-read-connection.ts';
import type { AuthorContributionSelection } from './author-contribution-actions-schema.ts';
export { decodeAuthorItemKey, encodeAuthorItemKey } from './author-item-cursor.ts';
export type { AuthorItemCursorKey } from './author-item-cursor.ts';
import {
  prepareAuthorItemContext,
  type AuthorContextReference,
  type AuthorItemContext,
} from './author-item-context.ts';

export type AuthorThreadKind = 'discussion' | 'review';
export type AuthorPageInput = { cursor?: string; limit?: number; realmId?: string };
export type AuthorThreadPageInput = AuthorPageInput & { kind?: AuthorThreadKind };
export type AuthorPostEntry = Extract<ItemView, { availability: 'available' }> & {
  thread: { id: string; title: string | null };
} & Partial<AuthorItemContext>;
export type AuthorThreadEntry = ThreadView & Partial<AuthorItemContext>;
export type AuthorItemDependencies = ContentReadDependencies & { routeKey: Uint8Array; cursorNow: () => number };
export type AuthorPage<T> = {
  entries: readonly T[];
  nextCursor: string | null;
  anchors: readonly AnchoredPosition[];
  actionSelection?: AuthorContributionSelection;
};
type Key = AuthorItemCursorKey;
type Candidate = Key & { threadId: string };
type List = 'threads' | 'posts';

const PAGE_LIMIT = 20;
const SCAN_FACTOR = 4;
function binding(
  accountId: string,
  list: List,
  kind: AuthorThreadKind | null,
  actor: Actor,
  realmId?: string,
): CursorBinding {
  return {
    operation: 'author.items.list',
    parameters: {
      accountId,
      ...(realmId !== undefined ? { realmId } : {}),
      list,
      kind,
      viewer: actor.kind === 'account' ? actor.accountId : null,
    },
  };
}

async function candidates(
  dependencies: AuthorItemDependencies,
  accountId: string,
  context: ReadContext,
  input: AuthorPageInput,
  list: List,
  kind: AuthorThreadKind | null,
  limit: number,
  scope: CursorBinding,
  now: number,
  presentationCheck: AccessCheck | null,
  realmCheck: AccessCheck | null,
): Promise<{ candidates: readonly Candidate[]; anchor: AnchoredPosition }> {
  const route = routeOf(accountId);
  if (route === null) throw new ContentNotFoundError();
  return withAuthorReadConnection(dependencies.pool, context.deadline, async (client) => {
    const partition = await readPartition(client, partitionOf(route));
    if (!partition) throw new CommandUnavailableError('deadline', partitionOf(route));
    if (partition.writeState === 'moved')
      throw new CommandUnavailableError('moved', partitionOf(route), partition.movedTo);
    if (realmCheck && !(await allowRealmRead(realmCheck, client))) throw new ContentNotFoundError();
    const after =
      input.cursor === undefined
        ? null
        : decodeAuthorItemKey(dependencies.tokens, scope, input.cursor, partition.epoch, now);
    const views = (await readPublicViews(client, [accountId])).get(accountId);
    const enabled = list === 'posts' || kind === 'discussion' ? views?.posts : views?.reviews;
    const self = context.actor.kind === 'account' && context.actor.accountId === accountId;
    if (!enabled && !self) {
      const actingFor = presentationCheck ? await presentationCheck(client) : false;
      if (!actingFor) {
        return { candidates: [], anchor: { partition, epoch: partition.epoch, position: partition.position } };
      }
    }
    const parameters = {
      route,
      author_account_id: accountId,
      kind,
      has_after: after !== null,
      after_at: after?.createdAt ?? 'infinity',
      after_item_id: after?.itemId ?? '00000000-0000-0000-0000-000000000000',
      limit,
    };
    const page = list === 'threads' ? threadPage : postPage;
    const rows = await client.query<(typeof threadPage)['~reylo']['element']>(
      page.sql,
      page.params.map((name) => parameters[name as keyof typeof parameters]),
    );
    return {
      candidates: rows.rows.map((row) => ({
        itemId: row.item_id,
        threadId: row.thread_id,
        createdAt: row.created_at!,
      })),
      anchor: { partition, epoch: partition.epoch, position: partition.position },
    };
  });
}

function listed(item: { availability: string; visibility?: string }): boolean {
  return item.availability === 'available' && (item.visibility === 'published' || item.visibility === 'protected');
}

async function listAuthorItems(
  dependencies: AuthorItemDependencies,
  accountId: string,
  request: ReadContext,
  selection: AuthorPageInput,
  list: List,
  kind: AuthorThreadKind | null,
): Promise<AuthorPage<AuthorThreadEntry | AuthorPostEntry>> {
  const context = { ...request, ...(selection.realmId === undefined ? {} : { authorRealmId: selection.realmId }) };
  const input = { ...selection };
  const limit = input.limit ?? PAGE_LIMIT;
  if (!Number.isInteger(limit) || limit < 1 || limit > PAGE_LIMIT) throw new RangeError('Page limit must be 1 to 20');
  const now = dependencies.cursorNow();
  if (!Number.isSafeInteger(now)) throw new TypeError('Invalid content cursor');
  const scope = binding(accountId, list, kind, context.actor, input.realmId);
  const realmCheck =
    input.realmId === undefined
      ? null
      : await prepareRealmRead(dependencies, context.actor, input.realmId, context.deadline);
  if (input.realmId !== undefined && !realmCheck) throw new ContentNotFoundError();
  const accountRoute = routeOf(accountId);
  const self = context.actor.kind === 'account' && context.actor.accountId === accountId;
  // Account presentation uses account:update for authorized editors, including
  // an organization's acting owners. Reuse that rule for its private lists.
  const presentationCheck =
    accountRoute !== null && context.actor.kind === 'account' && !self
      ? await accessCheck(
          dependencies.access,
          context.actor,
          'account:update',
          { route: accountRoute, id: accountId },
          { pool: dependencies.pool, deadline: context.deadline },
        )
      : null;
  const page = await candidates(
    dependencies,
    accountId,
    context,
    input,
    list,
    kind,
    limit * SCAN_FACTOR,
    scope,
    now,
    presentationCheck,
    realmCheck,
  );
  const entries: (AuthorThreadEntry | AuthorPostEntry)[] = [];
  const selected: AuthorContextReference[] = [];
  const anchors = [page.anchor];
  let scanned = 0;
  let last: Candidate | undefined;
  // The author snapshot is released before any thread or board home is opened.
  while (scanned < page.candidates.length && entries.length < limit) {
    const candidate = page.candidates[scanned++]!;
    last = candidate;
    const result = await readThread(dependencies, candidate.threadId, context);
    anchors.push(result.anchor);
    const thread = result.value;
    if (!thread || !listed(thread)) continue;
    if (list === 'threads') {
      if (thread.authorId === accountId && thread.kind === kind && listed(thread.firstPost)) {
        entries.push(thread);
        selected.push({ thread });
      }
    } else {
      // Opening-post erasure leaves reply context readable, with the disclosed null title.
      if (thread.firstPost.availability !== 'erased' && !listed(thread.firstPost)) continue;
      if ('visibility' in thread.firstPost && !['published', 'protected'].includes(thread.firstPost.visibility))
        continue;
      if (candidate.itemId === thread.firstPost.id) continue;
      const post = await readPost(dependencies, candidate.threadId, candidate.itemId, context);
      anchors.push(post.anchor);
      if (
        post.value &&
        !isErasedPlaceholder(post.value) &&
        post.value.availability === 'available' &&
        listed(post.value) &&
        post.value.authorId === accountId
      ) {
        entries.push({ ...post.value, thread: { id: thread.id, title: thread.title } });
        selected.push({ thread, post: post.value });
      }
    }
  }
  const hasMore = scanned < page.candidates.length || page.candidates.length === limit * SCAN_FACTOR;
  const prepared = await prepareAuthorItemContext(dependencies, selected, context);
  const contexts = await prepared.finish();
  // Reobserve the account after owner hydration, then close over the original
  // Content keys. No replacement cohort or new frontier is selected here.
  const final = await withAuthorReadConnection(dependencies.pool, context.deadline, async (client) => {
    if (realmCheck && !(await allowRealmRead(realmCheck, client))) throw new ContentNotFoundError();
    const partition = await readPartition(client, partitionOf(accountRoute!));
    if (!partition || partition.writeState === 'moved' || partition.epoch !== page.anchor.epoch)
      throw new ProblemError('dependency_unavailable');
    const views = (await readPublicViews(client, [accountId])).get(accountId);
    const enabled = list === 'posts' || kind === 'discussion' ? views?.posts : views?.reviews;
    if (!enabled && !self && !(presentationCheck && (await presentationCheck(client))) && entries.length > 0)
      throw new ProblemError('dependency_unavailable');
    return { partition, epoch: partition.epoch, position: partition.position };
  });
  anchors.push(final);

  await prepared.confirm();
  anchors.push(...prepared.anchors);
  // Keep this as the last source pass: a revision replacement during Semantic,
  // parent or final Account work cannot become a successful replacement page.
  for (const reference of selected) {
    const thread = await readThread(dependencies, reference.thread.id, context);
    anchors.push(thread.anchor);
    if (JSON.stringify(thread.value) !== JSON.stringify(reference.thread))
      throw new ProblemError('dependency_unavailable');
    if (reference.post) {
      const post = await readPost(dependencies, reference.thread.id, reference.post.id, context);
      anchors.push(post.anchor);
      if (JSON.stringify(post.value) !== JSON.stringify(reference.post))
        throw new ProblemError('dependency_unavailable');
    }
  }
  return {
    entries: entries.map((entry) => {
      const itemContext = contexts.get(entry.id);
      if (list === 'posts' && itemContext) {
        const { reviewContext: _reviewContext, ...postContext } = itemContext;
        return { ...entry, ...postContext };
      }
      return { ...entry, ...itemContext };
    }),
    anchors,
    ...(context.actor.kind === 'anonymous' && selected.length > 0
      ? {
          actionSelection: issueAuthorContributionSelection(
            dependencies.tokens,
            accountId,
            list === 'posts' ? 'posts' : kind === 'review' ? 'reviews' : 'discussion',
            input.cursor,
            selected,
            final,
            now,
          ),
        }
      : {}),
    nextCursor: hasMore && last ? encodeAuthorItemKey(dependencies.tokens, scope, last, page.anchor.epoch, now) : null,
  };
}

export async function listAuthorThreads(
  dependencies: AuthorItemDependencies,
  accountId: string,
  context: ReadContext,
  input: AuthorThreadPageInput = {},
): Promise<AuthorPage<AuthorThreadEntry>> {
  const pageContext: ReadContext = { actor: context.actor, deadline: context.deadline };
  const { cursor, limit, kind: requestedKind } = input;
  const pageInput: AuthorPageInput = {
    ...(cursor === undefined ? {} : { cursor }),
    ...(limit === undefined ? {} : { limit }),
    ...(input.realmId === undefined ? {} : { realmId: input.realmId }),
  };
  const kind = requestedKind ?? 'discussion';
  if (kind !== 'discussion' && kind !== 'review') throw new TypeError('Invalid author thread kind');
  return (await listAuthorItems(
    dependencies,
    accountId,
    pageContext,
    pageInput,
    'threads',
    kind,
  )) as AuthorPage<AuthorThreadEntry>;
}

export async function listAuthorPosts(
  dependencies: AuthorItemDependencies,
  accountId: string,
  context: ReadContext,
  input: AuthorPageInput = {},
): Promise<AuthorPage<AuthorPostEntry>> {
  const pageContext: ReadContext = { actor: context.actor, deadline: context.deadline };
  const { cursor, limit } = input;
  const pageInput: AuthorPageInput = {
    ...(cursor === undefined ? {} : { cursor }),
    ...(limit === undefined ? {} : { limit }),
    ...(input.realmId === undefined ? {} : { realmId: input.realmId }),
  };
  return (await listAuthorItems(
    dependencies,
    accountId,
    pageContext,
    pageInput,
    'posts',
    null,
  )) as AuthorPage<AuthorPostEntry>;
}
