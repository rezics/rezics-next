import { bundledRelease } from '@rezics/definitions/bundled';
import { fromPlainText } from '@rezics/document';
import { createKernel } from '../../../src/http/kernel.ts';
import { createWriteRateLimiter } from '../../../src/access/write-rate.ts';
import { createBoardEffect } from '../../../src/content/board-projection.ts';
import { refreshBoardRankBatch } from '../../../src/content/board-rank.ts';
import { createAuthorItemEffect } from '../../../src/content/author-item-index.ts';
import { createSubjectThreadEffect } from '../../../src/content/subject-thread-index.ts';
import { readBatch, type CloudEvent } from '../../../src/events/log.ts';
import { partitionOf, routeOf } from '../../../src/route/route.ts';
import {
  grantResource,
  installRealmMember,
  provisionNativeDiscussionPlace,
  type NativeDiscussionPlace as Place,
} from './native-board-host.ts';
import { configureTestReceiptKeys, testReceiptKeys } from '../../support/receipt-keys.ts';
import { TEST_REQUEST_DEADLINE_MS } from '../../support/test-kernel.ts';
import { createWorkClient } from '../../../src/work/client.ts';
import { governance, highRates, openUserCasesSystem } from './user-cases-fixtures.ts';

export type Reader = { id: string; bearer: string } | null;
export type Thread = { id: string; route: number; firstPost: Post };
export type Post = { id: string; threadId: string; revisionId: string; body: unknown; licence: string };

type Hold = { enter(): void; released: Promise<void> };

