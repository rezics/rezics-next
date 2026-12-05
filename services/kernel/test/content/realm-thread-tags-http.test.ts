import { expect, test } from 'bun:test';
import { fromPlainText } from '@rezics/document';
import { PLATFORM_RESOURCE } from '../../src/access/bootstrap-governance.ts';
import { createRealmSubjectLifecycle } from '../../src/content/realm-subject-lifecycle.ts';
import type { CloudEvent } from '../../src/events/log.ts';
import { routeOf } from '../../src/route/route.ts';
import { GLOBAL_CONTEXT } from '../../src/semantic/definitions.ts';
import { realmBoardWorld } from './realm-board-create-support.ts';
import { readTestRealmSubjectIdentityMappings } from './realm-identity-reader.ts';

test('Realm Thread tags require their exact gate and count only current public openings in that Realm', async () => {
  const world = await realmBoardWorld();
  try {
    const path = '/v1/realms/' + world.realm.realmId + '/threadTags';
    const filter = (tag: string) => path + '?' + new URLSearchParams({ tag });
    const grant = {
      resource: PLATFORM_RESOURCE,
      subject: { kind: 'account', id: world.owner.accountId },
      actions: ['gate:realm_thread_tags'],
      valid: '(,)',
    };
    expect((await world.call('GET', path)).value.code).toBe('platform_closed');
    await world.checked('POST', '/v1/grants', grant);
    const { boardId } = (await world.directBoard(world.conceptId)).value;
    const nonConcepts: string[] = [];
    for (let index = 0; index < 9; index++) nonConcepts.push(await world.subject('wd:Q95074'));
    const tag = await world.subject('skos:Concept', world.schemeId);
    const privateTag = await world.subject('skos:Concept', world.schemeId);
    const unselectedTag = await world.subject('skos:Concept', world.schemeId);
    const lifecycle = createRealmSubjectLifecycle({
      pool: world.db.pool,
      readIdentityMappings: readTestRealmSubjectIdentityMappings,
    });
    const publish = async (title: string, subjectIds: string[], visibility: 'published' | 'protected') => {
      const { thread } = await world.checked('POST', '/v1/threads', {
        title,
        boardId,
        visibility,
        subjectIds,
        body: fromPlainText(title),
        licence: 'MIT',
      });
      const result = await world.db.admin.query<{
        id: string;
        partition_no: number;
        epoch: number;
        type: string;
        subject: string;
        position: string;
        data: unknown;
        recorded_at: Date;
      }>(
        `SELECT id, partition_no, epoch, type, subject, position::text AS position, data, recorded_at
         FROM core.outbox WHERE subject=$1 AND type='com.rezics.content.thread.created.v1'`,
        [thread.firstPost.id],
      );
      const row = result.rows[0];
      if (!row) throw new Error('Missing native Thread creation event');
      const event: CloudEvent = {
        specversion: '1.0',
        id: row.id,
        source: `urn:rezics:log:${row.partition_no}.${row.epoch}`,
        type: row.type,
        subject: row.subject,
        time: new Date(row.recorded_at).toISOString(),
        datacontenttype: 'application/json',
        sequence: row.position.padStart(19, '0'),
        data: row.data,
      };
      await lifecycle.effect.run(event);
      return thread as { id: string; firstPost: { id: string; revisionId: string } };
    };
    const first = await publish('First tagged discussion', [tag], 'published');
    const second = await publish('Second tagged discussion', [tag], 'published');
    await publish('Different tag discussion', [unselectedTag], 'published');
    await publish('Discussion with non-tag references', nonConcepts, 'published');
    await publish('Protected discussion', [tag, privateTag], 'protected');

    const directory = await world.checked('GET', path, undefined, 200);
    expect(
      directory.tags
        .map(({ id, minimumTopicCount }: { id: string; minimumTopicCount: number }) => [id, minimumTopicCount])
        .sort(),
    ).toEqual(
      [
        [tag, 2],
        [unselectedTag, 1],
      ].sort(),
    );
    expect(directory.selection).toBeNull();
    const filtered = await world.call('GET', filter(tag));
    expect(filtered.response.status).toBe(200);
    expect(filtered.response.headers.get('cache-control')).toBe('private, no-store');
    const ids = (rows: { id: string }[]) => rows.map(({ id }) => id).sort();
    expect(ids(filtered.value.selection.discussions)).toEqual([first.id, second.id].sort());
    expect((await world.checked('GET', filter(privateTag), undefined, 200)).selection).toBeNull();
    const reader = await world.person();
    const readerCredentials = { bearer: reader.bearer };
    expect((await world.call('GET', path, undefined, readerCredentials)).value.code).toBe('platform_closed');

    const { space } = await world.checked('POST', '/v1/spaces', { title: 'Other tag scope', summary: 'Other scope' });
    const { realm } = await world.checked('POST', '/v1/realms', {
      spaceId: space.spaceId,
      title: 'Other tag scope',
      summary: 'Other scope',
      visibility: 'public',
      contextId: GLOBAL_CONTEXT,
    });
    const other = await world.checked('GET', '/v1/realms/' + realm.realmId + '/threadTags?tag=' + tag, undefined, 200);
    expect(other).toMatchObject({ realmId: realm.realmId, tags: [], selection: null });

    // Retain obsolete projection rows to exercise the exact current opening guard.
    await world.checked('DELETE', '/v1/posts/' + first.firstPost.id, undefined, 204);
    const afterDeletion = await world.checked('GET', filter(tag), undefined, 200);
    expect(ids(afterDeletion.selection.discussions)).toEqual([second.id]);
    expect(afterDeletion.tags.find((entry: { id: string }) => entry.id === tag).minimumTopicCount).toBe(1);

    // The seven-row count seek is full, but only the same second opening still qualifies.
    // Deletion leaves the raw candidates until the corresponding lifecycle effects run.
    for (let index = 0; index < 5; index++) {
      const retired = await publish(`Retired tagged discussion ${index}`, [tag], 'published');
      await world.checked('DELETE', '/v1/posts/' + retired.firstPost.id, undefined, 204);
    }
    const raw = await world.db.admin.query<{ candidate_count: number }>(
      `SELECT count(*)::integer AS candidate_count
       FROM content.realm_subject_candidate
       WHERE route = $1 AND realm_id = $2 AND original_id = $3 AND terminal_id = $3
         AND active AND kind = 'discussion' AND public_concept`,
      [routeOf(world.realm.realmId), world.realm.realmId, tag],
    );
    expect(raw.rows[0]?.candidate_count).toBe(7);
    expect(await world.checked('GET', filter(tag), undefined, 200)).toEqual(afterDeletion);

    await world.checked(
      'POST',
      '/v1/posts/' + second.firstPost.id + '/revisions',
      { body: fromPlainText('Remove the topic reference'), licence: 'MIT', subjectIds: [] },
      200,
      { headers: { 'if-match': JSON.stringify(second.firstPost.revisionId) } },
    );
    const afterWithdrawal = await world.checked('GET', filter(tag), undefined, 200);
    expect(afterWithdrawal.selection).toBeNull();
    expect(ids(afterWithdrawal.tags)).toEqual([unselectedTag]);
    const restrictedTag = await world.subject('skos:Concept', world.schemeId);
    const restricted = await publish('Restricted tagged discussion', [restrictedTag], 'published');
    const post = restricted.firstPost;
    const postResource = { id: post.id, route: routeOf(post.id)! };
    const readerSubject = { kind: 'account', id: reader.accountId };
    await world.checked('POST', '/v1/grants', { ...grant, subject: readerSubject });
    await world.checked('POST', '/v1/grants', {
      ...grant,
      resource: postResource,
      subject: readerSubject,
      actions: ['post:read'],
    });
    await world.checked('POST', '/v1/grants', {
      ...grant,
      resource: postResource,
      actions: ['moderation:takedown'],
    });
    const beforeRestriction = await world.checked('GET', filter(restrictedTag), undefined, 200, readerCredentials);
    expect(ids(beforeRestriction.selection.discussions)).toEqual([restricted.id]);
    expect(beforeRestriction.tags.find((entry: { id: string }) => entry.id === restrictedTag).minimumTopicCount).toBe(
      1,
    );
    await world.checked(
      'POST',
      '/v1/posts/' + post.id + ':restrictRevision',
      { revisionId: post.revisionId, mode: 'public', reason: 'Restrict the public opening' },
      200,
    );
    const exactPost = await world.checked('GET', '/v1/posts/' + post.id, undefined, 200, readerCredentials);
    expect(exactPost.post.revisionId).toBe(post.revisionId);
    const afterRestriction = await world.checked('GET', filter(restrictedTag), undefined, 200, readerCredentials);
    expect(afterRestriction.selection).toBeNull();
    expect(ids(afterRestriction.tags)).toEqual([unselectedTag]);

    await world.checked('POST', '/v1/grants:revoke', { ...grant, subject: readerSubject }, 200);
    expect((await world.call('GET', filter(tag), undefined, readerCredentials)).value.code).toBe('platform_closed');
  } finally {
    await world.close();
  }
}, 120_000);
