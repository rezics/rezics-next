import { expect, test } from 'bun:test';
import type { SubjectBoard } from '@rezics/document';
import { comparisonKey, comparisonRows, ComparisonVisit } from './compare-scope';

const subjectId = '11111111-1111-4111-8111-111111111111';
const secondId = '22222222-2222-4222-8222-222222222222';
const ranking: SubjectBoard = {
  kind: 'ranking',
  title: 'Favourites',
  rows: [],
  columns: [],
  slots: [],
  colors: [],
  style: {},
  gap: 8,
  items: [
    { key: 'waiting', cell: -1, label: 'Café' },
    { key: 'older', cell: 0, subjectId, label: 'Older' },
    { key: 'child', cell: 0, subjectId, label: 'Child' },
    { key: 'second', cell: 0, subjectId: secondId },
  ],
};

test('the same repeated Subjects in different forms match independently, ignoring unplaced candidates in ranking', () => {
  const reply: SubjectBoard = {
    ...ranking,
    title: 'My version',
    items: [
      { key: 'other', cell: 0, subjectId, label: 'Child' },
      { key: 'second', cell: -1, subjectId: secondId, label: 'New alias' },
      { key: 'text', cell: 0, label: ' Cafe\u0301 ' },
      { key: 'another', cell: 0, subjectId, label: 'Older' },
    ],
  };
  expect(comparisonKey(ranking)).toBe(comparisonKey(reply));
  expect(
    comparisonRows(ranking, reply).map(({ first, second, movement }) => [
      first.item.key,
      first.rank,
      second.item.key,
      second.rank,
      movement,
    ]),
  ).toEqual([
    ['older', 1, 'another', 3, -2],
    ['child', 2, 'other', 1, 1],
    ['second', 3, 'second', null, null],
    ['waiting', null, 'text', 2, null],
  ]);
  expect(comparisonRows(ranking, { ...reply, items: reply.items.slice(1) })).toEqual([]);
  expect(comparisonRows(ranking, { ...reply, kind: 'grid' })).toEqual([]);
  expect(
    comparisonRows(ranking, {
      ...reply,
      items: reply.items.map((item) => (item.subjectId === subjectId ? { ...item, label: 'Other form' } : item)),
    }),
  ).toEqual([]);
  expect(
    comparisonRows(ranking, {
      ...reply,
      items: reply.items.map((item) => (item.key === 'text' ? { ...item, label: 'Another candidate' } : item)),
    }),
  ).toEqual([]);
});

test('duplicate matching reserves a reused key before pairing other occurrences in visible order', () => {
  const first: SubjectBoard = {
    ...ranking,
    items: [
      { key: 'a', cell: 0, subjectId },
      { key: 'b', cell: 0, subjectId },
      { key: 'c', cell: 0, subjectId },
    ],
  };
  const second: SubjectBoard = {
    ...ranking,
    items: [
      { key: 'c', cell: 0, subjectId },
      { key: 'x', cell: 0, subjectId },
      { key: 'y', cell: 0, subjectId },
    ],
  };
  expect(comparisonRows(first, second).map((row) => row.second.item.key)).toEqual(['x', 'y', 'c']);
});

test('only ordered, comparable scales report direction and distance', () => {
  const board: SubjectBoard = {
    ...ranking,
    kind: 'tier',
    rows: ['S', 'A', 'B'],
    items: [{ key: 'first', cell: 2, subjectId }],
  };
  const moved = { ...board, items: [{ key: 'first', cell: 0, subjectId }] };
  expect(comparisonRows(board, moved)[0]).toMatchObject({ changed: true, movement: 2 });
  expect(comparisonRows(board, { ...moved, rows: ['Best', 'Fine'] })[0]).toMatchObject({
    changed: true,
    movement: null,
  });
  const matrix: SubjectBoard = { ...board, kind: 'matrix', columns: ['A', 'B'] };
  expect(comparisonRows(matrix, matrix)[0]).toMatchObject({ changed: false, movement: null });
  expect(comparisonRows(matrix, { ...matrix, columns: ['New', 'B'] })[0]).toMatchObject({
    changed: true,
    movement: null,
  });
  const grid: SubjectBoard = { ...matrix, kind: 'grid', slots: ['a', 'b', 'c'] };
  expect(comparisonRows(grid, { ...grid, slots: ['a', 'b', 'd'] })[0]).toMatchObject({ changed: true, movement: null });
});

