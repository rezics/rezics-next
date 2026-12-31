import { expect, test } from 'bun:test';
import type { DocumentNode } from '@rezics/document';
import { handoffPrompt, isAgentHandoff, readHandoffReply } from '@rezics/operations/agent-handoff';
import { compareChapterPlace } from '../src/books/reader/chapter-change';
import { readChapterChanges } from '../src/books/reader/chapter-change-read';
import { illustrativeBookIds as ids } from '../src/books/reader/illustrative-source';
import type { PassageBookmarkChapter } from '../src/books/reader/passage-bookmarks';
import type { HostedCatalogueApi, HostedQuery } from '../src/books/reader/native-api';
import { comparisonStoryChapter, savedAnchor } from '../src/kernel/fake/hosted-book-release-story';
import { quotationSha256 } from '../src/knowledge/quotation-location';

const earlier = {
  catalogueId: ids.catalogue,
  occurrenceId: ids.first,
  publicationRevisionId: ids.release,
  bodyLanguage: 'en',
  targetPostId: ids.post,
  targetRevisionId: ids.revision,
  targetSha256: 'a'.repeat(64),
};
const current = {
  ...earlier,
  publicationRevisionId: ids.currentRelease,
  targetRevisionId: ids.harborRevision,
  targetSha256: 'b'.repeat(64),
};
const paragraph = (id: string, text: string): DocumentNode => ({
  type: 'paragraph',
  attrs: { id },
  content: [{ type: 'text', text }],
});
const edition = (chapter: PassageBookmarkChapter, ...content: DocumentNode[]) => ({
  chapter,
  doc: { type: 'doc', content } as DocumentNode,
});
const stop = paragraph('stop', 'This is the first unread paragraph.');

test('a crossed boundary, a new insertion and an inline spoiler cannot become evidence on either side', async () => {
  const hidden = {
    ...paragraph('secret', ''),
    content: [
      { type: 'text', text: 'Visible.' },
      { type: 'text', text: 'Hidden name', marks: [{ type: 'spoiler' }] },
    ],
  };
  const unread = paragraph('moved', 'The captain returns.');
  const missing = paragraph('gone', 'Disputed passage.');
  const first = paragraph('first', 'The water was still.');
  const left = edition(earlier, first, missing, paragraph('shared', 'One bell.'), hidden, stop, unread);
  const right = edition(
    current,
    unread,
    paragraph('new', 'A new scene.'),
    first,
    paragraph('shared', 'Two bells.'),
    hidden,
    stop,
    missing,
  );
  const change = await compareChapterPlace(left, right, 'stop', 0);
  if (change.state !== 'pair') throw new Error('Expected one paired passage');
  expect(change).toMatchObject({ count: 1, partial: true, reordered: false });
  expect(change.context.earlier).toMatchObject({ text: 'One bell.', position: { passage: 3 } });
  expect(change.context.current).toMatchObject({ text: 'Two bells.', position: { passage: 4 } });
  const request = { version: 1 as const, ticket: 'a'.repeat(32), request: 'What changed?', context: change.context };
  expect(handoffPrompt(request)).not.toMatch(/captain|scene|Disputed|still|unread|Hidden|stop|shared/);
  const reply = {
    version: 1,
    ticket: request.ticket,
    kind: 'reader-change',
    answer: 'The number changed.',
    earlier: [{ offset: 0, text: 'One' }],
    current: [{ offset: 0, text: 'Two' }],
  };
  expect(readHandoffReply(request, reply)).toMatchObject({ answer: reply.answer });
  for (const invalid of [
    { ticket: 'e'.repeat(32) },
    { earlier: [] },
    { current: reply.earlier },
    { current: [{ offset: 4, text: 'captain' }] },
  ])
    expect(readHandoffReply(request, { ...reply, ...invalid })).toBeNull();
  for (const fields of [
    { publicationRevisionId: ids.release },
    { occurrenceId: ids.reused },
    { bodyLanguage: 'fr' },
    { targetPostId: ids.harborPost },
    { targetRevisionId: ids.revision },
    { targetSha256: earlier.targetSha256 },
  ]) {
    const other = { ...change.context.current, chapter: { ...current, ...fields } };
    expect(isAgentHandoff({ ...request, context: { ...change.context, current: other } })).toBe(false);
  }
  expect(
    await compareChapterPlace(left, edition(current, paragraph('new-stop', stop.content![0]!.text!)), 'stop', 0),
  ).toEqual({ state: 'uncertain' });
  expect(await compareChapterPlace(left, right, 'first', 0)).toEqual({ state: 'empty' });
});

