import { expect, test } from 'bun:test';
import { fromPlainText, normalizeDocument, subjectDefinition } from '@rezics/document';
import { routeOf } from '../../src/route/route.ts';
import { GLOBAL_CONTEXT } from '../../src/semantic/definitions.ts';
import { realmBoardWorld } from './realm-board-create-support.ts';

test('review themes follow the exact opening head without expanding the review target', async () => {
  const world = await realmBoardWorld();
  try {
    const subjectId = await world.subject('wd:Q95074');
    const tag = world.conceptId;
    await world.checked('POST', '/v1/grants', {
      resource: { id: GLOBAL_CONTEXT, route: 0 },
      subject: { kind: 'account', id: world.owner.accountId },
      actions: ['thread:create'],
      valid: '(,)',
    });
    const draft = structuredClone(fromPlainText('A careful reading of ', 'blocks'));
    const spoiler = await world.subject('skos:Concept', world.schemeId);
    const preview = (subjectId: string) => ({
      type: 'extensionInline',
      attrs: {
        id: subjectId,
        definition: subjectDefinition,
        version: '1',
        payload: { subjectId },
        fallback: 'Not a tag label',
      },
    });
    draft.doc.content![0]!.content!.push(
      preview(tag),
      { ...preview(spoiler), marks: [{ type: 'spoiler' }] },
      preview(subjectId),
    );
    const body = normalizeDocument(draft);
    const { thread } = await world.checked('POST', '/v1/threads', {
      title: 'Harbour',
      subjectId,
      placeId: GLOBAL_CONTEXT,
      kind: 'review',
      body,
      licence: 'MIT',
      visibility: 'published',
      reviewTagIds: [tag],
    });
    expect(thread.subjectIds).toEqual([subjectId]);
    // Supply only the asynchronous locator. Disclosure must follow the current revision after replacement.
    await world.db.admin.query(
      `INSERT INTO content.subject_thread
       (route,subject_id,thread_route,thread_id,place_id,kind,last_activity_at,source_epoch,source_position,published_at)
       VALUES ($1,$2,$3,$4,$5,'review',now(),1,1,now())`,
      [routeOf(subjectId), subjectId, routeOf(thread.id), thread.id, GLOBAL_CONTEXT],
    );
    const path = '/v1/subjects/' + subjectId + '/threads?kind=review&place=' + GLOBAL_CONTEXT + '&reviewTotal=1';
    const filtered = path + '&reviewTagId=' + tag;
    expect((await world.checked('GET', path, undefined, 200)).reviewTags).toEqual([
      { id: tag, name: 'Fixed native board reference', count: 1 },
    ]);
    expect((await world.checked('GET', filtered, undefined, 200)).threads).toMatchObject([{ id: thread.id }]);
    const page = '/v1/threads/' + thread.id + '/reading-page';
    const concept = { id: tag, name: 'Fixed native board reference' };
    const selection = async () => (await world.checked('GET', page, undefined, 200)).reviewContext.themes;
    expect(await selection()).toEqual({ author: [concept], automatic: [concept] });
    const reader = await world.person();
    const other = await world.checked('GET', page, undefined, 200, { bearer: reader.bearer });
    expect(other.reviewContext).not.toHaveProperty('themes');
    const revise = '/v1/posts/' + thread.firstPost.id + '/revisions';
    const cleared = await world.checked('POST', revise, { body, reviewTagIds: [] }, 200, {
      headers: { 'if-match': JSON.stringify(thread.firstPost.revisionId) },
    });
    expect(await selection()).toEqual({ author: [], automatic: [concept] });
    expect((await world.checked('GET', path, undefined, 200)).reviewTags).toEqual([{ ...concept, count: 1 }]);
    expect((await world.checked('GET', filtered, undefined, 200)).threads).toMatchObject([{ id: thread.id }]);
    const plain = fromPlainText('No preview remains', 'blocks');
    const withdrawn = await world.checked('POST', revise, { body: plain }, 200, {
      headers: { 'if-match': JSON.stringify(cleared.post.revisionId) },
    });
    expect(await selection()).toEqual({ author: [], automatic: [] });
    expect((await world.checked('GET', filtered, undefined, 200)).threads).toEqual([]);
    expect(await world.checked('GET', path, undefined, 200)).not.toHaveProperty('reviewTags');
    // A formerly readable Concept can become hidden while the review remains readable.
    const tagged = await world.checked('POST', revise, { body: plain, reviewTagIds: [tag] }, 200, {
      headers: { 'if-match': JSON.stringify(withdrawn.post.revisionId) },
    });
    expect(await selection()).toEqual({ author: [concept], automatic: [] });
    await world.db.admin.query(
      "UPDATE semantic.subject SET visibility='hidden',security_revision=security_revision+1 WHERE route=$1 AND subject_id=$2",
      [routeOf(tag), tag],
    );
    expect(await selection()).toBeUndefined();
    expect((await world.checked('GET', filtered, undefined, 200)).threads).toEqual([]);
    expect(await world.checked('GET', path, undefined, 200)).not.toHaveProperty('reviewTags');
    await world.checked('POST', revise, { body: fromPlainText('A correction', 'blocks') }, 200, {
      headers: { 'if-match': JSON.stringify(tagged.post.revisionId) },
    });
    await world.db.admin.query(
      "UPDATE semantic.subject SET visibility='visible',security_revision=security_revision+1 WHERE route=$1 AND subject_id=$2",
      [routeOf(tag), tag],
    );
    expect(await selection()).toEqual({ author: [concept], automatic: [] });
  } finally {
    await world.close();
  }
});