test('registrations belong to one mounted visit and deduplicate repeated renderings of the same occurrence', () => {
  const visit = new ComparisonVisit();
  const entry = { key: 'post-1:board-a', group: comparisonKey(ranking), board: ranking };
  const peer = { ...entry, key: 'post-2:board-a' };
  const hidden = { ...entry, key: 'another', group: 'another layout' };
  const leave = visit.register(entry);
  const leaveDuplicate = visit.register({ ...entry });
  const leaveOther = visit.register(hidden);
  expect(visit.hasPeers(entry)).toBe(false);
  const leavePeer = visit.register(peer);
  expect(visit.choices(entry)).toEqual([entry, peer]);
  expect(new ComparisonVisit().choices(entry)).toEqual([]);
  leave();
  expect(visit.choices(entry)).toEqual([]);
  expect(visit.hasPeers(peer)).toBe(true);
  leaveDuplicate();
  expect(visit.hasPeers(peer)).toBe(false);
  leavePeer();
  leaveOther();
  expect(visit.revision(entry.group)).toBe(0);
});

test('closing disclosure retires the selected comparison and the action on its peer', async () => {
  const { installPostReadingDom } = await import('../../../tests/post-reading-dom');
  const dom = installPostReadingDom();
  try {
    const { act } = await import('react');
    const { getByRole, getAllByRole, queryByRole } = await import('@testing-library/dom');
    const { mountAuthoringFixture, setAuthoringFixtureLocale } = await import('../../../tests/helpers/authoring-mount');
    const { BoardCompare, ComparisonScope } = await import('./compare');
    const { renderSubjectExtension } = await import('./reader');
    const { boardInput } = await import('./editor-input');
    const { ConversationPostVisible } = await import('../conversation-visibility');
    const { m } = await import('../../paraglide/messages.js');
    setAuthoringFixtureLocale('en');
    const first: SubjectBoard = {
      ...ranking,
      items: [
        { key: 'a', label: 'Tea', cell: 0 },
        { key: 'b', label: 'Coffee', cell: 0 },
        { key: 'c', label: 'Cocoa', cell: 0 },
      ],
    };
    const other: SubjectBoard = { ...ranking, items: [first.items[1]!, first.items[0]!, first.items[2]!] };
    const thread = (disclosed: boolean) => (
      <ComparisonScope identity="visit">
        <BoardCompare postId="one" occurrenceId="x" author="Jane" board={first} />
        <ConversationPostVisible.Provider value={disclosed}>
          {renderSubjectExtension(
            { ...boardInput(other), id: 'y', context: 'standalone' },
            { threadId: 'discussion', postId: 'two', revisionId: 'revision', author: 'Mira' },
          )}
        </ConversationPostVisible.Provider>
      </ComparisonScope>
    );
    const fixture = await mountAuthoringFixture(thread(false));
    try {
      const button = { name: m.board_compare_action() };
      expect(queryByRole(fixture.host, 'button', button)).toBeNull();
      await fixture.render(thread(true));
      const triggers = getAllByRole(fixture.host, 'button', button);
      expect(triggers).toHaveLength(2);
      await act(async () => triggers[0]!.click());
      const table = getByRole(document.body, 'table', { name: m.board_compare_title() });
      expect(table.textContent).toContain('Jane');
      expect(table.textContent).toContain('Mira');
      expect(table.textContent).toContain('Cocoa');
      await act(async () => getByRole(document.body, 'button', { name: m.board_compare_differences() }).click());
      expect(table.textContent).not.toContain('Cocoa');
      expect(table.textContent).toContain('Coffee');
      await fixture.render(thread(false));
      expect(table.isConnected).toBe(false);
      expect(queryByRole(fixture.host, 'button', button)).toBeNull();
    } finally {
      await fixture.close();
    }
  } finally {
    await dom.restore();
  }
});
