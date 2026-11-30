import { afterAll, beforeAll, expect, setDefaultTimeout, test } from 'bun:test';
import { normalizeDocument } from '@rezics/document';
import { postPublicationFixture } from './support/post-publication-fixture.ts';

setDefaultTimeout(180_000);
let fixture: Awaited<ReturnType<typeof postPublicationFixture>>;

beforeAll(async () => {
  fixture = await postPublicationFixture();
});
afterAll(async () => {
  await fixture?.close();
});

const selectedBlockId = 'selected-paragraph';

function draftBody(selected: string, sibling: string) {
  const paragraphs = [
    [selectedBlockId, selected],
    ['sibling-paragraph', sibling],
  ] as const;
  return normalizeDocument({
    version: 'rezics-document-v1',
    profile: 'text',
    doc: {
      type: 'doc',
      content: paragraphs.map(([id, text]) => ({
        type: 'paragraph',
        attrs: { id },
        content: [{ type: 'text', text }],
      })),
    },
  });
}

test('a selected draft block can be reapplied across a sibling edit and refuses a later selected-block edit', async () => {
  const archived = draftBody('Earlier selected text', 'Earlier sibling');
  const reviewed = draftBody('Reviewed selected text', 'Earlier sibling');
  const concurrentSibling = draftBody('Reviewed selected text', 'Concurrent sibling');
  const { firstPost: source } = await fixture.thread('draft', archived);
  const base = await fixture.revise(source, { body: reviewed });
  expect(base.status, JSON.stringify(base.value)).toBe(200);
  const concurrent = await fixture.revise(base.value.post, { body: concurrentSibling });
  expect(concurrent.status, JSON.stringify(concurrent.value)).toBe(200);

  const path = `/v1/posts/${source.id}:reapplyBlock`;
  const command = {
    baseRevisionId: base.value.post.revisionId,
    sourceRevisionId: source.revisionId,
    blockId: selectedBlockId,
  };
  const key = crypto.randomUUID();
  const applied = await fixture.call('POST', path, command, { key });
  expect(applied.status, JSON.stringify(applied.value)).toBe(200);
  expect(applied.value.post).toMatchObject({
    id: source.id,
    visibility: 'draft',
    body: draftBody('Earlier selected text', 'Concurrent sibling'),
  });
  expect(applied.value.post.revisionId).not.toBe(concurrent.value.post.revisionId);
  expect((await fixture.state(source.id)).head_revision_id).toBe(applied.value.post.revisionId);

  const concurrentSelected = draftBody('Concurrent selected text', 'Concurrent sibling');
  const newer = await fixture.revise(applied.value.post, { body: concurrentSelected });
  expect(newer.status, JSON.stringify(newer.value)).toBe(200);
  const before = await fixture.state(source.id);
  const stale = await fixture.call('POST', path, {
    baseRevisionId: applied.value.post.revisionId,
    sourceRevisionId: base.value.post.revisionId,
    blockId: selectedBlockId,
  });
  expect(stale.status, JSON.stringify(stale.value)).toBe(412);
  expect(stale.value.code).toBe('precondition_failed');

  const replay = await fixture.call('POST', path, command, { key });
  expect(replay.status, JSON.stringify(replay.value)).toBe(200);
  expect(replay.value.post).toMatchObject({
    id: source.id,
    revisionId: applied.value.post.revisionId,
    body: applied.value.post.body,
  });
  expect(await fixture.state(source.id)).toEqual(before);
});
