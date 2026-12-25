import { documentParagraphs } from '@rezics/document';
import { expect, test } from 'bun:test';
import { Window } from 'happy-dom';
import { createCheckpointPosition, matchesCheckpointChapter } from '../src/books/reader/checkpoint-position';
import { createPassageReopen } from '../src/books/reader/passage-reopen';
import { createIllustrativeHostedBook } from '../src/books/reader/illustrative-source';
import { quotationSha256 } from '../src/knowledge/quotation-location';
import {
  passageBookmarkChapterOf,
  passageBookmarkList,
  readChapterPassageBookmarks,
  readEditionPassageBookmarks,
} from '../src/books/reader/passage-bookmarks';
import type { BookChapterAddress, BookChapterPage } from '../src/books/reader/source';

const id = (value: number) => `00000000-0000-7000-8000-${String(value).padStart(12, '0')}`;
const chapter = {
  catalogueId: id(1),
  publicationRevisionId: id(2),
  occurrenceId: id(3),
  bodyLanguage: 'en',
  targetPostId: id(4),
  targetRevisionId: id(5),
  targetSha256: 'a'.repeat(64),
};
const bookmark = {
  id: id(6),
  name: 'My passage',
  address: { ...chapter, documentPosition: { blockId: 'paragraph', offset: 0 } },
};

test('reader-private bookmark rows stay bound to the exact released chapter and zero-offset block', () => {
  const body = { state: 'ready', rows: [bookmark] };
  expect(readChapterPassageBookmarks(body, chapter)).toEqual([bookmark]);
  for (const changed of [
    { occurrenceId: id(10) },
    { bodyLanguage: 'fr' },
    { targetPostId: id(10) },
    { targetRevisionId: id(10) },
    { targetSha256: 'b'.repeat(64) },
  ]) {
    const neighbor = { ...bookmark, id: id(7), address: { ...bookmark.address, ...changed } };
    expect(readChapterPassageBookmarks({ ...body, rows: [neighbor, bookmark] }, chapter)).toEqual([bookmark]);
    const edition = readEditionPassageBookmarks({ ...body, rows: [neighbor, bookmark] }, chapter);
    expect(edition && passageBookmarkList(edition, chapter)).toEqual({
      rows: [bookmark],
      elsewhere: [{ id: neighbor.id, name: neighbor.name }],
    });
  }
  expect(readEditionPassageBookmarks({ ...body, rows: [bookmark, bookmark] }, chapter)).toBeNull();
  expect(readChapterPassageBookmarks(body, { ...chapter, publicationRevisionId: id(10) })).toBeNull();
  expect(readChapterPassageBookmarks(body, { ...chapter, catalogueId: id(10) })).toBeNull();
  expect(
    readChapterPassageBookmarks(
      {
        ...body,
        rows: [{ ...bookmark, address: { ...bookmark.address, documentPosition: { blockId: 'x', offset: 1 } } }],
      },
      chapter,
    ),
  ).toBeNull();
});

test('the Chapter Reading Tools fixture reopens a saved exact quotation after reload', async () => {
  const initial = createIllustrativeHostedBook('nested', true);
  const address = await initial.chapter();
  const read = async (fixture: typeof initial, selected: BookChapterAddress) => {
    const result = await fixture.source.read(
      { address: selected, locale: 'en', limit: 40, ancestorLimit: 24 },
      new AbortController().signal,
    );
    if (result.state !== 'ready' || result.page.kind !== 'chapter')
      throw new Error('Expected the exact fixture chapter');
    return result.page;
  };
  const page = await read(initial, address);
  const passages = documentParagraphs(page.body.document);
  const excerpt = 'notebook';
  expect(passages.filter(({ text }) => text.includes(excerpt)).length).toBeGreaterThan(1);
  const passage = passages.find(({ text }) => text.includes('A notebook without corrections'))!;
  const saved = {
    ...passageBookmarkChapterOf(page)!,
    documentPosition: { blockId: passage.id, offset: 0 as const },
    quotation: {
      offset: passage.text.indexOf(excerpt),
      length: excerpt.length,
      sha256: await quotationSha256(excerpt),
    },
  };
  expect(saved.quotation.offset).toBeGreaterThanOrEqual(0);

  const reloaded = createIllustrativeHostedBook('nested', true);
  expect((await reloaded.ready).exactDocument).toEqual((await initial.ready).exactDocument);
  const reopened = await read(reloaded, await reloaded.chapter());
  expect(matchesCheckpointChapter(saved, reopened)).toBe(true);
  const retained = documentParagraphs(reopened.body.document).find(({ id }) => id === saved.documentPosition.blockId)!;
  expect(retained.text).toContain('A notebook without corrections');
  const { offset, length, sha256 } = saved.quotation;
  const selected = retained.text.slice(offset, offset + length);
  expect(selected).toBe(excerpt);
  expect(await quotationSha256(selected)).toBe(sha256);
});

