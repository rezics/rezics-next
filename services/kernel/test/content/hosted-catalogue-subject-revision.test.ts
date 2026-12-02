import { fromPlainText } from '@rezics/document';
import { expect, setDefaultTimeout, test } from 'bun:test';
import { hostedChaptersFixture } from './support/hosted-chapters-fixture.ts';

setDefaultTimeout(180_000);

test('Hosted opening Subjects use an exact draft revision and freeze at either publication boundary', async () => {
  const fixture = await hostedChaptersFixture();
  try {
    const { native } = fixture;
    const { subject } = await native.command('/v1/subjects', {
      type: 'schema:Book',
      labels: { en: 'Exact catalogue Subject' },
    });
    const body = fromPlainText('Book opening');
    const thread = await native.thread('draft', body);
    const opening = thread.firstPost;
    await native.command('/v1/hostedCatalogues', {
      postId: opening.id,
      threadId: thread.id,
      placements: [],
    });

    const input = { body, subjectIds: [subject.id], visibility: 'draft' };
    const missingHead = await native.call('POST', `/v1/posts/${opening.id}/revisions`, input);
    expect(missingHead.status, JSON.stringify(missingHead.value)).toBe(412);

    const key = crypto.randomUUID();
    const bound = await native.revise(opening, input, { key });
    expect(bound.status, JSON.stringify(bound.value)).toBe(200);
    expect(bound.value.post).toMatchObject({ id: opening.id, subjectIds: [subject.id], visibility: 'draft' });

    const published = await native.revise(bound.value.post, { body, visibility: 'published' });
    expect(published.status, JSON.stringify(published.value)).toBe(200);
    const changed = await native.revise(published.value.post, { body, subjectIds: [] });
    expect(changed.status, JSON.stringify(changed.value)).toBe(412);
    expect((await native.state(opening.id)).head_revision_id).toBe(published.value.post.revisionId);

    const replay = await native.revise(opening, input, { key });
    expect(replay.status, JSON.stringify(replay.value)).toBe(200);
    expect(replay.value.post.revisionId).toBe(bound.value.post.revisionId);

    const privateThread = await native.thread('draft', body);
    const privateOpening = privateThread.firstPost;
    const catalogue = await native.command('/v1/hostedCatalogues', {
      postId: privateOpening.id,
      threadId: privateThread.id,
      placements: [],
    });
    await native.command(
      `/v1/hostedCatalogues/${privateOpening.id}:publish`,
      { expectedRevisionId: catalogue.revisionId, expectedPublicationId: null, occurrenceIds: [] },
      200,
    );
    const retainedPointer = await native.revise(privateOpening, input);
    expect(retainedPointer.status, JSON.stringify(retainedPointer.value)).toBe(412);
    expect((await native.state(privateOpening.id)).head_revision_id).toBe(privateOpening.revisionId);

    const { post: reply } = await native.command(`/v1/threads/${thread.id}/posts`, {
      body,
      licence: 'MIT',
      subjectIds: [],
      visibility: 'published',
    });
    await native.command('/v1/hostedCatalogues', { postId: reply.id, threadId: thread.id, placements: [] });
    const replyChange = await native.revise(reply, { body, subjectIds: [subject.id] });
    expect(replyChange.status, JSON.stringify(replyChange.value)).toBe(412);
    expect((await native.state(reply.id)).head_revision_id).toBe(reply.revisionId);
  } finally {
    await fixture.close();
  }
});
