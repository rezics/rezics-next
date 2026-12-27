import { bundledDigest } from '@rezics/definitions/bundled';
import { fromPlainText, normalizeDocument } from '@rezics/document';
import { questionRealmOwnerScopes } from '../../scripts/first-public-scope-fixture.ts';
import {
  decodeInboxPage,
  decodeUnreadCount,
  resolveInboxItems,
  type InboxSelection,
  type InboxKindFilter,
  type ResolvedInboxPage,
  type UnreadCountReady,
} from '../../src/inbox/inbox-decode';
import { currentNativeLifecycle } from './lifecycle.ts';
import { startNativeAuthIssuerProxy } from './native-auth-security-fixture.ts';
import { prepareNativeAuthMessages, startAuthStack, type AuthJourney, type NativeAuthStack } from './auth-stack.ts';
import { trustAccount } from './publish-attachment-reply-fixture.ts';
import { startNativeWebStack, type NativeWebStack } from './stack.ts';

export const INBOX_NATIVE_LOCALES = ['en', 'zh-Hant', 'zh-Hans', 'ja', 'ko', 'de', 'fr', 'es'] as const;
export const INBOX_PHONE_VIEWPORT = { width: 390, height: 844 } as const;
export const INBOX_DESKTOP_VIEWPORT = { width: 1280, height: 860 } as const;

const globalContext = '00000000-0000-8000-8000-000000000000';
const jsonHeaders = { 'content-type': 'application/json' };
const idempotency = () => JSON.stringify(crypto.randomUUID());

export type NotificationPersona = 'alice' | 'bob' | 'editor' | 'governor';
type NoticeRealm = { id: string; route: number };
export type NativeNoticeThread = { id: string; route: number; firstPostId: string };
export type NativeInboxQuery = { limit?: number; cursor?: string; selection?: InboxSelection; kind?: InboxKindFilter };

export type NativeNotificationFixture = {
  stack: NativeWebStack;
  auth: NativeAuthStack;
  aliceId: string;
  bobId: string;
  aliceJourney: AuthJourney;
  bobJourney: AuthJourney;
  createRealm(visibility: 'public' | 'protected', title: string): Promise<NoticeRealm>;
  createThread(actor: NotificationPersona, title: string, placeId?: string): Promise<NativeNoticeThread>;
  createPost(
    actor: NotificationPersona,
    thread: NativeNoticeThread,
    options?: { parentId?: string; mentionIds?: string[]; text?: string },
  ): Promise<{ id: string; threadId: string; nativeResponse: { path: string; status: number; body: unknown } }>;
  takeDownThread(thread: NativeNoticeThread, reason: string): Promise<void>;
  watchThread(actor: NotificationPersona, thread: NativeNoticeThread): Promise<void>;
  grantRealmRead(realm: NoticeRealm, accountId: string): Promise<void>;
  revokeRealmRead(realm: NoticeRealm, accountId: string): Promise<void>;
  readInbox(accountId: string, actor: NotificationPersona, query?: NativeInboxQuery): Promise<ResolvedInboxPage>;
  readCount(accountId: string, actor: NotificationPersona): Promise<UnreadCountReady>;
  markNotice(accountId: string, actor: NotificationPersona, noticeId: string): Promise<void>;
  markThrough(accountId: string, actor: NotificationPersona, through: string): Promise<void>;
  close(): Promise<void>;
};

function routeOf(id: string): number {
  const route = Number.parseInt(id.slice(24, 28), 16);
  if (!/^[0-9a-f-]{36}$/i.test(id) || !Number.isInteger(route)) throw new Error(`Invalid native route id: ${id}`);
  return route;
}

function body(text: string, mentionIds: string[] = []) {
  const plain = fromPlainText(text, 'text');
  const paragraphs = plain.doc.content ?? [];
  const first = paragraphs[0]!;
  return normalizeDocument({
    ...plain,
    doc: {
      ...plain.doc,
      content: [
        {
          ...first,
          content: [
            ...(first.content ?? []),
            ...mentionIds.map((accountId) => ({ type: 'mention', attrs: { accountId } })),
          ],
        },
        ...paragraphs.slice(1),
      ],
    },
  });
}

