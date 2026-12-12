import { expect } from 'bun:test';
import type { PoolClient } from 'pg';
import type { HostedCommandDependencies } from '../../../src/content/hosted-chapters-commands.ts';
import { nativeGrantor } from './native-system.ts';
import { fromPlainText } from '@rezics/document';
import type { CloudEvent } from '../../../src/events/log.ts';
import { createSubjectThreadEffect } from '../../../src/content/subject-thread-index.ts';
import type { HostedDependencies, HostedPostTarget } from '../../../src/content/hosted-chapters-model.ts';
import { anchorRoute, newId, partitionOf, routeOf } from '../../../src/route/route.ts';
import { postPublicationFixture, type PublicationPost } from './post-publication-fixture.ts';
import { retainedHostedData } from './hosted-retained-data.ts';

type ThreadPost = { id: string; firstPost: PublicationPost };

export const hostedCommandContext = (idempotencyKey = crypto.randomUUID()) => ({
  deadline: Date.now() + 120_000,
  idempotencyKey,
  requestId: crypto.randomUUID(),
});

type Transaction<T> = (client: PoolClient) => Promise<T>;

/** Reuse ordinary Post creation and its real native Access/publication path. */
export async function hostedChaptersFixture() {
  const native = await postPublicationFixture();
  try {
    const catalogue = await native.thread();
    const route = routeOf(catalogue.firstPost.id);
    if (route === null) throw new Error('Hosted fixture catalogue has no route');

    const target = (thread: ThreadPost): HostedPostTarget => {
      const post = thread.firstPost as PublicationPost & { sha256: string };
      return { threadId: thread.id, postId: post.id, revisionId: post.revisionId, sha256: post.sha256 };
    };
    const commandKeyOutsidePartition = (excluded: number, operation: string) => {
      for (let attempt = 0; attempt < 256; attempt++) {
        const key = `hosted-discovery-${crypto.randomUUID()}`;
        const identity = `${native.author.actor.accountId}\n${operation}\n${key}`;
        if (partitionOf(anchorRoute(native.system.routeKey, identity)) !== excluded) return key;
      }
      throw new Error('Could not choose a hosted discovery route outside the excluded partition');
    };
    async function subjectOutsidePartition(excludedPartition: number): Promise<string> {
      const { subject: scheme } = await native.command('/v1/subjects', {
        type: 'skos:ConceptScheme',
        labels: { en: 'Hosted discovery' },
      });
      const key = commandKeyOutsidePartition(excludedPartition, 'subject.create');
      const expectedRoute = anchorRoute(
        native.system.routeKey,
        `${native.author.actor.accountId}\nsubject.create\n${key}`,
      );
      const created = await native.call(
        'POST',
        '/v1/subjects',
        {
          type: 'skos:Concept',
          labels: { en: `Hosted discovery ${crypto.randomUUID()}` },
          statements: {
            'skos:inScheme': [{ property: { id: 'skos:inScheme' }, value: { type: 'value', content: scheme.id } }],
          },
        },
        { key },
      );
      if (created.status !== 201) throw new Error(`Hosted discovery Subject creation failed (${created.status})`);
      const id = created.value.subject.id as string;
      if (routeOf(id) !== expectedRoute) throw new Error('Hosted discovery Subject did not use its selected route');
      if (partitionOf(routeOf(id)!) === excludedPartition)
        throw new Error('Hosted discovery Subject did not use its selected partition');
      return id;
    }
    async function threadOutsidePartition(excludedPartition: number): Promise<ThreadPost> {
      const key = commandKeyOutsidePartition(excludedPartition, 'content.thread.create');
      const expectedRoute = anchorRoute(
        native.system.routeKey,
        `${native.author.actor.accountId}\ncontent.thread.create\n${key}`,
      );
      const created = await native.call(
        'POST',
        '/v1/threads',
        {
          title: 'Hosted discovery catalogue',
          body: fromPlainText('Catalogue post'),
          licence: 'MIT',
          subjectIds: [],
          placeId: native.realm.realmId,
          visibility: 'published',
        },
        { key },
      );
      if (created.status !== 201) throw new Error(`Hosted discovery thread creation failed (${created.status})`);
      const thread = created.value.thread as ThreadPost;
      if (routeOf(thread.id) !== expectedRoute)
        throw new Error('Hosted discovery thread did not use its selected route');
      return thread;
    }
    async function projectSubjectThread(threadId: string): Promise<void> {
      const sourceTypes = [
        'com.rezics.content.thread.created.v1',
        'com.rezics.content.post.created.v1',
        'com.rezics.content.revision.created.v1',
      ];
      const events = await native.pool.query<{
        partition_no: number;
        epoch: number;
        position: string;
        id: string;
        type: string;
        subject: string;
        data: Record<string, unknown>;
        recorded_at: Date;
      }>(
        `SELECT partition_no,epoch,position::text,id::text,type,subject::text,data,recorded_at
         FROM core.outbox WHERE type=ANY($1::text[]) AND data->>'threadId'=$2
         ORDER BY position,event_seq`,
        [sourceTypes, threadId],
      );
      const effect = createSubjectThreadEffect(native.pool);
      for (const row of events.rows) {
        await effect.run({
          specversion: '1.0',
          id: row.id,
          source: `urn:rezics:log:${row.partition_no}.${row.epoch}`,
          type: row.type,
          subject: row.subject,
          time: row.recorded_at.toISOString(),
          datacontenttype: 'application/json',
          sequence: row.position.padStart(19, '0'),
          data: row.data,
        } as CloudEvent);
      }
    }
    async function transact<T>(begin: string, work: Transaction<T>): Promise<T> {
      const client = await native.pool.connect();
      let discard = false;
      try {
        await client.query(begin);
        const value = await work(client);
        await client.query('COMMIT');
        return value;
      } catch (error) {
        try {
          await client.query('ROLLBACK');
        } catch {
          discard = true;
        }
        throw error;
      } finally {
        client.release(discard);
      }
    }
    function readDependencies(): HostedDependencies {
      return {
        pool: native.pool,
        access: native.system.access,
        tokens: native.system.tokenKeys,
        clock: () => new Date(),
      };
    }
    return {
      native,
      readDependencies,
      commandDependencies: (): HostedCommandDependencies => ({
        ...readDependencies(),
        routeKey: native.system.routeKey,
      }),
      transaction: <T>(work: Transaction<T>) => transact('BEGIN', work),
      serializable: <T>(work: Transaction<T>) => transact('BEGIN ISOLATION LEVEL SERIALIZABLE', work),
      catalogueId: catalogue.firstPost.id,
      threadId: catalogue.id,
      retained: retainedHostedData({ native, catalogueId: catalogue.firstPost.id, threadId: catalogue.id }),
      newOccurrenceId: () => newId(route),
      // Platform governance can delegate access:grant. Only the author
      // already holds all the Post actions needed to revoke this role.
      async prepareOwnerRevocation(id: string) {
        const route = routeOf(id)!;
        const resource = { route, id };
        const subject = { kind: 'account', id: native.author.actor.accountId };
        const owner = await native.pool.query<{ valid: string }>(
          `SELECT valid::text FROM access.resource_role_grant
          WHERE route=$1 AND resource_id=$2 AND subject_id=$3
            AND grant_role='content.post.owner' AND upper_inf(valid)`,
          [route, id, subject.id],
        );
        expect(owner.rows).toHaveLength(1);
        const grant = await native.system.kernel.handle(
          new Request('https://content.test/v1/grants', {
            method: 'POST',
            headers: {
              authorization: `Bearer ${nativeGrantor(native.system).bearer}`,
              'content-type': 'application/json',
              'idempotency-key': JSON.stringify(crypto.randomUUID()),
            },
            body: JSON.stringify({ resource, subject, actions: ['access:grant'], valid: '(,)' }),
          }),
        );
        expect(grant.status, await grant.text()).toBe(201);
        return () =>
          native.call('POST', '/v1/roleGrants:revoke', {
            resource,
            subject,
            role: 'content.post.owner',
            valid: owner.rows[0]!.valid,
          });
      },
      newOccurrenceIdFor: (id: string) => newId(routeOf(id)!),
      subjectOutsidePartition,
      threadOutsidePartition,
      projectSubjectThread,
      target,
      async protectedChapter() {
        const created = await native.command('/v1/threads', {
          title: 'Protected source',
          body: fromPlainText('Protected chapter'),
          licence: 'MIT',
          subjectIds: [],
          placeId: native.realm.realmId,
          visibility: 'protected',
        });
        return target(created.thread as ThreadPost);
      },
      close: native.close,
    };
  } catch (error) {
    await native.close();
    throw error;
  }
}
