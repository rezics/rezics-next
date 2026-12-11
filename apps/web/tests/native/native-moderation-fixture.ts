import { fromPlainText } from '@rezics/document';
import type { Page } from 'playwright';
import { routeOf } from '../../../../services/kernel/src/route/route.ts';
import { prepareNativeAuthMessages, startAuthStack, type NativeAuthStack } from './auth-stack.ts';
import { currentNativeLifecycle } from './lifecycle.ts';
import { startNativeWebStack, type NativeWebStack } from './stack.ts';

const globalContext = '00000000-0000-8000-8000-000000000000';
export const nativeReportTurnstileSiteKey = '1x00000000000000000000AA';
export const nativeReportTurnstileToken = 'native-test-token';
const productionReportScript = 'https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit';
const reportVerificationScript = `window.turnstile = {
  ready(callback) { callback(); },
  render(node, options) {
    const matchesSiteKey = options.sitekey === ${JSON.stringify(nativeReportTurnstileSiteKey)};
    node.dataset.nativeReportWidget = matchesSiteKey ? 'expected-key' : 'unexpected-key';
    if (matchesSiteKey) queueMicrotask(() => {
      options.callback(${JSON.stringify(nativeReportTurnstileToken)});
      node.dataset.nativeReportToken = 'delivered';
    });
    return 'native-widget';
  },
  reset() {},
  remove() {},
};`;

/** Serve the owned widget at the bundled Website's exact script URL. */
export async function routeNativeReportVerification(page: Page): Promise<void> {
  await page.route(
    (url) => url.href === productionReportScript,
    (route) => route.fulfill({ contentType: 'text/javascript; charset=utf-8', body: reportVerificationScript }),
  );
}

const personas = [
  'moderation-alice',
  'moderation-author',
  'moderator',
  'appeal-moderator',
  'outsider',
  'editor',
] as const;
type Persona = (typeof personas)[number];
type Identity = { accountId: string; email: string; authorization: string };

export type NativeModerationFixture = {
  stack: NativeWebStack;
  auth: NativeAuthStack;
  identities: Record<Persona | 'governor', Identity>;
  realmId: string;
  unrelatedRealmId: string;
  threadId: string;
  unrelatedThreadId: string;
  postId: string;
  unrelatedPostId: string;
  addUnrelatedPosts(count: number): Promise<void>;
  stop(): Promise<void>;
};

async function responseValue<T>(response: Response, operation: string): Promise<T> {
  const text = await response.text();
  if (!response.ok) throw new Error(`${operation}: ${response.status} ${text}`);
  return (text ? JSON.parse(text) : {}) as T;
}

