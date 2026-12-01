import { expect } from 'bun:test';
import { randomUUID } from 'node:crypto';
import type { Pool } from 'pg';
import { fromPlainText } from '@rezics/document';
import { bundledRelease } from '@rezics/definitions/bundled';
import { bootstrapRelease } from '../../../src/semantic/definitions.ts';
import type { CloudEvent, Envelope } from '../../../src/events/log.ts';
import { openGrowthDatabase, type GrowthDatabase } from '../../support/growth.ts';
import { createNativeContentSystemWithWriteRateOverrides, nativeGrantor, nativeOperator } from './native-system.ts';
import { seedGovernanceAuthority } from './disclosure-fixtures.ts';
import { grantResource, installRealmMember, provisionNativeDiscussionBoard } from './native-board-host.ts';

const WRITE_RATE_OVERRIDES = JSON.stringify({
  'new-account': { write: { maximum: 10_000, seconds: 86_400 } },
  member: { write: { maximum: 10_000, seconds: 86_400 } },
});

function instrumentNativePool(pool: Pool, database: GrowthDatabase): void {
  const target = pool as unknown as { query: Pool['query']; connect: Pool['connect'] };
  target.query = database.pool.query.bind(database.pool) as Pool['query'];
  target.connect = database.pool.connect.bind(database.pool) as Pool['connect'];
}

function appDatabaseUrl(source: string, namespace: string): string {
  const url = new URL(source);
  url.pathname = `/${namespace}_app`;
  return url.href;
}

