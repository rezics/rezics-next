import { fromPlainText } from '@rezics/document';
import { expect, test } from 'bun:test';
import { requireHostedReadingPort } from '../../src/library/hosted-reading-bind.ts';
import { partitionOf, routeOf } from '../../src/route/route.ts';
import { hostedChaptersFixture } from '../content/support/hosted-chapters-fixture.ts';

test('an editorial chapter must match the Work and current publication and lose metadata on revocation', async () => {
  const fixture = await hostedChaptersFixture();
  try {
    const { native } = fixture;
    const { subject: book } = await native.command('/v1/subjects', {
      type: 'schema:Book',
      labels: { en: 'A book of lanterns' },
    });
    const { subject: unrelated } = await native.command('/v1/subjects', {
      type: 'schema:Book',
      labels: { en: 'Another work' },
    });
    const catalogue = await fixture.threadOutsidePartition(partitionOf(routeOf(book.id)!));
    const catalogueId = catalogue.firstPost.id;
    const relation = await native.revise(catalogue.firstPost, { subjectIds: [book.id] });
    expect(relation.status).toBe(200);
    await fixture.projectSubjectThread(catalogue.id);

    const target = fixture.target(await native.thread('draft', fromPlainText('A private source body.')));
    const occurrenceId = fixture.newOccurrenceIdFor(catalogueId);
    const partId = fixture.newOccurrenceIdFor(catalogueId);
    const draft = await native.command('/v1/hostedCatalogues', {
      postId: catalogueId,
      threadId: catalogue.id,
      placements: [
        { kind: 'part', occurrenceId: partId, parentId: null, position: 0, title: 'Part one' },
        { kind: 'chapter', occurrenceId, parentId: partId, position: 0, title: 'La lanterne', target },
      ],
    });
    const path = `/v1/hostedCatalogues/${catalogueId}`;
    const translation = await native.command(
      `${path}/occurrences/${occurrenceId}:bindLanguage`,
      { expectedRevisionId: draft.revisionId, language: 'fr', title: 'La lanterne', target, makeDefault: true },
      200,
    );
    const consent = await native.command(
      `/v1/posts/${target.postId}:issueRevisionDisclosure`,
      { catalogueId, target },
      200,
    );
    const release = await native.command(
      `${path}:publish`,
      {
        expectedRevisionId: translation.revisionId,
        expectedPublicationId: null,
        occurrenceIds: [partId, occurrenceId],
      },
      200,
    );
    const reader = native.system.actors.other.actor;
    const read = (subjectId: string, id: string) =>
      requireHostedReadingPort().readCurrentChapter!(
        reader,
        { subjectId, catalogueId, occurrenceId: id, languages: ['fr'] },
        Date.now() + 30_000,
      );
    const current = await read(book.id, occurrenceId);
    expect(current).toMatchObject({
      occurrenceId,
      title: 'La lanterne',
      target,
      publicationRevisionId: release.revisionId,
      structureRevisionId: translation.revisionId,
      bodyLanguage: 'fr',
    });
    expect(current).not.toHaveProperty('document');
    expect(await read(book.id, partId)).toBeNull();
    expect(await read(book.id, fixture.newOccurrenceIdFor(catalogueId))).toBeNull();
    expect(await read(unrelated.id, occurrenceId)).toBeNull();

    await native.command(
      `/v1/posts/${target.postId}:revokeRevisionDisclosure`,
      { disclosureId: consent.disclosureId, catalogueId, target },
      200,
    );
    expect(await read(book.id, occurrenceId)).toBeNull();
  } finally {
    await fixture.close();
  }
}, 180_000);
