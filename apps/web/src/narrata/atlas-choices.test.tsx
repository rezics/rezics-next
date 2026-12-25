import { afterAll, expect, test } from 'bun:test';
import { act } from 'react';
import { installPostReadingDom } from '../../tests/post-reading-dom';
import { useAtlasDisclosure } from '../atlas/disclosure';
import { confirmedChoices, StoryAtlasDisclosure, type ConfirmedChoices } from './atlas-choices';

const dom = installPostReadingDom();
const { createRoot } = await import('react-dom/client');
afterAll(() => dom.restore());

const artifact = 'artifact:' + 'a'.repeat(64);
const cursor = 'commit:' + 'b'.repeat(64);
const option = 'option:' + 'c'.repeat(32);
const frontier = 'option:' + 'd'.repeat(32);
const source = 'node:' + 'e'.repeat(32);
const target = 'node:' + 'f'.repeat(32);
const route = {
  format_version: 1,
  projection_version: 1,
  artifact_id: artifact,
  edges: [{ source, target, option }],
  nodes: [
    { node: source, x: 0, y: 0 },
    { node: target, x: 1, y: 0 },
  ],
  sources: [{ cursor, complete: true, frontier: [{ option: frontier, enabled: true }], missing: [] }],
  units: [],
  endings: [],
};

test('Atlas blocks share a lazy confirmed route and never infer a choice from the frontier or a different save', async () => {
  let requests = 0;
  const api = {
    async confirmedMap(_artifact: string, _cursor: string, language: string) {
      expect(language).toBe('zh-Hans');
      requests++;
      return Response.json(route);
    },
  };
  const saved = confirmedChoices(api, artifact, cursor, 'zh-Hans');
  expect(requests).toBe(0);
  const [first, second] = await Promise.all([saved.read(), saved.read()]);
  expect([...first]).toEqual([option]);
  expect(first).toBe(second);
  expect(requests).toBe(1);
  expect((await confirmedChoices(api, artifact, 'commit:' + '1'.repeat(64), 'zh-Hans').read()).size).toBe(0);
  expect((await confirmedChoices(api, 'artifact:' + '2'.repeat(64), cursor, 'zh-Hans').read()).size).toBe(0);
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
    await render({ artifact, read: async () => new Set([option]) });
    expect(host.textContent).toBe('visible');
    await render({ artifact, read: () => delayed.promise });
    expect(host.textContent).toBe('hidden');
    await render();
    await act(async () => delayed.resolve(new Set([option])));
    expect(host.textContent).toBe('hidden');
  } finally {
    await act(async () => root.unmount());
    host.remove();
  }
});
