import { expect, setDefaultTimeout, test } from 'bun:test';
import { eraseAccountAuthoredItem, eraseAccountAuthoredPage } from '../../src/content/account-erasure-authored.ts';
import { appendHostedRootChapter, type HostedCommandDependencies } from '../../src/content/hosted-chapters-commands.ts';
import { accountDeletionRuntime, deletePersona, drainEffects } from '../support/account-deletion.ts';
import { partitionOf, routeOf } from '../../src/route/route.ts';
import { hostedChaptersFixture } from './support/hosted-chapters-fixture.ts';

setDefaultTimeout(180_000);

test('account erasure clears private hosted titles before locator acknowledgement and replays late items', async () => {
  const f = await hostedChaptersFixture();
  try {
    const pool = f.native.pool;
    const catalogueRoute = routeOf(f.catalogueId)!;
    const authorId = f.native.author.actor.accountId;
    const source = await f.native.thread();
    const target = f.target(source);
    const path = `/v1/hostedCatalogues/${f.catalogueId}`;
    const baseOccurrence = f.newOccurrenceId();
    const base = await f.native.command('/v1/hostedCatalogues', {
      postId: f.catalogueId,
      threadId: f.threadId,
      placements: [
        {
          occurrenceId: baseOccurrence,
          parentId: null,
          position: 0,
          title: 'Published account label',
          kind: 'chapter',
          target,
        },
      ],
    });
    const release = await f.native.command(
      `${path}:publish`,
      {
        expectedRevisionId: base.revisionId,
        expectedPublicationId: null,
        occurrenceIds: [baseOccurrence],
      },
      200,
    );
    const dependencies: HostedCommandDependencies = {
      pool,
      access: f.native.system.access,
      tokens: f.native.system.tokenKeys,
      routeKey: f.native.system.routeKey,
      clock: () => new Date(),
    };
    let head = base.revisionId;
    for (const title of ['Private account append one', 'Private account append two']) {
      const appended = await appendHostedRootChapter(
        dependencies,
        f.native.author.actor,
        f.catalogueId,
        { expectedRevisionId: head, occurrenceId: f.newOccurrenceId(), title, target },
        { idempotencyKey: crypto.randomUUID(), deadline: Date.now() + 120_000, requestId: crypto.randomUUID() },
      );
      head = appended.value.revisionId;
    }
    const beforeRevision = await pool.query<{ head_revision_id: string }>(
      'SELECT head_revision_id::text FROM content.post WHERE route=$1 AND post_id=$2',
      [catalogueRoute, f.catalogueId],
    );
    expect(
      (
        await f.native.revise(
          { id: f.catalogueId, revisionId: beforeRevision.rows[0]!.head_revision_id, visibility: 'published' },
          {},
        )
      ).status,
    ).toBe(200);
    const current = await pool.query<{ head_revision_id: string }>(
      'SELECT head_revision_id::text FROM content.post WHERE route=$1 AND post_id=$2',
      [catalogueRoute, f.catalogueId],
    );
    const revisionsBefore = await pool.query(
      `SELECT revision_id::text,body IS NOT NULL AS has_body
       FROM content.revision WHERE route=$1 AND post_id=$2 ORDER BY recorded_at,revision_id`,
      [catalogueRoute, f.catalogueId],
    );
    expect(revisionsBefore.rows.length).toBeGreaterThan(1);
    const publishedRows = async () =>
      (
        await pool.query(
          `SELECT p.occurrence_id,p.occurrence_state,p.title_redacted
           FROM content.hosted_version_revision r
           JOIN content.hosted_occurrence_state_version p USING(route,catalogue_id,generation_id)
          WHERE r.route=$1 AND r.catalogue_id=$2 AND r.revision_id=$3 AND r.revision_kind='publication'
          ORDER BY p.occurrence_id,p.sequence`,
          [catalogueRoute, f.catalogueId, release.revisionId],
        )
      ).rows;
    const releaseBefore = await publishedRows();
    expect(releaseBefore).toMatchObject([{ occurrence_id: baseOccurrence, title_redacted: false }]);
    const privateTitles = async () =>
      (
        await pool.query(
          `SELECT count(DISTINCT p.occurrence_id)::int AS occurrences,
                bool_and(p.title_redacted) AS redacted,
                bool_or(p.occurrence_state IS DISTINCT FROM content.redact_hosted_ordered_title(p.occurrence_state,false)) AS has_title
           FROM content.hosted_tree_generation g
           JOIN content.hosted_occurrence_state_version p USING(route,catalogue_id,generation_id)
          WHERE g.route=$1 AND g.catalogue_id=$2 AND g.generation_kind='draft'`,
          [catalogueRoute, f.catalogueId],
        )
      ).rows[0];
    expect(await privateTitles()).toEqual({ occurrences: 3, redacted: false, has_title: true });

    await pool.query(
      `INSERT INTO content.author_item(route,author_account_id,item_kind,item_id,thread_id,thread_kind,
                                       created_at,source_epoch,source_position)
       SELECT p.route,p.author_account_id,'post',p.post_id,p.thread_id,t.kind,t.created_at,1,1
       FROM content.post p JOIN content.thread t USING(route,thread_id)
       WHERE p.route=$1 AND p.post_id=$2`,
      [catalogueRoute, f.catalogueId],
    );
    const deletion = accountDeletionRuntime(f.native.system);
    await deletePersona(
      { version: 1, pool, auth: deletion.auth },
      { accountId: authorId, bearer: f.native.author.bearer },
    );
    await drainEffects(pool, partitionOf(routeOf(authorId)!));

    const page = await eraseAccountAuthoredPage({ pool }, authorId, null);
    expect(page.next).toBeNull();
    expect(
      (
        await pool.query('SELECT 1 FROM content.author_item WHERE route=$1 AND author_account_id=$2', [
          routeOf(authorId),
          authorId,
        ])
      ).rows,
    ).toEqual([]);
    expect(await privateTitles()).toEqual({ occurrences: 3, redacted: true, has_title: false });
    expect(await publishedRows()).toEqual(releaseBefore);
    const revisionsAfter = await pool.query(
      `SELECT revision_id::text,body IS NOT NULL AS has_body
       FROM content.revision WHERE route=$1 AND post_id=$2 ORDER BY recorded_at,revision_id`,
      [catalogueRoute, f.catalogueId],
    );
    expect(revisionsAfter.rows.filter((row) => row.has_body)).toHaveLength(1);
    expect(revisionsAfter.rows.find((row) => row.has_body)?.revision_id).toBe(current.rows[0]!.head_revision_id);
    expect(revisionsAfter.rows).toHaveLength(revisionsBefore.rows.length);

    // A delayed author-item projection is disposed by the same native path
    // before its locator is removed; duplicate delivery is harmless.
    await pool.query(
      `INSERT INTO content.author_item(route,author_account_id,item_kind,item_id,thread_id,thread_kind,
                                       created_at,source_epoch,source_position)
       SELECT p.route,p.author_account_id,'post',p.post_id,p.thread_id,t.kind,t.created_at,2,2
       FROM content.post p JOIN content.thread t USING(route,thread_id)
       WHERE p.route=$1 AND p.post_id=$2`,
      [catalogueRoute, f.catalogueId],
    );
    await eraseAccountAuthoredItem({ pool }, authorId, 'post', f.catalogueId);
    await eraseAccountAuthoredItem({ pool }, authorId, 'post', f.catalogueId);
    expect(
      (
        await pool.query('SELECT 1 FROM content.author_item WHERE route=$1 AND author_account_id=$2', [
          routeOf(authorId),
          authorId,
        ])
      ).rows,
    ).toEqual([]);
    expect(await privateTitles()).toEqual({ occurrences: 3, redacted: true, has_title: false });
    expect(await publishedRows()).toEqual(releaseBefore);
  } finally {
    await f.close();
  }
});