/** Native Realm, discussion and projection commands with connection-free disclosure barriers. */
export async function openThreadBoardSystem() {
  const system = await openUserCasesSystem();
  let workClient: Awaited<ReturnType<typeof createWorkClient>> | undefined;
  try {
    const moderator = await governance(system);
    const author = { id: system.actors.author.actor.accountId, bearer: system.actors.author.bearer };
    const member = { id: system.actors.other.actor.accountId, bearer: system.actors.other.bearer };
    const outsider = { id: system.actors.moderator.actor.accountId, bearer: system.actors.moderator.bearer };
    const suspended = {
      id: system.actors.suspended.actor.accountId,
      bearer: system.actors.suspended.bearer,
    };
    const pool = system.database.pool;
    const databaseUrl = pool.options.connectionString;
    if (!databaseUrl) throw new Error('Thread/Board fixture database URL is missing');
    configureTestReceiptKeys(pool);
    const client = await createWorkClient(databaseUrl, pool);
    workClient = client;
    const pointHolds = new Map<string, Hold>();
    const pageHolds = new Map<string, Hold>();
    const sources = new Set<number>();
    const consumer = `thread_board_${crypto.randomUUID().replaceAll('-', '')}`;
    const wait = async (holds: Map<string, Hold>, key: string) => {
      const hold = holds.get(key);
      if (!hold) return;
      holds.delete(key);
      hold.enter();
      await hold.released;
    };
    const app = createKernel({
      pool,
      routeKey: system.routeKey,
      tokens: system.tokenKeys,
      receiptKeys: testReceiptKeys(),
      workClient: client,
      access: () => system.access,
      requestDeadlineMs: Math.max(TEST_REQUEST_DEADLINE_MS, 120_000),
      content: {
        disclosureBarrier: (target) => wait(pointHolds, target.postId ?? target.threadId),
        pageDisclosureBarrier: (target) => wait(pageHolds, target.threadId ?? target.boardId),
      },
      writeRate: createWriteRateLimiter({ secret: crypto.randomUUID() + crypto.randomUUID(), overrides: highRates }),
      ratePeer: () => '127.0.0.1',
    });
    async function send(method: string, path: string, actor: Reader, body?: unknown, headers?: Record<string, string>) {
      return app.handle(
        new Request(`https://content.test${path}`, {
          method,
          headers: {
            ...(actor ? { authorization: `Bearer ${actor.bearer}` } : {}),
            ...(body === undefined
              ? {}
              : { 'content-type': 'application/json', 'idempotency-key': JSON.stringify(crypto.randomUUID()) }),
            ...headers,
          },
          ...(body === undefined ? {} : { body: JSON.stringify(body) }),
        }),
      );
    }
    async function command<T>(
      method: string,
      path: string,
      body?: unknown,
      actor: Reader = moderator,
      headers?: Record<string, string>,
    ): Promise<T> {
      const response = await send(method, path, actor, body, headers);
      if (!response.ok) throw new Error(`Thread/Board ${method} ${path}: ${response.status} ${await response.text()}`);
      return response.json() as Promise<T>;
    }
    function readGrant(realmId: string, id: string) {
      return {
        resource: grantResource(realmId),
        subject: { kind: 'account', id },
        actions: ['realm:read'],
        valid: '(,)',
      };
    }
    const { digest } = await command<{ digest: string }>('POST', '/v1/definitions/releases', {
      release: bundledRelease,
    });
    await command('POST', `/v1/definitions/releases/${digest}:activate`, { expected_head: null });
    const { subject } = await command<{ subject: { id: string } }>('POST', '/v1/subjects', {
      type: 'schema:Book',
      labels: { en: 'Controlled Thread/Board subject' },
    });
    async function place(realmVisibility: 'public' | 'protected' = 'public') {
      const place = await provisionNativeDiscussionPlace(app, pool, moderator, {
        label: 'Controlled discussion',
        realmVisibility,
      });
      await installRealmMember(pool, place.realmId, author.id);
      if (realmVisibility === 'protected') {
        await command('POST', '/v1/grants', readGrant(place.realmId, author.id));
        await command('POST', '/v1/grants', readGrant(place.realmId, member.id));
      }
      return place;
    }
    async function thread(place: Place, text = 'Controlled original opening') {
      const { thread } = await command<{ thread: Thread }>(
        'POST',
        '/v1/threads',
        {
          placeId: place.realmId,
          title: 'Controlled discussion title',
          kind: 'discussion',
          subjectIds: [subject.id],
          body: fromPlainText(text),
          licence: 'CC-BY-4.0',
          visibility: 'published',
        },
        author,
      );
      sources.add(partitionOf(thread.route));
      return thread;
    }
    async function reply(thread: Thread, parentId?: string) {
      return (
        await command<{ post: Post }>(
          'POST',
          `/v1/threads/${thread.id}/posts`,
          {
            body: fromPlainText('Controlled reply'),
            licence: 'MIT',
            ...(parentId ? { parentId } : {}),
          },
          author,
        )
      ).post;
    }
    async function revise(post: Post) {
      return (
        await command<{ post: Post }>(
          'POST',
          `/v1/posts/${post.id}/revisions`,
          {
            body: fromPlainText('Controlled edited writing'),
            licence: 'MIT',
          },
          author,
          { 'if-match': JSON.stringify(post.revisionId) },
        )
      ).post;
    }
    const effects = [createBoardEffect(pool), createSubjectThreadEffect(pool), createAuthorItemEffect(pool)];
    async function drain(place: Place) {
      for (const partition of sources) {
        for (;;) {
          const events: CloudEvent[] = [];
          const result = await readBatch(pool, {
            partition,
            consumer,
            apply: async (envelopes) => {
              events.push(...envelopes.flatMap((envelope) => envelope.events));
            },
          });
          if (result.status !== 'read') throw new Error(`Native Thread/Board relay ${result.status}`);
          if (!result.envelopes) break;
          for (const event of events)
            for (const effect of effects) if (effect.types.includes(event.type)) await effect.run(event);
        }
      }
      await refreshBoardRankBatch(pool, new Date(), [partitionOf(routeOf(place.policyId)!)]);
    }
    async function hold(path: string, actor: Reader, key: string, page: boolean) {
      let enter!: () => void;
      const reached = new Promise<void>((resolve) => {
        enter = resolve;
      });
      let release!: () => void;
      const released = new Promise<void>((resolve) => {
        release = resolve;
      });
      const holds = page ? pageHolds : pointHolds;
      holds.set(key, { enter, released });
      const response = send('GET', path, actor);
      void response.catch(() => {});
      return {
        reached: Promise.race([
          reached,
          response.then(() => {
            throw new Error('Native read finished before disclosure barrier');
          }),
        ]),
        response,
        release() {
          holds.delete(key);
          release();
        },
      };
    }
    return {
      app,
      author,
      member,
      outsider,
      moderator,
      suspended,
      request: send,
      subjectId: subject.id,
      place,
      thread,
      reply,
      revise,
      drain,
      hold,
      get: (path: string, actor: Reader = null) => send('GET', path, actor),
      async revoke(place: Place) {
        await command('POST', '/v1/grants:revoke', readGrant(place.realmId, member.id));
      },
      async remove({ realmId }: Place) {
        const path = `/v1/realms/${realmId}`;
        const { container } = await command<{ container: { version: string; headRevisionId: string } }>(
          'GET',
          `${path}/lifecycle`,
        );
        await command(
          'POST',
          `${path}/removal`,
          { expectedVersion: container.version, reason: 'Controlled Realm removal' },
          moderator,
          { 'if-match': JSON.stringify(container.headRevisionId) },
        );
      },
      async close() {
        try {
          await client.close();
        } finally {
          await system.close();
        }
      },
    };
  } catch (error) {
    try {
      await workClient?.close();
    } finally {
      await system.close();
    }
    throw error;
  }
}
