import { expect, setDefaultTimeout, test } from 'bun:test';
import { fromPlainText } from '@rezics/document';
import { hostedChaptersFixture } from './support/hosted-chapters-fixture.ts';
import { readHostedLanguageNamespaceBinding } from '../../src/content/hosted-chapter-language-namespace.ts';
import { accountDeletionRuntime, deletePersona } from '../support/account-deletion.ts';
import { eraseAccountAuthoredItem } from '../../src/content/account-erasure-authored.ts';
import { routeOf } from '../../src/route/route.ts';

setDefaultTimeout(240_000);

test('native account cleanup redacts private language facts without changing a published namespace snapshot', async () => {
  const owner = await hostedChaptersFixture();
  try {
    const book = await owner.native.thread('published');
    const source = await owner.native.thread('published', fromPlainText('An eligible public chapter.'));
    const later = await owner.native.thread('draft', fromPlainText('A never-selected private draft.'));
    const catalogueId = book.firstPost.id;
    const path = `/v1/hostedCatalogues/${catalogueId}`;
    const occurrenceId = owner.newOccurrenceIdFor(catalogueId);
    const target = owner.target(source);
    const created = await owner.native.command('/v1/hostedCatalogues', {
      postId: catalogueId,
      threadId: book.id,
      placements: [],
    });
    const inserted = await owner.native.command(
      `${path}:insertDraftPoint`,
      {
        expectedRevisionId: created.revisionId,
        occurrenceId,
        parentId: null,
        beforeOccurrenceId: null,
        title: 'Public chapter',
        placement: { kind: 'chapter', target },
      },
      200,
    );
    const bound = await owner.native.command(
      `${path}/occurrences/${occurrenceId}:bindLanguage`,
      {
        expectedRevisionId: inserted.revisionId,
        language: 'fr',
        title: 'Selected public title',
        target,
      },
      200,
    );
    const publication = await owner.native.command(
      `${path}:publish`,
      {
        expectedRevisionId: bound.revisionId,
        expectedPublicationId: null,
        occurrenceIds: [occurrenceId],
      },
      200,
    );
    const snapshot = await readHostedLanguageNamespaceBinding(
      owner.native.pool,
      catalogueId,
      publication.revisionId,
      occurrenceId,
      'fr',
    );
    expect(snapshot?.title).toBe('Selected public title');
    await owner.native.command(
      `${path}/occurrences/${occurrenceId}:bindLanguage`,
      {
        expectedRevisionId: bound.revisionId,
        language: 'fr',
        title: 'Never-public title',
        target: owner.target(later),
      },
      200,
    );
    const authorId = owner.native.author.actor.accountId;
    const deletion = accountDeletionRuntime(owner.native.system);
    const committed = await deletePersona(
      { version: 1, pool: owner.native.pool, auth: deletion.auth },
      { accountId: authorId, bearer: owner.native.author.bearer },
    );
    // This fixture has no effects relay. The Auth action reads the durable
    // erasure status before returning. Deliver the actual Content item twice.
    expect(committed.accountId).toBe(authorId);
    await eraseAccountAuthoredItem({ pool: owner.native.pool }, authorId, 'post', catalogueId);
    await eraseAccountAuthoredItem({ pool: owner.native.pool }, authorId, 'post', catalogueId);
    const drafts = await owner.native.pool.query<{ title: string | null; title_redacted: boolean; target: unknown }>(
      `SELECT title,title_redacted,target FROM content.hosted_chapter_language_binding WHERE route=$1 AND catalogue_id=$2`,
      [routeOf(catalogueId), catalogueId],
    );
    expect(drafts.rows).toHaveLength(2);
    expect(drafts.rows.every((row) => row.title === null && row.title_redacted && row.target !== null)).toBe(true);
    expect(
      await readHostedLanguageNamespaceBinding(
        owner.native.pool,
        catalogueId,
        publication.revisionId,
        occurrenceId,
        'fr',
      ),
    ).toEqual(snapshot);
  } finally {
    await owner.close();
  }
});
