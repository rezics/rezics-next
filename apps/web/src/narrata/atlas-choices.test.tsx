import { start, type SavePage } from '@rezics/narrata';
import { Timeline } from './session';
import { afterAll, expect, test } from 'bun:test';
import { act } from 'react';
import { installPostReadingDom } from '../../tests/post-reading-dom';
import { useAtlasDisclosure } from '../atlas/disclosure';
import { confirmedChoices, StoryAtlasDisclosure, type ConfirmedChoices } from './atlas-choices';

const dom = installPostReadingDom();
const { createRoot } = await import('react-dom/client');
afterAll(() => dom.restore());

const entry = '00000000-0000-7000-8000-000000000001';
const option = 'option:' + 'c'.repeat(32);
const other = 'option:' + 'd'.repeat(32);

test('lazy Atlas disclosure follows parent links rather than all choices up to a rewound cursor', async () => {
  let requests = 0;
  const root = start(entry);
  const page: SavePage = {
    count: 9,
    cursor: 9,
    generation: 0,
    revision: 12,
    writable: true,
    lastRelease: null,
    first: 9,
    visits: [{ ...root, parent: 1 }],
  };
  const earlier = {
    ...page,
    first: 1,
    visits: Array.from({ length: 8 }, (_, i) => ({ ...root, parent: i, selected: [i ? other : option] })),
  };
  const saved = confirmedChoices(
    new Timeline(
      page,
      {
        read: async (step) => {
          expect(step).toBe(1);
          requests++;
          return earlier;
        },
      },
      entry,
    ),
  );
  expect(requests).toBe(0);
  const [first, second] = await Promise.all([saved.read(), saved.read()]);
  expect([...first]).toEqual([option]);
  expect(first).toBe(second);
  expect(requests).toBe(1);
  const stale = confirmedChoices(new Timeline(page, { read: async () => ({ ...earlier, revision: 13 }) }, entry));
  expect((await stale.read()).size).toBe(0);
});

test('checkout and an unconfirmed save retire revealed options before a delayed reply can arrive', async () => {
  function Gate() {
    return useAtlasDisclosure().choices?.has(option) ? 'visible' : 'hidden';
  }
  const host = document.body.appendChild(document.createElement('div'));
  const root = createRoot(host);
  const render = (source?: ConfirmedChoices) =>
    act(async () => {
      root.render(
        <StoryAtlasDisclosure source={source}>
          <Gate />
        </StoryAtlasDisclosure>,
      );
    });
  const delayed = Promise.withResolvers<ReadonlySet<string>>();
  try {
    await render({ read: async () => new Set([option]) });
    expect(host.textContent).toBe('visible');
    await render({ read: () => delayed.promise });
    expect(host.textContent).toBe('hidden');
    await render();
    await act(async () => delayed.resolve(new Set([option])));
    expect(host.textContent).toBe('hidden');
  } finally {
    await act(async () => root.unmount());
    host.remove();
  }
});
