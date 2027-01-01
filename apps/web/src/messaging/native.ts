import type { KernelClient } from '@rezics/client';
import { parseRetryAfterDeadline } from '../kernel/retry-after';
import { accountOf } from '../features/pages/account-profile-reading';
import { operationIsAdmitted } from '../kernel/exposure';
import { isPlatformClosedError, isPlatformClosedProblem } from '../kernel/platform-closed';
import type {
  CommandResult,
  Conversation,
  DirectDestination,
  MessagingCommand,
  MessagingPort,
  Recipient,
  Result,
} from './model';

type Routes = KernelClient['messaging']['conversations'];
type Inbox = NonNullable<Awaited<ReturnType<Routes['get']>>['data']>;
type Detail = NonNullable<Awaited<ReturnType<ReturnType<Routes>['get']>>['data']>;

function result<T, U>(
  native: { status: number; data: T | null; error: { value: unknown } | null },
  project: (data: T) => U,
): Result<U> {
  if (!native.error && native.data !== null) return { kind: 'ready', data: project(native.data) };
  if (native.status === 401 || isPlatformClosedProblem(native.status, native.error?.value)) return { kind: 'closed' };
  if (native.status === 403 || native.status === 404) return { kind: 'denied' };
  if (native.status === 400 || native.status === 409 || native.status === 413 || native.status === 422)
    return { kind: 'invalid' };
  return { kind: 'unavailable' };
}

function recipient(account: { accountId: string; displayName: string | null; handle: string | null }): Recipient {
  return {
    accountId: account.accountId,
    name: account.displayName || account.handle || '',
    ...(account.handle ? { handle: account.handle } : {}),
  };
}

function directDestination(data: Inbox['items'][number] | Detail): DirectDestination {
  return {
    id: data.id,
    membership: data.state === 'pending' && data.membership === 'active' ? 'requested' : data.membership,
    canSend: data.state === 'open' && data.membership === 'active',
  };
}

function conversation(data: Inbox['items'][number] | Detail): Conversation {
  return {
    ...directDestination(data),
    kind: data.kind,
    title:
      data.kind === 'direct'
        ? data.peer?.displayName || (data.peer?.handle ? '@' + data.peer.handle : '')
        : (data.title ?? ''),
    ...(data.kind === 'direct' && data.peer?.handle ? { peerHandle: data.peer.handle } : {}),
    ownerAccountId: data.ownerAccountId,
    updatedAt: data.updatedAt,
    unreadCount: data.unreadCount,
    readThroughMessageId: data.readThroughMessageId,
    membershipId: data.membershipId,
    canReadHistory:
      data.membership === 'active' &&
      (data.state === 'open' || (data.state === 'closed' && data.latestMessage !== null)),
    ...(!('members' in data) && data.state === 'open' && data.membership === 'active' && data.latestMessage
      ? {
          preview: data.latestMessage.body === null ? null : Array.from(data.latestMessage.body).slice(0, 120).join(''),
        }
      : {}),
    ...('members' in data && data.state === 'pending' && data.kind === 'direct'
      ? { requestBody: data.latestMessage?.body ?? null }
      : {}),
    ...('members' in data
      ? { members: data.members.map((member) => ({ ...recipient(member), membership: member.membership })) }
      : {}),
  };
}

export function messagingFailure(error: unknown): { kind: 'closed' | 'unavailable' } {
  return { kind: isPlatformClosedError(error) ? 'closed' : 'unavailable' };
}

