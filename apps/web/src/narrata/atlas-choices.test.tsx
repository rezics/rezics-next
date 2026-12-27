import { start, type SavePage } from '@rezics/narrata';
import type { AtlasDefinition } from '@rezics/document/atlas';
import { Timeline } from './session';
import { afterAll, expect, test } from 'bun:test';
import { act } from 'react';
import { installPostReadingDom } from '../../tests/post-reading-dom';
import { useAtlasDisclosure, type AtlasChoiceSource } from '../atlas/disclosure';
import { confirmedChoices, StoryAtlasDisclosure } from './atlas-choices';

const dom = installPostReadingDom();
const { createRoot } = await import('react-dom/client');
afterAll(() => dom.restore());

const entry = '00000000-0000-7000-8000-000000000001';
const option = 'option:' + 'c'.repeat(32);
const other = 'option:' + 'd'.repeat(32);
const recent = 'option:' + 'e'.repeat(32);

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
    visits: [{ ...root, parent: 1, selected: [recent] }],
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
  const { signal } = new AbortController();
  expect([...(await saved.read(new Set([recent]), signal))]).toEqual([recent]);
  expect(requests).toBe(0);
  const keys = new Set([option, other]);
  const [first, second] = await Promise.all([saved.read(keys, signal), saved.read(keys, signal)]);
  expect([...first]).toEqual([option]);
  expect([...second]).toEqual([option]);
  expect(requests).toBe(1);
  const stale = confirmedChoices(new Timeline(page, { read: async () => ({ ...earlier, revision: 13 }) }, entry));
  await expect(stale.read(keys, signal)).rejects.toThrow('conflict');
});

test('a missing clue on a long path uses one revision-bound batch and never fetches older pages', async () => {
  const scoped = 'picked:' + entry + '/' + recent;
  const page: SavePage = {
    count: 16001,
    cursor: 16001,
    generation: 2,
    revision: 17000,
    writable: true,
    lastRelease: null,
    first: 16001,
    visits: [{ ...start(entry), parent: 16000, chosenAt: entry, selected: [recent] }],
  };
  let requests = 0;
  const controller = new AbortController();
  const saved = confirmedChoices(
    new Timeline(
      page,
      {
        read: async () => {
          throw new Error('Unexpected save page walk');
        },
        hints: async (keys, generation, revision, signal) => {
          expect(signal).toBe(controller.signal);
          expect([generation, revision]).toEqual([2, 17000]);
          expect(keys).toEqual([option, other]);
          requests++;
          return [option, 'unrequested'];
        },
      },
      entry,
    ),
  );
  const query = new Set([scoped, option, other, 'picked:' + '-'.repeat(36) + '/' + other]);
  expect([...(await saved.read(query, controller.signal))]).toEqual([scoped, option]);
  controller.abort();
  expect([...(await saved.read(query, controller.signal))]).toEqual([]);
  expect(requests).toBe(1);
});

test('checkout and an unconfirmed save retire revealed options before a delayed reply can arrive', async () => {
  const event = { key: 'ship', title: 'Arrival', sheet: 'harbor', at: null, choice: option };
  const atlas = { sheets: [], events: [event] };
  const manual = { sheets: [], events: [{ ...event, spoiler: true }] };
  let definition: Pick<AtlasDefinition, 'sheets' | 'events'> = manual;
  function Gate() {
    return useAtlasDisclosure(definition).choices?.has(option) ? 'visible' : 'hidden';
  }
  const host = document.body.appendChild(document.createElement('div'));
  const root = createRoot(host);
  const render = (source?: AtlasChoiceSource) =>
    act(async () => {
      root.render(
        <StoryAtlasDisclosure source={source}>
          <Gate />
        </StoryAtlasDisclosure>,
      );
    });
  const delayed = Promise.withResolvers<ReadonlySet<string>>();
  try {
    let reads = 0;
    const source = {
      read: async () => {
        reads++;
        return new Set([option]);
      },
    };
    await render(source);
    expect(reads).toBe(0);
    definition = atlas;
    await render(source);
    expect(reads).toBe(1);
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