async function json<T>(
  stack: NativeWebStack,
  path: string,
  actor: NotificationPersona | { authorization: string },
  method = 'GET',
  data?: unknown,
) {
  const response = await stack.kernel(
    path,
    {
      method,
      headers: {
        ...(data === undefined ? {} : jsonHeaders),
        ...(method === 'GET' ? {} : { 'idempotency-key': idempotency() }),
        ...(typeof actor === 'string' ? {} : { authorization: actor.authorization }),
      },
      ...(data === undefined ? {} : { body: JSON.stringify(data) }),
    },
    typeof actor === 'string' ? actor : undefined,
  );
  if (!response.ok) throw new Error(`${method} ${path} returned ${response.status}`);
  return (response.status === 204 ? undefined : await response.json()) as T;
}

function inboxPath(accountId: string, query: NativeInboxQuery = {}) {
  const params = new URLSearchParams();
  params.set('limit', String(query.limit ?? 20));
  if (query.selection) params.set('selection', query.selection);
  if (query.kind) params.set('kind', query.kind);
  if (query.cursor) params.set('cursor', query.cursor);
  return `/v1/accounts/${accountId}/notifications?${params.toString()}`;
}

export async function readInbox(
  stack: NativeWebStack,
  accountId: string,
  actor: NotificationPersona,
  query: NativeInboxQuery = {},
): Promise<ResolvedInboxPage> {
  const path = inboxPath(accountId, query);
  const response = await stack.kernel(path, undefined, actor);
  const body = await response.json();
  if (!response.ok) throw new Error(`GET ${path} returned ${response.status}: ${JSON.stringify(body)}`);
  try {
    const { inboxThreadHref } = await import('../../src/inbox/adapters/content');
    return await resolveInboxItems(decodeInboxPage(body, accountId), inboxThreadHref);
  } catch (error) {
    throw new Error(
      `Native inbox decoder refused Content's closed page at ${path}: ${error instanceof Error ? error.message : String(error)}\n${JSON.stringify(body)}`,
    );
  }
}

async function readCount(
  stack: NativeWebStack,
  accountId: string,
  actor: NotificationPersona,
): Promise<UnreadCountReady> {
  const path = `/v1/accounts/${accountId}/notifications/count`;
  const response = await stack.kernel(path, undefined, actor);
  const body = await response.json();
  if (!response.ok) throw new Error(`GET ${path} returned ${response.status}: ${JSON.stringify(body)}`);
  try {
    return decodeUnreadCount(body, response.status);
  } catch (error) {
    throw new Error(
      `Native unread decoder refused Content's count at ${path}: ${error instanceof Error ? error.message : String(error)}\n${JSON.stringify(body)}`,
    );
  }
}

