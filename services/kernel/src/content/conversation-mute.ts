import { ProblemError } from '../http/problem-error.ts';
import type { AccessClient, Actor } from '../request/access.ts';
import { routeOf } from '../route/route.ts';
import { decodeListCursor, encodeListCursor } from '../tokens/list-cursor.ts';
import { accessCheck, readAccount } from './access-port.ts';
import {
  conversationMuteApplies,
  findActiveConversationMute,
  lockConversationMute,
  pageActiveConversationMutes,
  writeConversationMute,
} from './conversation-mute-store.ts';
import { isContentUuid } from './contract/vocabulary.ts';
import { withWritableNoticeRoute } from './notices.ts';
import { withNoticeInboxReadConnection } from './notice-inbox-read-connection.ts';
import { ContentNotFoundError, readThread, readThreadOpeningMetadata, type ContentReadDependencies } from './reads.ts';

type MuteActor = Extract<Actor, { kind: 'account' }>;
type MuteTarget = { state: 'available'; threadId: string; title: string | null } | { state: 'withheld' };
type MutePage = {
  viewer: { accountId: string };
  items: { id: string; target: MuteTarget }[];
  next: string | null;
};

export const CONVERSATION_MUTE_PAGE_SIZE = 20;
const MUTE_LIST_ROUTE = 'GET /v1/accounts/{accountId}/notification-mutes';
const MUTE_CURSOR_EPOCH = 1;
const MUTE_PROJECTION_CONCURRENCY = 4;

async function prepareMuteViewer(
  dependencies: ContentReadDependencies,
  actor: Actor,
  action: 'account:read' | 'account:update',
  deadline: number,
) {
  if (actor.kind !== 'account') throw new ProblemError('not_found');
  const route = routeOf(actor.accountId);
  if (route === null) throw new ProblemError('not_found');
  const owner = { route, accountId: actor.accountId };
  const admits = await accessCheck(
    dependencies.access,
    actor,
    action,
    { route, id: actor.accountId },
    { pool: dependencies.pool, deadline },
  );
  const assertViewer = async (client: AccessClient) => {
    const account = await readAccount(client, route, actor.accountId);
    if (
      !account ||
      account.accountId !== actor.accountId ||
      account.kind !== 'actor' ||
      account.state !== 'active' ||
      account.fenced ||
      !Number.isSafeInteger(actor.authnEpoch) ||
      actor.authnEpoch <= 0 ||
      BigInt(actor.authnEpoch) < account.minimumAuthnEpoch ||
      !(await admits(client))
    )
      throw new ProblemError('not_found');
  };
  return { owner, assertViewer };
}

async function discloseMuteTarget(
  dependencies: ContentReadDependencies,
  actor: Actor,
  threadId: string,
  deadline: number,
): Promise<MuteTarget> {
  try {
    const opening = await readThreadOpeningMetadata(dependencies, threadId, { actor, deadline });
    if (opening?.threadId === threadId && opening.documentKind === 'opening')
      return { state: 'available', threadId, title: opening.title };
  } catch (error) {
    if (!(error instanceof ContentNotFoundError)) throw error;
  }
  return { state: 'withheld' };
}

/** A private point operation. A clear can remove an existing choice after thread access changes. */
export async function conversationNoticeMute(
  dependencies: ContentReadDependencies,
  actor: Actor,
  threadId: string,
  deadline: number,
  muted?: boolean,
): Promise<{ muted: boolean }> {
  if (routeOf(threadId) === null) throw new ProblemError('not_found');
  const { owner, assertViewer } = await prepareMuteViewer(
    dependencies,
    actor,
    muted === undefined ? 'account:read' : 'account:update',
    deadline,
  );
  const key = { ...owner, threadId };
  if (muted !== false) {
    await withNoticeInboxReadConnection(dependencies.pool, deadline, assertViewer);
    try {
      const { value: thread } = await readThread(dependencies, threadId, { actor, deadline });
      if (
        thread?.id !== threadId ||
        thread.availability !== 'available' ||
        (thread.visibility !== 'published' && thread.visibility !== 'protected') ||
        thread.firstPost.availability !== 'available'
      )
        throw new ProblemError('not_found');
    } catch (error) {
      if (error instanceof ContentNotFoundError) throw new ProblemError('not_found');
      throw error;
    }
  }
  if (muted === undefined)
    return withNoticeInboxReadConnection(dependencies.pool, deadline, async (client) => {
      await assertViewer(client);
      return { muted: await conversationMuteApplies(client, key) };
    });
  return withWritableNoticeRoute(
    dependencies.pool,
    owner.route,
    async (client) => {
      await assertViewer(client);
      await lockConversationMute(client, key);
      await writeConversationMute(client, key, muted, dependencies.clock());
      return { muted };
    },
    deadline,
  );
}

export async function listConversationNoticeMutes(
  dependencies: ContentReadDependencies,
  actor: MuteActor,
  deadline: number,
  input: { limit: number; cursor?: string },
): Promise<MutePage> {
  const { owner, assertViewer } = await prepareMuteViewer(dependencies, actor, 'account:read', deadline);
  const { limit, cursor } = input;
  const binding = {
    route: MUTE_LIST_ROUTE,
    viewer: owner.accountId,
    query: { limit, clientId: actor.clientId, authnEpoch: actor.authnEpoch },
  };
  let after: string | null = null;
  const rows = await withNoticeInboxReadConnection(dependencies.pool, deadline, async (client) => {
    await assertViewer(client);
    if (cursor !== undefined) {
      const decoded = await decodeListCursor(dependencies.tokens, binding, cursor, dependencies.clock());
      if (
        !decoded.ok ||
        decoded.epoch !== MUTE_CURSOR_EPOCH ||
        decoded.after.length !== 1 ||
        !isContentUuid(decoded.after[0])
      )
        throw new ProblemError('invalid_cursor');
      after = decoded.after[0];
    }
    return pageActiveConversationMutes(client, owner, limit + 1, after);
  });

  const page = rows.slice(0, limit);
  const items: MutePage['items'] = [];
  for (let offset = 0; offset < page.length; offset += MUTE_PROJECTION_CONCURRENCY) {
    const batch = page.slice(offset, offset + MUTE_PROJECTION_CONCURRENCY);
    items.push(
      ...(await Promise.all(
        batch.map(async ({ mute_id, thread_id }) => ({
          id: mute_id,
          target: await discloseMuteTarget(dependencies, actor, thread_id, deadline),
        })),
      )),
    );
  }
  const next =
    rows.length > limit
      ? await encodeListCursor(
          dependencies.tokens,
          binding,
          { epoch: MUTE_CURSOR_EPOCH, after: [page[page.length - 1]!.mute_id] },
          dependencies.clock(),
        )
      : null;
  await withNoticeInboxReadConnection(dependencies.pool, deadline, assertViewer);
  return { viewer: { accountId: owner.accountId }, items, next };
}

/** Only the observed episode can be cleared; a later mute is a separate owner choice. */
export async function clearConversationNoticeMute(
  dependencies: ContentReadDependencies,
  actor: Actor,
  muteId: string,
  deadline: number,
): Promise<void> {
  const { owner, assertViewer } = await prepareMuteViewer(dependencies, actor, 'account:update', deadline);
  await withWritableNoticeRoute(
    dependencies.pool,
    owner.route,
    async (client) => {
      await assertViewer(client);
      const threadId = await findActiveConversationMute(client, owner, muteId);
      if (!threadId) return;
      const key = { ...owner, threadId };
      await lockConversationMute(client, key);
      await writeConversationMute(client, key, false, dependencies.clock(), muteId);
    },
    deadline,
  );
}
