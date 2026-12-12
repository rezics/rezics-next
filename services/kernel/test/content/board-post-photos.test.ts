import { expect, test } from 'bun:test';
import { fromPlainText, withDocumentIds } from '@rezics/document';
import { createSubjectThreadEffect } from '../../src/content/subject-thread-index.ts';
import { readBatch, type CloudEvent } from '../../src/events/log.ts';
import { partitionOf, routeOf } from '../../src/route/route.ts';
import { GLOBAL_CONTEXT } from '../../src/semantic/definitions.ts';
import { discussionThreadsPath } from './support/discussion-place-seed.ts';
import { mediaRealmDownloadFixture } from './media-realm-download-fixture.ts';

test('Place and Subject listings bind thread-owned images to the exact opening post', async () => {
  const world = await mediaRealmDownloadFixture();
  try {
    const { threadId } = world.globalImage;
    const subjectId = await world.createSubject();
    const reading = await world.call('GET', `/v1/threads/${threadId}/reading-page`);
    expect(reading.response.status).toBe(200);
    const post = reading.value.thread.firstPost;
    expect(post.id).not.toBe(threadId);
    const ids: string[] = [];
    for (let i = 0; i < 2; i++) {
      const { media } = await world.reserveImage(world.governor, threadId);
      ids.push(media.id);
    }
    const body = fromPlainText('At the canyon overlook', 'blocks');
    const withPhotos = {
      ...body,
      doc: withDocumentIds({
        ...body.doc,
        content: [
          ...body.doc.content!,
          ...ids.map((id, index) => ({ type: 'image', attrs: { src: id, alt: `Canyon view ${index + 1}` } })),
        ],
      }),
    };
    await world.checked(
      'POST',
      `/v1/posts/${post.id}/revisions`,
      {
        body: withPhotos,
        licence: 'MIT',
        subjectIds: [subjectId],
        mediaIds: ids,
      },
      200,
      { headers: { 'if-match': JSON.stringify(post.revisionId) } },
    );

    const place = await world.call('GET', discussionThreadsPath({ realmId: GLOBAL_CONTEXT }, { sort: 'newest' }), {
      bearer: null,
    });
    expect(place.response.status, JSON.stringify(place.value)).toBe(200);
    const opening = place.value.threads.find((thread: { id: string }) => thread.id === threadId)?.firstPost;
    expect(opening).toMatchObject({ id: post.id, mediaIds: ids });
    expect(opening.mediaIds).not.toContain(world.globalImage.id);
    const effect = createSubjectThreadEffect(world.db.pool);
    for (;;) {
      const events: CloudEvent[] = [];
      const batch = await readBatch(world.db.pool, {
        consumer: 'board_post_photos',
        partition: partitionOf(routeOf(threadId)!),
        apply: async (envelopes) => {
          events.push(...envelopes.flatMap(({ events }) => events));
        },
      });
      if (batch.status !== 'read') throw new Error(`Subject thread projection ${batch.status}`);
      for (const event of events) if (effect.types.includes(event.type)) await effect.run(event);
      if (!batch.envelopes) break;
    }
    const subject = await world.call(
      'GET',
      `/v1/subjects/${subjectId}/threads?place=${GLOBAL_CONTEXT}&kind=discussion`,
      { bearer: null },
    );
    expect(subject.response.status, JSON.stringify(subject.value)).toBe(200);
    const discussion = subject.value.threads.find((entry: { id: string }) => entry.id === threadId);
    expect(discussion?.card?.media.state).toBe('available');
    expect(discussion.card.media.images.map((image: { id: string }) => image.id)).toEqual(ids);
    expect(discussion.card.media.images.every((image: { containerId: string }) => image.containerId === threadId)).toBe(
      true,
    );
  } finally {
    await world.close();
  }
}, 360_000);