export async function startNativeNotificationFixture(options?: {
  bundledClient: true;
  mixedDiscovery: true;
}): Promise<NativeNotificationFixture> {
  const lifecycle = currentNativeLifecycle();
  if (!lifecycle) throw new Error('Inbox sign-in needs a native test lifecycle');
  await prepareNativeAuthMessages();
  // Website callbacks require HTTPS even on loopback. The issuer and certificate belong to this fixture.
  lifecycle.assertOpen('start the Inbox sign-in issuer');
  const issuer = await startNativeAuthIssuerProxy();
  lifecycle.register({ label: 'Auth issuer proxy', close: () => issuer.stop(), force: () => issuer.stop() });
  const stack = await startNativeWebStack({ ...options, issuerOrigin: issuer.origin, webTls: issuer.webTls });
  issuer.setUpstream(stack.authIssuer);
  let auth: NativeAuthStack | undefined;
  try {
    auth = await startAuthStack(stack, { preparedMessages: true });
    const [alice, bob] = await Promise.all([auth.signIn('alice'), auth.signIn('bob')]);
    const [aliceIdentity, bobIdentity] = await Promise.all([stack.authPersona('alice'), stack.authPersona('bob')]);

    const active = (await json<{ digest: string }>(stack, '/v1/definitions/active', 'editor')).digest;
    if (active !== bundledDigest)
      throw new Error(
        `Native notifications fixture definition mismatch: expected ${bundledDigest}, received ${active}`,
      );

    const owner = await stack.authPersona('inbox-owner');
    const editor = await stack.authPersona('editor');
    for (const identity of [aliceIdentity, bobIdentity, editor, owner]) {
      await trustAccount(stack, identity.accountId);
    }
    await json(stack, '/v1/grants', 'governor', 'POST', {
      resource: { route: 0, id: globalContext },
      subject: { kind: 'account', id: owner.accountId },
      actions: ['realm:create'],
      valid: '(,)',
    });
    const creator = await stack.authPersona('inbox-owner', [...questionRealmOwnerScopes, 'access:grant']);
    async function createRealm(visibility: 'public' | 'protected', title: string) {
      const { realm } = await json<{ realm: { realmId: string } }>(stack, '/v1/realms', creator, 'POST', {
        title,
        visibility,
        contextId: globalContext,
      });
      return { id: realm.realmId, route: routeOf(realm.realmId) };
    }

    // Exercise the ordinary place boundary both before and after notice delivery.
    async function changeRealmRead(resource: NoticeRealm, accountId: string, revoke: boolean) {
      await json(stack, revoke ? '/v1/grants:revoke' : '/v1/grants', creator, 'POST', {
        resource,
        subject: { kind: 'account', id: accountId },
        actions: ['realm:read'],
        valid: '(,)',
      });
    }
    const publicRealm = await createRealm('public', 'Native notification discussion');
    async function createThread(
      actor: NotificationPersona,
      title: string,
      placeId = publicRealm.id,
    ): Promise<NativeNoticeThread> {
      const result = await json<{
        thread: { id: string; route?: number; firstPost: { id: string } };
      }>(stack, '/v1/threads', actor, 'POST', {
        placeId,
        title,
        body: body(`${title} opening post`),
        licence: 'CC0-1.0',
        subjectIds: [],
        visibility: 'published',
      });
      const thread = result.thread;
      return { id: thread.id, route: thread.route ?? routeOf(thread.id), firstPostId: thread.firstPost.id };
    }

    async function createPost(
      actor: NotificationPersona,
      thread: NativeNoticeThread,
      options: { parentId?: string; mentionIds?: string[]; text?: string } = {},
    ) {
      const path = `/v1/threads/${thread.id}/posts`;
      const response = await stack.kernel(
        path,
        {
          method: 'POST',
          headers: { ...jsonHeaders, 'idempotency-key': idempotency() },
          body: JSON.stringify({
            ...(options.parentId ? { parentId: options.parentId } : {}),
            body: body(options.text ?? 'Native notification reply', options.mentionIds),
            licence: 'CC0-1.0',
            subjectIds: [],
          }),
        },
        actor,
      );
      const responseBody = await response.json();
      if (!response.ok) throw new Error(`POST ${path} returned ${response.status}: ${JSON.stringify(responseBody)}`);
      const result = responseBody as { post: { id: string; threadId?: string } };
      return {
        id: result.post.id,
        threadId: thread.id,
        nativeResponse: { path, status: response.status, body: responseBody },
      };
    }

    async function takeDownThread(thread: NativeNoticeThread, reason: string) {
      await json(stack, `/v1/threads/${thread.id}:takeDown`, 'governor', 'POST', { reason });
    }
    async function watchThread(actor: NotificationPersona, thread: NativeNoticeThread) {
      await json(stack, `/v1/threads/${thread.id}/watch`, actor, 'PUT');
    }
    return {
      stack,
      auth,
      aliceId: aliceIdentity.accountId,
      bobId: bobIdentity.accountId,
      aliceJourney: alice,
      bobJourney: bob,
      createRealm,
      createThread,
      createPost,
      takeDownThread,
      watchThread,
      grantRealmRead: (realm, accountId) => changeRealmRead(realm, accountId, false),
      revokeRealmRead: (realm, accountId) => changeRealmRead(realm, accountId, true),
      readInbox: (accountId, actor, query) => readInbox(stack, accountId, actor, query),
      readCount: (accountId, actor) => readCount(stack, accountId, actor),
      async markNotice(accountId, actor, noticeId) {
        await json(stack, `/v1/accounts/${accountId}/notifications/${noticeId}:markSeen`, actor, 'POST');
      },
      async markThrough(accountId, actor, through) {
        await json(stack, `/v1/accounts/${accountId}/notifications:markSeen`, actor, 'POST', { through });
      },
      async close() {
        const errors: unknown[] = [];
        try {
          await auth?.stop();
        } catch (error) {
          errors.push(error);
        }
        try {
          await stack.stop();
        } catch (error) {
          errors.push(error);
        }
        if (errors.length) throw new AggregateError(errors, 'Native notification fixture cleanup failed');
      },
    };
  } catch (error) {
    await auth?.stop().catch(() => {});
    await stack.stop().catch(() => {});
    throw error;
  }
}