function pageFor(release = chapter.publicationRevisionId, occurrence = chapter.occurrenceId): BookChapterPage {
  const publication = {
    id: chapter.catalogueId,
    structureRevisionId: id(7),
    releaseRevisionId: release,
  };
  return {
    kind: 'chapter',
    title: 'Exact chapter',
    publicationTitle: 'The Book',
    currentStructureRevisionId: publication.structureRevisionId,
    ancestors: [],
    language: 'en',
    direction: 'ltr',
    address: {
      kind: 'chapter',
      publication,
      selection: {
        occurrenceId: occurrence,
        bodyLanguage: chapter.bodyLanguage,
        body: { postId: chapter.targetPostId, revisionId: chapter.targetRevisionId, sha256: chapter.targetSha256 },
      },
    },
    body: { document: { version: 'rezics-document-v1', profile: 'blocks', doc: { type: 'doc', content: [] } } },
    contents: { kind: 'contents', publication, parentOccurrenceId: null, cursor: null, selection: null },
    previous: { state: 'end' },
    next: { state: 'end' },
  };
}

test('a device passage reopens the exact retained chapter once for the originating live viewer', () => {
  const navigation = createPassageReopen();
  const first = '/en/books/' + chapter.catalogueId + '/read';
  const search = new URLSearchParams({
    view: 'chapter',
    release: chapter.publicationRevisionId,
    occurrence: chapter.occurrenceId,
    bodyLanguage: chapter.bodyLanguage,
    bodyPost: chapter.targetPostId,
    bodyRevision: chapter.targetRevisionId,
    bodySha256: chapter.targetSha256,
  });
  const href = first + '?' + search;
  const address = { ...bookmark.address, documentPosition: { blockId: 'paragraph', offset: 0 as const } };
  navigation.stage('alice', address, href);
  navigation.observe(href);
  expect(navigation.take('alice', pageFor(id(10), id(11)))).toBeUndefined();
  expect(navigation.take('alice', pageFor())).toEqual(address);
  expect(navigation.take('alice', pageFor())).toBeUndefined();

  navigation.stage('alice', address, href);
  expect(navigation.take('bob', pageFor())).toBeUndefined();
  expect(navigation.take('alice', pageFor())).toBeUndefined();

  navigation.stage('alice', address, href);
  expect(navigation.take('alice', pageFor(id(10)))).toBeUndefined();
  navigation.stage('alice', address, href);
  expect(navigation.take('alice', pageFor(chapter.publicationRevisionId, id(10)))).toBeUndefined();

  navigation.stage('alice', address, href);
  navigation.observe(href.replace(chapter.targetRevisionId, id(10)));
  expect(navigation.take('alice', pageFor())).toBeUndefined();

  let cancel: (() => void) | undefined;
  let retired = false;
  navigation.stage('alice', address, href, (stop) => {
    cancel = stop;
    return () => {
      retired = true;
    };
  });
  cancel?.();
  expect(retired).toBe(true);
  expect(navigation.take('alice', pageFor())).toBeUndefined();
});

test('Back restores a passage only on the originating history entry and exact repeated chapter', () => {
  const navigation = createPassageReopen();
  const book = '/en/books/' + chapter.catalogueId + '/read?view=chapter&occurrence=';
  const destination = book + chapter.occurrenceId;
  const other = pageFor(chapter.publicationRevisionId, id(17));
  const origin = {
    address: { ...bookmark.address, occurrenceId: id(17), documentPosition: { blockId: 'other', offset: 0 as const } },
    href: book + id(17),
    historyKey: 'origin',
  };
  const visit = () => {
    navigation.stage('alice', bookmark.address, destination, undefined, origin);
    navigation.observe(destination, 'away');
    expect(navigation.take('alice', pageFor())).toEqual(bookmark.address);
  };
  visit();
  navigation.observe(origin.href, 'fresh-entry');
  expect(navigation.take('alice', other)).toBeUndefined();
  visit();
  navigation.observe(origin.href, 'origin');
  expect(navigation.take('bob', other)).toBeUndefined();
  expect(navigation.take('alice', other)).toBeUndefined();
  visit();
  navigation.observe(origin.href, 'origin');
  expect(navigation.take('alice', pageFor())).toBeUndefined();
  expect(navigation.take('alice', other)).toEqual(origin.address);
  expect(navigation.take('alice', other)).toBeUndefined();
});

test('an explicit saved passage reveal focuses only the admitted exact block', () => {
  const window = new Window({ url: 'https://reader.test/' });
  const { document } = window;
  const article = document.createElement('article');
  const block = document.createElement('p');
  const next = document.createElement('button');
  block.dataset.blockId = 'paragraph';
  block.getBoundingClientRect = () => new window.DOMRect(0, 64, 160, 24);
  article.append(block);
  document.body.append(article, next);
  const page = pageFor();
  let current = true;
  const position = createCheckpointPosition(page, { current: article as unknown as HTMLElement }, () => current);
  const stop = position.connect();
  try {
    next.focus();
    expect(position.reveal(bookmark.address.documentPosition, null)).toBe(true);
    expect(document.activeElement).toBe(next);
    expect(position.reveal(bookmark.address.documentPosition, null, { focus: true })).toBe(true);
    expect(document.activeElement).toBe(block);
    expect(block.tabIndex).toBe(-1);
    next.focus();
    expect(block.hasAttribute('tabindex')).toBe(false);
    current = false;
    expect(position.reveal(bookmark.address.documentPosition, null, { focus: true })).toBe(false);
    expect(document.activeElement).toBe(next);
  } finally {
    stop();
    void window.happyDOM.close();
  }
});
