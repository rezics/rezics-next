import { afterAll, expect, test } from 'bun:test';
import { act, createElement } from 'react';
import { installPostReadingDom } from '../../tests/post-reading-dom';
import type { HostedOutlineWindowPage } from './hosted-contract';
import { outlineChapters } from './outline-chapters';
import { chapterDestinations } from './narrata-choice';

const dom = installPostReadingDom();
const { mountAuthoringFixture } = await import('../../tests/helpers/authoring-mount');
const { useChoiceDestinations } = await import('./narrata-destination');
afterAll(() => dom.restore());

test('rule lookups leave Go to available across a retry, a sparse search step and a repeated title', async () => {
  const revision = { catalogueId: 'book', revisionId: 'draft', kind: 'structure' as const, sourceRevisionId: null };
  const crossing = {
    kind: 'chapter' as const,
    availability: 'available' as const,
    title: 'Returning',
    position: 0,
    target: { catalogueId: 'book', documentId: 'chapter', revisionId: 'saved', sha256: 'f'.repeat(64) },
  };
  const part = { kind: 'part' as const, availability: 'available' as const, target: null };
  const first: HostedOutlineWindowPage = {
    ...revision,
    items: [
      { ...part, occurrenceId: 'east', title: 'East bank', parentId: null, position: 0 },
      { ...crossing, occurrenceId: 'first', parentId: 'east' },
      { ...part, occurrenceId: 'west', title: 'West bank', parentId: null, position: 1 },
      { ...part, occurrenceId: 'winter', title: 'Winter', parentId: 'west', position: 0 },
    ],
    nextCursor: '1',
  };
  function later(page: number): HostedOutlineWindowPage {
    return {
      ...revision,
      items: [
        page === 26
          ? { ...crossing, occurrenceId: 'second', parentId: 'winter', position: page - 1 }
          : {
              kind: 'chapter',
              availability: 'unavailable',
              parentId: 'winter',
              position: page - 1,
              occurrenceId: 'hidden-' + page,
            },
      ],
      nextCursor: page === 26 ? null : String(page + 1),
    };
  }

  let interrupted = true;
  const reads: (string | null)[] = [];
  const outline = { catalogueId: revision.catalogueId, revision: revision.revisionId };
  const source = chapterDestinations({
    ...outline,
    native: {
      async readOutlineWindow({ cursor, revision }) {
        reads.push(cursor);
        if (revision.revisionId === 'appended')
          return { ok: true, value: { ...first, ...revision, nextCursor: 'new-page' } };
        if (cursor === '1' && interrupted) {
          interrupted = false;
          throw new Error('Interrupted');
        }
        return { ok: true, value: cursor ? later(Number(cursor)) : first };
      },
    },
  });
  const current = () => true;
  let picker!: ReturnType<typeof useChoiceDestinations>;
  function Choice({ selected }: { selected: string[] }) {
    picker = useChoiceDestinations(source, selected, current);
    return null;
  }
  const start = outlineChapters(outline, first);
  const rule = outlineChapters(outline, later(1), start.position);
  const screen = await mountAuthoringFixture(createElement(Choice, { selected: [] }));
  try {
    // Opening a rule can teach captions while every option still says Continue.
    await act(async () => source.observe(outline.revision, start.items));
    expect(reads).toEqual([]);
    await screen.render(createElement(Choice, { selected: ['first'] }));
    expect(picker.lookup('first')).toMatchObject({ number: 1, path: 'East bank' });
    await act(async () => source.observe(outline.revision, rule.items));
    const search = () => act(async () => picker.pages.load((item) => item.title === 'Returning'));
    await search();
    expect(picker.failed).toBe(true);
    await search();
    expect(reads.slice(0, 3)).toEqual([null, '1', '1']);
    expect(picker.pages.next).toBe('26');
    expect(picker.chapters).toEqual([]);
    await search();
    expect(picker.chapters).toEqual([{ id: 'second', number: 27, title: 'Returning', path: 'West bank / Winter' }]);
    expect(picker.lookup('first')?.number).toBe(1);
    expect(picker.more).toBe(false);
    await act(async () => picker.pages.move('25', 'previous'));
    expect(picker.pages.next).toBe('26');
    await act(async () => picker.pages.load());
    expect(picker.lookup('second')?.number).toBe(27);
    await act(async () => source.append({ title: 'Departure', occurrenceId: 'new', revisionId: 'appended' }));
    expect(reads.at(-1)).toBeNull();
    expect(picker.pages.next).toBe('new-page');
    expect(picker.lookup('new')).toMatchObject({ number: 28, title: 'Departure' });
    expect(picker.lookup('first')?.number).toBe(1);
  } finally {
    await screen.close();
  }
});