/** Starts the served Worker/Auth boundary and builds all native fixtures through production APIs. */
export async function startNativeModerationFixture(): Promise<NativeModerationFixture> {
  const lifecycle = currentNativeLifecycle();
  if (!lifecycle) throw new Error('Native moderation fixture requires an active native test lifecycle');
  lifecycle.assertOpen('start native moderation fixture');
  const turnstile = Bun.serve({
    hostname: '127.0.0.1',
    port: 0,
    fetch(request) {
      if (new URL(request.url).pathname !== '/api.js') return new Response('Not Found', { status: 404 });
      return new Response(reportVerificationScript, {
        headers: { 'content-type': 'text/javascript; charset=utf-8', 'cache-control': 'no-store' },
      });
    },
  });
  lifecycle.register({
    label: 'native moderation Turnstile listener',
    close: () => turnstile.stop(true),
    force: () => turnstile.stop(true),
  });
  let stack: NativeWebStack | undefined;
  let auth: NativeAuthStack | undefined;
  let stopped = false;
  const stop = async () => {
    if (stopped) return;
    stopped = true;
    try {
      await auth?.stop();
    } finally {
      try {
        await stack?.stop();
      } finally {
        turnstile.stop(true);
      }
    }
  };
  try {
    await prepareNativeAuthMessages();
    stack = await startNativeWebStack({
      reportVerification: { siteKey: nativeReportTurnstileSiteKey, scriptUrl: `${turnstile.url.origin}/api.js` },
    });
    const identities = Object.fromEntries(
      await Promise.all(
        [...personas, 'governor' as const].map(
          async (persona) => [persona, await stack!.authPersona(persona)] as const,
        ),
      ),
    ) as Record<Persona | 'governor', Identity>;

    async function command<T = Record<string, unknown>>(
      path: string,
      body: unknown,
      persona: string,
      operation = `POST ${path} as ${persona}`,
    ): Promise<T> {
      const response = await stack!.kernel(
        path,
        {
          method: 'POST',
          headers: {
            'content-type': 'application/json',
            'idempotency-key': JSON.stringify(crypto.randomUUID()),
          },
          body: JSON.stringify(body),
        },
        persona,
      );
      return responseValue<T>(response, operation);
    }

    async function grant(accountId: string, actions: string[], resource = { route: 0, id: globalContext }) {
      await command(
        '/v1/grants',
        {
          resource,
          subject: { kind: 'account', id: accountId },
          actions,
          valid: '(,)',
        },
        'governor',
        `Grant ${actions.join(', ')} on ${resource.id} as governor`,
      );
    }

    await grant(identities['moderation-author'].accountId, ['realm:create']);
    await grant(identities.editor.accountId, ['moderation:read_reports']);

    const createRealm = async (title: string) => {
      const { realm } = await command<{ realm: { realmId: string } }>(
        '/v1/realms',
        { title, summary: 'Native moderation flow fixture', visibility: 'public', contextId: globalContext },
        'moderation-author',
      );
      return realm.realmId;
    };
    const realmId = await createRealm('Moderation reports Realm');
    const unrelatedRealmId = await createRealm('Unrelated moderation Realm');
    if (realmId === unrelatedRealmId) throw new Error('Moderation requires two distinct publication places');

    const createThread = async (placeId: string, title: string, bodyText: string) => {
      const result = await command<{
        thread: { id: string; placeId: string; kind: string };
      }>(
        '/v1/threads',
        {
          placeId,
          kind: 'discussion',
          title,
          licence: 'CC-BY-SA-4.0',
          visibility: 'published',
          body: fromPlainText(bodyText),
        },
        'moderation-author',
      );
      if (result.thread.placeId !== placeId || result.thread.kind !== 'discussion')
        throw new Error(`Expected a discussion in Realm ${placeId}`);
      return result.thread;
    };
    const thread = await createThread(
      realmId,
      'Visible moderation report target',
      'This thread remains visible while Alice reports one reply.',
    );
    const unrelatedThread = await createThread(
      unrelatedRealmId,
      'Unrelated target',
      'This content is outside the moderator grant.',
    );
    const createReply = async (threadId: string, text: string) => {
      const { post } = await command<{ post: { id: string; threadId: string } }>(
        `/v1/threads/${threadId}/posts`,
        { body: fromPlainText(text), licence: 'CC-BY-SA-4.0' },
        'moderation-author',
      );
      if (post.threadId !== threadId) throw new Error(`Expected a reply in thread ${threadId}`);
      return post.id;
    };
    const postId = await createReply(thread.id, 'A visible reply that Alice can report.');
    const unrelatedPostId = await createReply(unrelatedThread.id, 'An unrelated reply that must remain visible.');

    // The queue and the exact Post each require their own authority.
    for (const persona of ['moderator', 'appeal-moderator'] as const) {
      for (const id of [realmId, postId]) {
        await grant(identities[persona].accountId, ['moderation:read_reports', 'moderation:takedown'], {
          route: routeOf(id)!,
          id,
        });
      }
    }

    auth = await startAuthStack(stack, {
      preparedMessages: true,
      useHeadlessShell: true,
      webTurnstileOrigin: turnstile.url.origin,
    });
    return {
      stack,
      auth,
      identities,
      realmId,
      unrelatedRealmId,
      threadId: thread.id,
      unrelatedThreadId: unrelatedThread.id,
      postId,
      unrelatedPostId,
      async addUnrelatedPosts(count) {
        for (let index = 0; index < count; index++)
          await createReply(unrelatedThread.id, `Unrelated resource ${index + 2}`);
      },
      async stop() {
        await stop();
      },
    };
  } catch (error) {
    await stop().catch(() => {});
    throw error;
  }
}
