import { ProblemError } from '../http/problem-error.ts';
import type { AccessClient, Actor } from '../request/access.ts';
import { routeOf } from '../route/route.ts';
import { accessCheck, readAccount } from './access-port.ts';
import { conversationMuteApplies, lockConversationMute, writeConversationMute } from './conversation-mute-store.ts';
import { withWritableNoticeRoute } from './notices.ts';
import { withNoticeInboxReadConnection } from './notice-inbox-read-connection.ts';
import { ContentNotFoundError, readThread, type ContentReadDependencies } from './reads.ts';

/** A private point operation. A clear can remove an existing choice after thread access changes. */
export async function conversationNoticeMute(
  dependencies: ContentReadDependencies,
  actor: Actor,
  threadId: string,
  deadline: number,
  muted?: boolean,
): Promise<{ muted: boolean }> {
  if (actor.kind !== 'account') throw new ProblemError('not_found');
  const route = routeOf(actor.accountId);
  if (route === null || routeOf(threadId) === null) throw new ProblemError('not_found');
  const key = { route, accountId: actor.accountId, threadId };
  const admits = await accessCheck(
    dependencies.access,
    actor,
    muted === undefined ? 'account:read' : 'account:update',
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
    route,
    async (client) => {
      await assertViewer(client);
      await lockConversationMute(client, key);
      await writeConversationMute(client, key, muted, dependencies.clock());
      return { muted };
    },
    deadline,
  );
}
