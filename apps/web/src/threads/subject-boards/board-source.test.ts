import { expect, test } from 'bun:test';
import { websiteSignInHref } from '../../session/return-target';
import { parseSearch } from '../../router-search';
import { threadLocation, threadSearch } from '../thread-href';
import { boardFragment, boardFromHash, boardReturnHref, parseBoardIntent } from './board-source';

const thread = { id: '0193c100-0000-7000-8000-000000000100', title: 'Old title' };
const post = '0193c100-0000-7000-8000-000000000101';
const revisionId = '0193c100-0000-7000-8000-000000000102';
const origin = 'https://site.test';

test('returning from sign-in through a renamed discussion keeps the selected board and action', () => {
  const occurrenceId = 'part.2 & 3 #4 + 終';
  for (const action of ['rank', 'copy'] as const) {
    const intent = { action, revisionId, occurrenceId };
    const destination = boardReturnHref(threadLocation('fr', thread, undefined, post), intent);
    const login = new URL(websiteSignInHref(destination), origin);
    const resumed = new URL(login.searchParams.get('return_to')!, origin);
    const search = threadSearch(parseSearch(resumed.search));
    const redirected = new URL(
      threadLocation(
        'fr',
        { ...thread, title: 'New title' },
        undefined,
        search.post,
        undefined,
        undefined,
        undefined,
        undefined,
        undefined,
        search.board,
      ),
      origin,
    );
    expect(redirected.hash).toBe('#post-' + post);
    expect(parseBoardIntent(redirected.searchParams.get('post'), redirected.searchParams.get('board'))).toEqual(intent);
  }
  const citation = { occurrenceId, threadId: thread.id };
  expect(boardFromHash(boardFragment(citation))).toEqual(citation);
});

test('a full-length block ID fits in a conversation citation without truncation', () => {
  const citation = { occurrenceId: '📖'.repeat(256), threadId: thread.id };
  const hash = boardFragment(citation);
  expect((origin + '/en/posts/' + post + '/revisions/' + revisionId + hash).length).toBeLessThanOrEqual(2048);
  expect(boardFromHash(hash.slice(1))).toEqual(citation);
});

test('a missing locator, unknown action or ambiguous block cannot select another ranking', () => {
  const board = 'rank.' + revisionId + '.first';
  expect(threadSearch({ board })).toEqual({});
  expect(threadSearch(parseSearch(`?post=${post}&board=${board}&board=${board}`))).toEqual({ post });
  expect(threadSearch({ post, board: 'send.' + revisionId + '.first' })).toEqual({ post });
  expect(parseBoardIntent(post, 'rank.' + revisionId + '.' + 'a'.repeat(257))).toBeUndefined();
  for (const hash of [
    '#board=',
    '#board=a&board=b',
    '#board=%zz&thread=' + thread.id,
    '#board=abc&thread=no',
    '#translation',
  ])
    expect(boardFromHash(hash)).toBeUndefined();
});