test('a private quotation proves only the selected span, even after an offset change', async () => {
  const quote = 'at dusk';
  const base = edition(earlier, paragraph('a', 'Read at dusk. Later text.'));
  const selected = 'The ferry arrived at dusk.';
  const full = { offset: 0, length: selected.length, sha256: await quotationSha256(selected) };
  const left = edition(earlier, paragraph('a', selected));
  const replacement = 'The steamship arrived at dusk.';
  expect(await compareChapterPlace(left, edition(current, paragraph('a', replacement)), 'a', 0, full)).toMatchObject({
    state: 'pair',
    context: { earlier: { text: selected }, current: { text: replacement } },
  });
  expect(
    await compareChapterPlace(
      left,
      edition(current, paragraph('a', replacement + ' Another ship arrived.')),
      'a',
      0,
      full,
    ),
  ).toEqual({ state: 'uncertain' });
  expect(
    await compareChapterPlace(
      left,
      edition(current, paragraph('a', 'The ship arrived. A visitor came at dusk.')),
      'a',
      0,
      full,
    ),
  ).toEqual({ state: 'uncertain' });
  const selector = { offset: 5, length: quote.length, sha256: await quotationSha256(quote) };
  const changed = edition(current, paragraph('a', 'Read it at dusk. Unseen ending.'));
  const match = await compareChapterPlace(base, changed, 'a', 0, selector);
  expect(match).toMatchObject({
    state: 'pair',
    context: {
      earlier: { text: quote, position: { offset: 5 } },
      current: { text: quote, position: { offset: 8 } },
    },
  });
  expect(JSON.stringify(match)).not.toMatch(/Read|Later|Unseen/);
  for (const row of [
    paragraph('a', 'at dusk and at dusk'),
    paragraph('a', 'Read at dawn.'),
    paragraph('b', 'Read at dusk.'),
  ])
    expect(await compareChapterPlace(base, edition(current, row), 'a', 0, selector)).toEqual({ state: 'uncertain' });
  expect(await compareChapterPlace(base, changed, 'a', 0, { ...selector, offset: 0 })).toEqual({ state: 'uncertain' });
});

test('a distant edit has bounded, intact UTF-16 excerpts with absolute passage offsets', async () => {
  const prefix = '🌊'.repeat(400) + ' ';
  const before = edition(earlier, paragraph('long', prefix + 'morning'), stop);
  const after = edition(current, paragraph('long', prefix + 'evening'), stop);
  const result = await compareChapterPlace(before, after, 'stop', 0);
  if (result.state !== 'pair') throw new Error('Expected a clipped pair');
  expect(result.clipped).toBe(true);
  for (const [context, word] of [
    [result.context.earlier, 'morning'],
    [result.context.current, 'evening'],
  ] as const) {
    expect(context.text.length).toBeLessThanOrEqual(240);
    expect(context.text.isWellFormed()).toBe(true);
    expect(context.text).toBe((prefix + word).slice(context.position.offset, context.position.through));
    expect(context.text.endsWith(word)).toBe(true);
  }
});

test('a withdrawn body, mismatched digest or rotating public head retires both excerpts without reading neighbours', async () => {
  const old = await comparisonStoryChapter('revised', 'earlier');
  const live = await comparisonStoryChapter('revised', 'current');
  const expected = { release: live.identity.revisionId, structure: live.identity.sourceRevisionId };
  const chapter = {
    ...earlier,
    catalogueId: old.identity.catalogueId,
    occurrenceId: old.occurrence.occurrenceId,
    publicationRevisionId: old.identity.revisionId,
    targetPostId: old.occurrence.target.postId,
    targetRevisionId: old.occurrence.target.revisionId,
    targetSha256: old.occurrence.target.sha256,
  };
  const queries: HostedQuery[] = [];
  const at = (query: HostedQuery) => (query.revisionId === old.identity.revisionId ? old : live);
  let fault = '';
  const api: Pick<HostedCatalogueApi, 'catalogue' | 'metadata' | 'body' | 'navigate'> = {
    async navigate() {
      throw new Error('Unexpected neighbour query');
    },
    async catalogue(_id, query) {
      const rotated = fault === 'rotated' && queries.length === 2 && !query.revisionId;
      return { state: 'ready', value: rotated ? old.identity : at(query).identity };
    },
    async metadata(_id, _occurrence, query) {
      if (query.revisionId && fault === 'lost-access' && queries.length === 2) return { state: 'denied' };
      const { identity, occurrence } = at(query);
      return {
        state: 'ready',
        value: { ...identity, occurrence: { ...occurrence, parentId: query.revisionId ? ids.part : null } },
      };
    },
    async body(_id, _occurrence, query) {
      queries.push(query);
      const { identity, occurrence, exactDocument } = at(query);
      if (fault === 'withdrawn' && identity === old.identity) return { state: 'denied' };
      return {
        state: 'ready',
        value: {
          ...identity,
          occurrence: { ...occurrence, parentId: identity === old.identity ? ids.part : null },
          selectedLanguage: 'en',
          document: fault === 'corrupt' ? { ...exactDocument, canonicalBytes: 'YQ==' } : exactDocument,
        },
      };
    },
  };
  const read = (index = 0) => {
    queries.length = 0;
    return readChapterChanges(api, chapter, expected, index, savedAnchor);
  };
  const comparison = await read();
  expect(comparison).toMatchObject({
    state: 'ready',
    moved: true,
    changes: { state: 'pair', count: 3, reordered: false },
  });
  expect(JSON.stringify(comparison)).not.toContain('letter');
  expect(queries.map((item) => item.revisionId)).toEqual([chapter.publicationRevisionId, expected.release]);
  expect(JSON.stringify(queries)).not.toContain(savedAnchor);
  expect(await read(1)).toMatchObject({ state: 'ready', changes: { state: 'pair', reordered: true } });
  for (fault of ['withdrawn', 'corrupt', 'lost-access', 'rotated']) {
    expect(await read()).toEqual({ state: fault === 'rotated' ? 'changed' : 'withheld' });
    expect(queries.length).toBe(fault === 'rotated' || fault === 'lost-access' ? 2 : 1);
  }
});