export function nativeMessagingPort(client: KernelClient): MessagingPort {
  const conversations = client.messaging.conversations;
  return {
    async invitation(input, signal) {
      const native = await client.presence.invitation.post(input, { fetch: { signal, cache: 'no-store' } });
      const response = result(native, (data) => data);
      if (response.kind === 'ready') return response;
      const retryAt = parseRetryAfterDeadline(new Headers(native.headers).get('retry-after'), Date.now());
      return { ...response, status: native.status, retryAt };
    },
    async list(cursor, signal) {
      const native = await conversations.get({ query: cursor ? { cursor } : {}, fetch: { signal } });
      return result(native, (data) => ({
        viewerAccountId: data.viewerAccountId,
        items: data.items.map(conversation),
        next: data.nextCursor,
      }));
    },
    async conversation(conversationId, signal) {
      const native = await conversations({ conversationId }).get({ fetch: { signal } });
      return result(native, conversation);
    },
    async direct(accountId, signal) {
      const native = await conversations.direct.get({ query: { accountId }, fetch: { signal } });
      if (native.status === 404) return { kind: 'ready', data: null };
      // Choosing an account needs the destination, never a request body or a member list.
      return result(native, directDestination);
    },
    async history(conversationId, before, signal) {
      const native = await conversations({ conversationId }).messages.get({
        query: before ? { before } : {},
        fetch: { signal },
      });
      return result(native, (data) => ({ items: data.items, next: data.nextCursor }));
    },
    async recipient(target, signal) {
      const admission = result(
        await client.platform.exposure.get({ fetch: { cache: 'no-store', signal } }),
        ({ admitted }) => operationIsAdmitted('messaging.list', admitted),
      );
      if (admission.kind !== 'ready') return admission.kind === 'denied' ? { kind: 'closed' } : admission;
      if (!admission.data) return { kind: 'closed' };

      const query = 'handle' in target ? { handle: target.handle } : { ids: target.accountId };
      const native = await client.accounts.get({ query, fetch: { signal } });
      const profile = accountOf(native.data);
      if (native.error)
        return result(native, () => {
          throw new Error('Unexpected account result');
        });
      if (
        !profile ||
        profile.kind !== 'actor' ||
        ('accountId' in target
          ? profile.id !== target.accountId
          : profile.handle?.toLowerCase() !== target.handle.toLowerCase())
      ) {
        return { kind: 'denied' };
      }
      return { kind: 'ready', data: recipient({ ...profile, accountId: profile.id }) };
    },
    command: (command, signal) => submit(conversations, command, signal),
  };
}

async function submit(routes: Routes, command: MessagingCommand, signal: AbortSignal): Promise<Result<CommandResult>> {
  const options = { fetch: { signal } };
  if (command.kind === 'start-direct') {
    const { accountId, body, clientMessageId } = command;
    return result(await routes.direct.post({ accountId, body, clientMessageId }, options), (data) => ({
      conversationId: data.id,
      firstMessageRecorded: data.initialMessageId !== null,
    }));
  }
  if (command.kind === 'create-group') {
    const { title, accountIds, clientMessageId } = command;
    return result(
      await routes.group.post(
        { title, accountIds },
        {
          ...options,
          headers: { 'idempotency-key': JSON.stringify(clientMessageId) },
        },
      ),
      ({ id }) => ({ conversationId: id }),
    );
  }
  const route = routes({ conversationId: command.conversationId });
  const applied = (): CommandResult => ({});
  switch (command.kind) {
    case 'accept':
      return result(await route.accept.post({ membershipId: command.membershipId }, options), applied);
    case 'reject':
      return result(await route.decline.post({ membershipId: command.membershipId }, options), applied);
    case 'leave':
      return result(await route.leave.post({ membershipId: command.membershipId }, options), applied);
    case 'invite':
      return result(await route.members.post({ accountId: command.accountId }, options), applied);
    case 'remove':
      return result(await route.members({ accountId: command.accountId }).delete(undefined, options), applied);
    case 'transfer':
      return result(await route.owner.put({ accountId: command.accountId }, options), applied);
    case 'send': {
      const { body, clientMessageId, membershipId } = command;
      return result(await route.messages.post({ body, clientMessageId, membershipId }, options), applied);
    }
    case 'read':
      return result(await route.read.put({ messageId: command.messageId }, options), applied);
  }
}
