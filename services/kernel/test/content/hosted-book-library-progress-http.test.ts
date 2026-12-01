import { fromPlainText } from '@rezics/document';
import { expect, test } from 'bun:test';
import { partitionOf, routeOf } from '../../src/route/route.ts';
import { hostedChaptersFixture } from './support/hosted-chapters-fixture.ts';
import { nativeOperator } from './support/native-system.ts';

test('Hosted Book Progress admits an exact Subject and survives revocation of the chapter source', async () => {
  const fixture = await hostedChaptersFixture();
  try {
    const { native } = fixture;
    const { system } = native;
    const exposure = await system.kernel.handle(
      new Request('https://content.test/v1/platform/exposure/reading_progress:open', {
        method: 'POST',
        headers: {
          authorization: `Bearer ${nativeOperator(system).bearer}`,
          'idempotency-key': JSON.stringify(crypto.randomUUID()),
        },
      }),
    );
    expect(exposure.status, await exposure.text()).toBe(200);

    const { subject: book } = await native.command('/v1/subjects', {
      type: 'schema:Book',
      labels: { en: 'A Book with reading progress' },
    });
    const { subject: unrelated } = await native.command('/v1/subjects', {
      type: 'schema:Book',
      labels: { en: 'A Book without the hosted chapter' },
    });
    const catalogue = await fixture.threadOutsidePartition(partitionOf(routeOf(book.id)!));
    const catalogueId = catalogue.firstPost.id;
    const relation = await native.revise(catalogue.firstPost, { subjectIds: [book.id] });
    expect(relation.status).toBe(200);
    await fixture.projectSubjectThread(catalogue.id);

    const chapter = await native.thread('draft', fromPlainText('La lanterne brûlait encore.'));
    const target = fixture.target(chapter);
    const occurrenceId = fixture.newOccurrenceIdFor(catalogueId);
    const draft = await native.command('/v1/hostedCatalogues', {
      postId: catalogueId,
      threadId: catalogue.id,
      placements: [{ kind: 'chapter', occurrenceId, parentId: null, position: 0, title: 'La lanterne', target }],
    });
    const bookPath = `/v1/hostedCatalogues/${catalogueId}`;
    const translation = await native.command(
      `${bookPath}/occurrences/${occurrenceId}:bindLanguage`,
      { expectedRevisionId: draft.revisionId, language: 'fr', title: 'La lanterne', target, makeDefault: true },
      200,
    );
    const consent = await native.command(
      `/v1/posts/${target.postId}:issueRevisionDisclosure`,
      { catalogueId, target },
      200,
    );
    const release = await native.command(
      `${bookPath}:publish`,
      { expectedRevisionId: translation.revisionId, expectedPublicationId: null, occurrenceIds: [occurrenceId] },
      200,
    );
    const source = {
      catalogueId,
      publicationRevisionId: release.revisionId,
      occurrenceId,
      targetPostId: target.postId,
      targetRevisionId: target.revisionId,
      targetSha256: target.sha256,
    };
    const reader = { other: true };
    const path = '/v1/progressSessions';
    const start = { subjectId: book.id, mode: 'scalar_amount', unit: 'page', hostedSource: source };
    const key = crypto.randomUUID();
    const otherBooks = await native.call(
      'GET',
      `/v1/subjects/${unrelated.id}/hostedCatalogues?limit=1`,
      undefined,
      reader,
    );
    expect(otherBooks.status).toBe(200);
    expect(otherBooks.value.items).toEqual([]);
    expect((await native.call('POST', path, { ...start, subjectId: unrelated.id }, reader)).status).toBe(404);
    expect(
      (await native.call('POST', path, { ...start, hostedSource: { ...source, targetSha256: '0'.repeat(64) } }, reader))
        .status,
    ).toBe(404);
    expect(
      (await native.call('GET', `${path}?subjectId=${book.id}`, undefined, reader)).value.progressSessions,
    ).toEqual([]);

    const created = await native.call('POST', path, start, { ...reader, key });
    expect(created.status, JSON.stringify(created.value)).toBe(201);
    const session = created.value.progressSession;
    expect((await native.call('POST', path, start, { ...reader, key })).value.progressSession.id).toBe(session.id);
    const changedReplay = await native.call(
      'POST',
      path,
      { ...start, hostedSource: { ...source, bodyLanguage: 'fr' } },
      { ...reader, key },
    );
    expect(changedReplay.status).toBe(422);
    expect(changedReplay.value.code).toBe('idempotency_conflict');
    const point = `${path}/${session.id}`;
    const completed = await native.call('POST', `${point}:complete`, { revision: session.revision }, reader);
    expect(completed.status, JSON.stringify(completed.value)).toBe(200);
    const detail = `${point}?view=FULL&presentation=FULL`;
    const second = await system.auth.issue({
      accountId: system.actors.other.actor.accountId,
      clientId: system.auth.ordinaryClient.id,
      scopes: [...system.auth.ordinaryScopes],
    });
    expect(second.bearer).not.toBe(system.actors.other.bearer);
    async function readSecond() {
      const response = await system.kernel.handle(
        new Request(`https://content.test${detail}`, { headers: { authorization: `Bearer ${second.bearer}` } }),
      );
      const value = await response.json();
      expect(response.status, JSON.stringify(value)).toBe(200);
      return value.progressSession;
    }
    const saved = await readSecond();
    expect(saved).toMatchObject({
      id: session.id,
      state: 'completed',
      subjectId: book.id,
      hostedSource: { ...source, bodyLanguage: 'fr' },
    });
    expect((await native.call('GET', detail)).status).toBe(404);
    expect(
      (await native.call('GET', `${point}?presentation=FULL`, undefined, reader)).value.progressSession.hostedSource,
    ).toBeUndefined();

    await native.command(
      `/v1/posts/${target.postId}:revokeRevisionDisclosure`,
      { disclosureId: consent.disclosureId, catalogueId, target },
      200,
    );
    const withheld = await readSecond();
    expect(withheld).toMatchObject({
      id: session.id,
      state: 'completed',
      revision: saved.revision,
      completedAt: saved.completedAt,
    });
    expect(withheld.hostedSource).toBeUndefined();
  } finally {
    await fixture.native.close();
  }
});
