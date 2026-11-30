import { expect, test } from 'bun:test';
import { Window } from 'happy-dom';
import { createCheckpointPosition } from '../src/books/reader/checkpoint-position';
import { createPassageReopen } from '../src/books/reader/passage-reopen';
import { readChapterPassageBookmarks } from '../src/books/reader/passage-bookmarks';
import type { BookChapterPage } from '../src/books/reader/source';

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
  }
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
