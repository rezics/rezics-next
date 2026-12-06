import { expect, test } from 'bun:test';
import { fromPlainText, withDocumentIds } from '@rezics/document';
import { createSubjectThreadEffect } from '../../src/content/subject-thread-index.ts';
import { readBatch, type CloudEvent } from '../../src/events/log.ts';
import { partitionOf, routeOf } from '../../src/route/route.ts';
import { GLOBAL_CONTEXT } from '../../src/semantic/definitions.ts';
import { mediaRealmDownloadFixture } from './media-realm-download-fixture.ts';

test('Board and Subject cards admit real thread-owned images attached to the exact opening post', async () => {
  const world = await mediaRealmDownloadFixture();
  try {
    const { threadId, boardId } = world.globalImage;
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
        subjectIds: [world.conceptId],
        mediaIds: ids,
      },
      200,
      { headers: { 'if-match': JSON.stringify(post.revisionId) } },
    );

    const board = await world.call('GET', `/v1/audiences/${boardId}/page?sort=new`, { bearer: null });
    expect(board.response.status, JSON.stringify(board.value)).toBe(200);
    const opening = board.value.threads.find((card: { thread: { id: string } }) => card.thread.id === threadId);
    expect(opening?.media.state).toBe('available');
    expect(opening.media.images.map((image: { id: string }) => image.id)).toEqual(ids);
    expect(opening.media.images.every((image: { containerId: string }) => image.containerId === threadId)).toBe(true);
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
      `/v1/subjects/${world.conceptId}/threads?place=${GLOBAL_CONTEXT}&kind=discussion`,
      { bearer: null },
    );
    expect(subject.response.status, JSON.stringify(subject.value)).toBe(200);
    const discussion = subject.value.threads.find((entry: { id: string }) => entry.id === threadId);
    expect(discussion?.card?.media.state).toBe('available');
    expect(discussion.card.media.images.map((image: { id: string }) => image.id)).toEqual(ids);
    expect(opening.media.images.map((image: { id: string }) => image.id)).not.toContain(world.globalImage.id);
  } finally {
    await world.close();
  }
}, 360_000);
