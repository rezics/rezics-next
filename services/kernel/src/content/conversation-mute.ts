import { ProblemError } from '../http/problem-error.ts';
import type { Actor } from '../request/access.ts';
import { routeOf } from '../route/route.ts';
import { accessCheck, readAccount } from './access-port.ts';
import { conversationMuteApplies, lockConversationMute, writeConversationMute } from './conversation-mute-store.ts';
import { withWritableNoticeRoute } from './notices.ts';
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
  if (muted !== false) {
    try {
      const thread = await readThread(dependencies, threadId, { actor, deadline });
      if (!thread.value) throw new ProblemError('not_found');
    } catch (error) {
      if (error instanceof ContentNotFoundError) throw new ProblemError('not_found');
      throw error;
    }
  }
  return withWritableNoticeRoute(
    dependencies.pool,
    route,
    async (client) => {
      const account = await readAccount(client, route, actor.accountId);
      if (
        !account ||
        account.kind !== 'actor' ||
        account.state !== 'active' ||
        account.fenced ||
        !Number.isSafeInteger(actor.authnEpoch) ||
        actor.authnEpoch <= 0 ||
        BigInt(actor.authnEpoch) < account.minimumAuthnEpoch ||
        !(await admits(client))
      )
        throw new ProblemError('not_found');

      if (muted === undefined) return { muted: await conversationMuteApplies(client, key) };
      await lockConversationMute(client, key);
      await writeConversationMute(client, key, muted, dependencies.clock());
      return { muted };
    },
    deadline,
  );
}