export async function replyNoticeFixture() {
  const databaseUrl = process.env.DATABASE_URL;
  if (!databaseUrl) throw new Error('DATABASE_URL is required for native reply notices');
  const namespace = `reply_notice_${randomUUID().replaceAll('-', '')}`;
  const system = await createNativeContentSystemWithWriteRateOverrides(
    { databaseUrl, namespace },
    WRITE_RATE_OVERRIDES,
  );
  let db: GrowthDatabase | undefined;
  try {
    await bootstrapRelease(system.database.pool, bundledRelease);
    const growth = await openGrowthDatabase(appDatabaseUrl(databaseUrl, namespace));
    db = growth;
    instrumentNativePool(system.database.pool, growth);
    const operator = nativeOperator(system);
    const grantor = nativeGrantor(system);
    const board = await provisionNativeDiscussionBoard(system.kernel, operator, {
      label: 'Reply notice',
      creatorAccountId: operator.actor.accountId,
      grantor,
    });
    const recipient = system.actors.author;
    const actor = system.actors.other;
    const principal = system.actors.moderator;
    const credentials = new Map<string, string>([
      [recipient.actor.accountId, recipient.bearer],
      [actor.actor.accountId, actor.bearer],
      [principal.actor.accountId, principal.bearer],
    ]);
    async function grant(subject: string, action: string, target: { route: number; id: string }): Promise<void> {
      await seedGovernanceAuthority(system.database.pool, target.route, target.id, subject, [action]);
    }
    for (const id of credentials.keys()) {
      await grant(id, 'account:read', grantResource(id));
      await grant(id, 'account:update', grantResource(id));
      await grant(id, 'board:read', grantResource(board.id));
      await grant(id, 'thread:create', grantResource(board.id));
      await installRealmMember(system.database.pool, board.realmId, id);
    }
    const originalQuery = growth.admin.query.bind(growth.admin);
    growth.admin.query = new Proxy(originalQuery, {
      apply(query, client, args) {
        if (typeof args[0] === 'string') {
          args[0] = args[0].replace(
            /^UPDATE content\.thread SET visibility=('draft'|'published') WHERE /,
            'UPDATE content.thread SET visibility=$1,security_revision=security_revision+1 WHERE ',
          );
        }
        return Reflect.apply(query, client, args);
      },
    }) as typeof growth.admin.query;
    async function call(
      account: string | null,
      method: string,
      path: string,
      payload?: unknown,
      key: string = randomUUID(),
      bearer?: string,
    ) {
      const response = await system.kernel.handle(
        new Request(`https://content.test${path}`, {
          method,
          headers: {
            ...(account === null ? {} : { authorization: `Bearer ${bearer ?? credentials.get(account)}` }),
            'idempotency-key': JSON.stringify(key),
            ...(payload === undefined ? {} : { 'content-type': 'application/json' }),
          },
          ...(payload === undefined ? {} : { body: JSON.stringify(payload) }),
        }),
      );
      const responseBody = response.status === 204 ? null : await response.text();
      const value = responseBody === null ? null : JSON.parse(responseBody);
      return {
        status: response.status,
        value,
        headers: response.headers,
        responseBytes: responseBody === null ? 0 : Buffer.byteLength(responseBody, 'utf8'),
      };
    }
    async function thread(
      author = recipient.actor.accountId,
      visibility: 'published' | 'draft' = 'published',
      boardId = board.id,
    ) {
      const result = await call(author, 'POST', '/v1/threads', {
        title: 'Reply notices',
        body: fromPlainText('Opening post'),
        licence: 'MIT',
        subjectIds: [],
        boardId,
        visibility,
      });
      expect(result).toMatchObject({ status: 201 });
      const value = result.value.thread as { id: string; firstPost: { id: string; revisionId: string } };
      for (const id of credentials.keys()) {
        await grant(id, 'thread:read', grantResource(value.id));
        await grant(id, 'post:create', grantResource(value.id));
        await grant(id, 'post:read', grantResource(value.firstPost.id));
      }
      return value;
    }
    async function post(threadId: string, author = actor.actor.accountId, parentId?: string) {
      const result = await call(author, 'POST', `/v1/threads/${threadId}/posts`, {
        body: fromPlainText('Reply body'),
        licence: 'MIT',
        subjectIds: [],
        ...(parentId === undefined ? {} : { parentId }),
      });
      expect(result).toMatchObject({ status: 201 });
      const value = result.value.post as { id: string; revisionId: string };
      for (const id of credentials.keys()) await grant(id, 'post:read', grantResource(value.id));
      return value;
    }
    async function envelope(postId: string): Promise<Envelope> {
      const { rows } = await growth.admin.query(
        "SELECT * FROM core.outbox WHERE type='com.rezics.content.post.published.v1' AND data->>'itemId'=$1",
        [postId],
      );
      expect(rows).toHaveLength(1);
      const row = rows[0]!;
      const event: CloudEvent = {
        specversion: '1.0',
        id: row.id,
        source: `urn:rezics:log:${row.partition_no}.${row.epoch}`,
        type: row.type,
        time: new Date(row.recorded_at).toISOString(),
        datacontenttype: 'application/json',
        sequence: String(row.position).padStart(19, '0'),
        subject: row.subject,
        data: row.data,
      };
      const events: CloudEvent[] = [];
      events[row.event_seq] = event;
      return { partition: row.partition_no, epoch: row.epoch, position: BigInt(row.position), events };
    }
    async function notices(postId: string) {
      return (
        await growth.admin.query(
          'SELECT recipient_id,kind,actor_id,thread_id,post_id,source_id FROM content.notice WHERE source_id=$1',
          [postId],
        )
      ).rows;
    }
    return {
      db: growth,
      accounts: {
        actor: actor.actor.accountId,
        recipient: recipient.actor.accountId,
        principal: principal.actor.accountId,
        access: system.access,
        grant,
      },
      boardId: board.id,
      call,
      async readWithScopes(accountId: string, path: string, scopes: readonly string[]) {
        const { bearer } = await system.auth.issue({ accountId, clientId: system.auth.ordinaryClient.id, scopes });
        return call(accountId, 'GET', path, undefined, undefined, bearer);
      },
      async newReadClient(accountId: string) {
        const clientId = `reply_notice_reader_${randomUUID()}`;
        const scopes = system.auth.ordinaryScopes;
        await system.nativeAuth.internal.registerClient({ clientId, firstParty: true, scopes: [...scopes] });
        const { bearer } = await system.auth.issue({ accountId, clientId, scopes });
        return (path: string) => call(accountId, 'GET', path, undefined, undefined, bearer);
      },
      thread,
      post,
      envelope,
      notices,
      async close() {
        try {
          await db?.close();
        } finally {
          await system.close();
        }
      },
    };
  } catch (error) {
    try {
      await db?.close();
    } finally {
      await system.close();
    }
    throw error;
  }
}

export type ReplyNoticeFixture = Awaited<ReturnType<typeof replyNoticeFixture>>;
